import { parseCartText, type ParsedCart } from "./cartParser";
import type { GroceryClient } from "./client";
import {
  COUNTRY_CURRENCIES,
  DEFAULT_AREA,
  DELIVERY_FEES_ZAR,
  MAX_BASKET_ITEMS,
  STORE_NAMES,
  normalizeCountryCode,
  type AreaSlug,
  type StoreSlug,
} from "./constants";
import { AzLabsValidationError } from "./errors";
import type {
  BasketLineOffer,
  CompareResponse,
  FreshnessOptions,
  PriceStatus,
  Notice,
  OptimalSplitBasketSummary,
  OptimalSplitLineItem,
  RateLimitInfo,
  RequestOptions,
  SingleStoreBasketSummary,
  StoreSelection,
  WithRateLimit,
} from "./types";

export interface AuditCartOptions extends RequestOptions, FreshnessOptions {
  requireExact?: boolean;
  postcode?: string;
  storeId?: string;
  area?: AreaSlug;
  country?: string;
  retailers?: readonly string[];
  includeDeliveryFees?: boolean;
}

export interface CartAuditLine {
  rawName: string;
  searchQuery: string;
  qty: number;
  qtyInferred: boolean;
  pastedUnitPrice: number | null;
  pastedLineTotal: number | null;
  pastedLineSavings: number | null;
  matchedName: string | null;
  bestOffer: BasketLineOffer | null;
  offersByStore: Record<string, BasketLineOffer>;
  potentialSavingVsPasted: number | null;
}

export interface CartAuditResult {
  parsed: ParsedCart;
  area: AreaSlug | string;
  country: string;
  currency: string;
  retailers: string[] | null;
  includeDeliveryFees: boolean;
  pastedCartTotal: number;
  pastedCartSavings: number | null;
  singleStoreOptions: SingleStoreBasketSummary[];
  optimalSplitBasket: OptimalSplitBasketSummary;
  lines: CartAuditLine[];
  pricedAt?: Record<string, string>;
  storeSelection?: StoreSelection;
  errors: Record<string, string>;
  notices: Notice[];
  warnings: string[];
  rateLimit: RateLimitInfo;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function toBasketLineOffer(
  offer: CompareResponse["matches"][number]["offers"][number],
  qty: number,
): BasketLineOffer | null {
  if (typeof offer.price !== "number" || !Number.isFinite(offer.price)) return null;
  return {
    memberPrice: offer.memberPrice,
    offerTerms: offer.offerTerms,
    locationStatus: offer.locationStatus,
    store: offer.store,
    storeName: offer.storeName || STORE_NAMES[offer.store as StoreSlug] || offer.store,
    productId: offer.productId,
    sourceKind: offer.sourceKind,
    sourceAttribution: offer.sourceAttribution,
    observedAt: offer.observedAt === undefined ? offer.priceObservedAt : offer.observedAt,
    fetchedAt: offer.fetchedAt,
    cacheStatus: offer.cacheStatus,
    cacheAgeSeconds: offer.cacheAgeSeconds,
    priceLocation: offer.priceLocation,
    name: offer.name,
    unitPriceZar: round2(offer.price),
    lineTotalZar: round2(offer.price * qty),
    inStock: offer.inStock,
    stockState: offer.stockState,
    promotions: offer.promotions ?? [],
    url: offer.url,
    retailerUrl: offer.retailerUrl,
    barcodes: offer.barcodes,
  };
}

// A broad search query can omit house brands. Never use it as evidence of identity.
function sameProduct(name: string, pasted: string) {
  const normalize = (text: string) => text.normalize("NFKC").toLowerCase()
    .replace(/(\d)\s+(?=kg\b|g\b|ml\b|l\b)/gu, "$1").replace(/\s+/gu, " ").trim();
  return normalize(name) === normalize(pasted);
}

function confirmed(offer: BasketLineOffer, quantity: number) {
  const terms = offer.offerTerms;
  const now = Date.now();
  if (terms?.validFrom != null && !(Date.parse(terms.validFrom) <= now)) return false;
  if (terms?.validTo != null) {
    const end = terms.validTo.length === 10 ? terms.validTo + "T23:59:59.999Z" : terms.validTo;
    if (!(Date.parse(end) >= now)) return false;
  }
  return offer.inStock === true && (!offer.stockState || offer.stockState === "in_stock")
    && offer.priceStatus !== "conditional" && (!offer.locationStatus || offer.locationStatus === "exact")
    && (!offer.sourceKind || offer.sourceKind === "catalogue") && offer.cacheStatus !== "stale"
    && !terms?.requiresMembership && !terms?.conditions?.length && (terms?.minimumQuantity ?? 1) === 1
    && !(offer.promotions ?? []).some((label) =>
      /\b(?:coupon|voucher|app only|digital|clip|when you|must buy|buy any|buy \d+|minimum spend|limit \d+|bogo|bundle deal|\d+ for)\b/i.test(label)
      || (offer.memberPrice == null && /\b(?:members?|membership|loyalty|rewards?|clubcard|with (?:your )?card|smart shopper|xtra savings|wrewards|optimum|prime)\b|scene\+/i.test(label)))
    && Number.isFinite(offer.unitPriceZar) && offer.unitPriceZar > 0
    && round2(offer.unitPriceZar * quantity) === offer.lineTotalZar;
}

// A reference catalogue can still be useful as an estimate. Keep it out
// of the confirmed price set even when the product and shelf price agree.
function referenceEstimate(offer: BasketLineOffer, quantity: number) {
  return offer.locationStatus === "reference" && confirmed({
    ...offer, locationStatus: "exact", priceStatus: "confirmed",
  }, quantity);
}

export function basketPriceStatus(summary: Pick<SingleStoreBasketSummary, "priceStatus" | "itemsFound" | "itemsRequested">): PriceStatus {
  if (!summary.itemsRequested || summary.itemsFound !== summary.itemsRequested) return "incomplete";
  return summary.priceStatus ?? "confirmed";
}

/** Product subtotals are the comparable basis. Delivery fees are displayed separately. */
export function pastedCartDifference(audit: CartAuditResult, summary: SingleStoreBasketSummary | OptimalSplitBasketSummary) {
  if (basketPriceStatus(summary) !== "confirmed" || summary.itemsRequested !== audit.parsed.items.length
    || !audit.parsed.reconciled || audit.parsed.items.some((item) => item.qtyInferred || item.lineTotal === null)
    || !Number.isFinite(summary.subtotalZar)) return null;
  return round2(audit.pastedCartTotal - summary.subtotalZar);
}

/**
 * Parse raw webpage cart text and audit every line item against available offers.
 * Uses `/optimize-basket` for standard baskets (<= 15 items without custom retailer filters)
 * or batched parallel `/compare` calls when `--retailers` is passed or > 15 items are present.
 */
export async function auditCart(
  client: GroceryClient,
  rawText: string,
  options: AuditCartOptions = {},
): Promise<CartAuditResult> {
  const parsed = parseCartText(rawText);
  if (parsed.items.length === 0) {
    throw new AzLabsValidationError("No cart items could be parsed from the pasted text.", {
      code: "empty_cart",
    });
  }

  const country = normalizeCountryCode(options.country ?? parsed.country ?? "ZA");
  if (!country) throw new AzLabsValidationError("Unknown cart country.", { code: "invalid_country" });
  const currency = COUNTRY_CURRENCIES[country];
  if (parsed.currency && parsed.currency !== currency) {
    throw new AzLabsValidationError("Cart currency does not match the requested market.", { code: "currency_mismatch" });
  }
  const area = options.area ?? parsed.area ?? DEFAULT_AREA;
  const retailers = options.retailers?.length
    ? [...new Set(options.retailers.map((r) => r.trim().toLowerCase()).filter(Boolean))]
    : null;
  const includeDeliveryFees = Boolean(options.includeDeliveryFees);
  const pastedCartTotal = parsed.reportedSubtotal ?? parsed.computedSubtotal;
  const warnings = [...parsed.warnings];

  const location = {
    country,
    ...(country === "ZA" ? { area } : {}),
    postcode: options.postcode,
    storeId: options.storeId,
    requireExact: options.requireExact,
    maxObservationAgeDays: options.maxObservationAgeDays,
    maxCacheAgeSeconds: options.maxCacheAgeSeconds,
  };
  const request = { signal: options.signal, clientSource: options.clientSource };
  const queries = parsed.items.map((item) => item.searchQuery.slice(0, 80));
  const comparisons = new Map<string, WithRateLimit<CompareResponse>>();
  const basket = !retailers?.length && parsed.items.length <= MAX_BASKET_ITEMS
    ? await client.optimizeBasket({
        ...location,
        items: parsed.items.map((item, i) => ({ query: queries[i]!, quantity: item.qty })),
        ...(includeDeliveryFees ? { includeDeliveryFees: true } : {}),
      }, request)
    : undefined;

  if (!basket) {
    const unique = [...new Set(queries)];
    for (let i = 0; i < unique.length; i += 5) {
      await Promise.all(unique.slice(i, i + 5).map(async (query) => {
        comparisons.set(query, await client.compare(query, {
          ...location, ...request, store: retailers?.join(","), limit: 5, recovery: false,
        }));
      }));
    }
  }
  const responses = basket ? [basket] : [...comparisons.values()];
  if (responses.some((response) => response.currency && response.currency !== currency)) {
    throw new AzLabsValidationError("Response currency differs from cart currency.", { code: "currency_mismatch" });
  }
  const allErrors = Object.assign({}, ...responses.map((response) => response.errors));
  const pricedAt = Object.assign({}, ...responses.map((response) => response.pricedAt));
  const allNotices = new Map<string, Notice>();
  for (const response of responses) {
    for (const notice of response.notices ?? []) allNotices.set(`${notice.code}:${notice.message}`, notice);
  }
  const discoveredStores = new Map(basket?.singleStoreOptions.map((option) => [option.store, option.storeName]));
  const splitLineItems: OptimalSplitLineItem[] = [];
  const lines = parsed.items.map((item, index): CartAuditLine => {
    const query = queries[index]!;
    const resolved = basket?.items[index];
    const cmp = comparisons.get(query);
    const candidates: BasketLineOffer[] = [];
    if (resolved && resolved.quantity === item.qty && resolved.query === query) {
      candidates.push(...Object.values(resolved.offersByStore ?? {}));
      if (resolved.bestOffer) candidates.push(resolved.bestOffer);
    }
    if (cmp) {
      // Only a matched group can establish cross-store identity. Unmatched
      // search hits are never a substitute for a missing store in that group.
      for (const match of cmp.matches) {
        for (const product of match.offers) {
          const offer = toBasketLineOffer(product, item.qty);
          if (offer && !match.size && !match.barcodes?.length) offer.priceStatus = "conditional";
          if (offer) candidates.push(offer);
        }
      }
      if (retailers?.length === 1) {
        // A one-store query cannot create a cross-store group. Require the
        // original store and SKU before using an ungrouped listing.
        const store = retailers[0]!;
        const exact = cmp.unmatched?.[store]?.find((product) =>
          store === parsed.retailer && item.sku && item.sku === product.productId);
        const offer = exact && toBasketLineOffer(exact, item.qty);
        if (offer) candidates.push(offer);
      }
    }
    const offersByStore: Record<string, BasketLineOffer> = Object.create(null);
    for (const candidate of candidates) {
      if (retailers?.length && !retailers.includes(candidate.store)) continue;
      discoveredStores.set(candidate.store, candidate.storeName);
      if (!sameProduct(candidate.name, item.rawName)) continue;
      const priceStatus = confirmed(candidate, item.qty) ? "confirmed" : "conditional";
      const current = offersByStore[candidate.store];
      if (!current || (current.priceStatus !== priceStatus ? priceStatus === "confirmed" : candidate.lineTotalZar < current.lineTotalZar)) {
        offersByStore[candidate.store] = { ...candidate, priceStatus };
      }
    }
    const offers = Object.values(offersByStore);
    const bestOffer = offers.filter((offer) => offer.priceStatus === "confirmed" || referenceEstimate(offer, item.qty))
      .sort((a, b) => Number(a.priceStatus === "conditional") - Number(b.priceStatus === "conditional")
        || a.lineTotalZar - b.lineTotalZar)[0] ?? null;
    if (!bestOffer) warnings.push(offers.length
      ? `Unconfirmed price or stock for "${item.rawName}". Excluded from totals.`
      : `No verified match for "${item.rawName}". Substitutes excluded.`);
    splitLineItems.push({ query: item.searchQuery, quantity: item.qty, chosenOffer: bestOffer });
    return {
      rawName: item.rawName, searchQuery: item.searchQuery, qty: item.qty, qtyInferred: item.qtyInferred,
      pastedUnitPrice: item.unitPrice, pastedLineTotal: item.lineTotal, pastedLineSavings: item.lineSavings,
      matchedName: bestOffer?.name ?? offers[0]?.name ?? null, bestOffer, offersByStore,
      potentialSavingVsPasted: parsed.reconciled && !item.qtyInferred && item.lineTotal !== null && bestOffer?.priceStatus === "confirmed"
        ? round2(item.lineTotal - bestOffer.lineTotalZar) : null,
    };
  });

  const storeTotals = new Map<string, {
    storeName: string; subtotal: number; itemsFound: number; missingItems: string[]; conditional: boolean;
  }>();
  // Ensure every requested/discovered store appears in singleStoreOptions
  for (const slug of retailers ?? []) {
    if (!discoveredStores.has(slug)) {
      discoveredStores.set(slug, STORE_NAMES[slug as StoreSlug] ?? slug);
    }
  }
  for (const [slug, storeName] of discoveredStores.entries()) {
    storeTotals.set(slug, { storeName, subtotal: 0, itemsFound: 0, missingItems: [], conditional: false });
  }
  for (const line of lines) {
    for (const [slug, acc] of storeTotals.entries()) {
      const offer = line.offersByStore[slug];
      if (offer && (offer.priceStatus === "confirmed" || referenceEstimate(offer, line.qty))) {
        if (offer.priceStatus === "conditional") acc.conditional = true;
        acc.subtotal = round2(acc.subtotal + offer.lineTotalZar);
        acc.itemsFound += 1;
      } else {
        acc.missingItems.push(line.searchQuery);
      }
    }
  }

  const singleStoreOptions: SingleStoreBasketSummary[] = [...storeTotals.entries()]
    .map(([store, acc]) => {
      const deliveryFeeZar =
        acc.itemsFound && includeDeliveryFees && country === "ZA" ? (DELIVERY_FEES_ZAR[store as StoreSlug] ?? 0) : 0;
      return {
        store,
        storeName: acc.storeName,
        priceStatus: basketPriceStatus({
          itemsFound: acc.itemsFound, itemsRequested: parsed.items.length,
          priceStatus: acc.conditional || (includeDeliveryFees && country === "ZA" && !Object.hasOwn(DELIVERY_FEES_ZAR, store)) ? "conditional" : "confirmed",
        }),
        itemsFound: acc.itemsFound,
        itemsRequested: parsed.items.length,
        missingItems: acc.missingItems,
        subtotalZar: acc.subtotal,
        deliveryFeeZar,
        totalZar: round2(acc.subtotal + deliveryFeeZar),
      };
    })
    .sort((a, b) => b.itemsFound - a.itemsFound
      || Number(a.priceStatus === "conditional") - Number(b.priceStatus === "conditional") || a.totalZar - b.totalZar);

  const storesUsed = [
    ...new Set(
      splitLineItems
        .map((li) => li.chosenOffer?.store)
        .filter((s): s is string => Boolean(s)),
    ),
  ];
  const splitSubtotal = round2(
    splitLineItems.reduce((sum, li) => sum + (li.chosenOffer?.lineTotalZar ?? 0), 0),
  );
  const splitDelivery =
    includeDeliveryFees && country === "ZA"
      ? round2(storesUsed.reduce((sum, s) => sum + (DELIVERY_FEES_ZAR[s as StoreSlug] ?? 0), 0))
      : 0;
  const splitTotal = round2(splitSubtotal + splitDelivery);
  const bestCompleteSingle = singleStoreOptions.find((s) => s.priceStatus === "confirmed");
  const itemsFound = splitLineItems.filter((li) => li.chosenOffer !== null).length;
  const splitStatus = basketPriceStatus({
    itemsFound, itemsRequested: parsed.items.length,
    priceStatus: splitLineItems.some((line) => line.chosenOffer?.priceStatus !== "confirmed")
      || (includeDeliveryFees && country === "ZA" && storesUsed.some((s) => !Object.hasOwn(DELIVERY_FEES_ZAR, s))) ? "conditional" : "confirmed",
  });
  const savingsVsBestSingle = parsed.reconciled && !parsed.items.some((item) => item.qtyInferred)
    && splitStatus === "confirmed" && bestCompleteSingle
    ? round2(Math.max(0, bestCompleteSingle.totalZar - splitTotal))
    : null;
  const rateLimit = { ...responses[responses.length - 1]!.rateLimit };
  if (responses.length > 1) {
    rateLimit.creditsCharged = responses.every((res) => res.rateLimit.creditsCharged != null)
      ? responses.reduce((total, res) => total + res.rateLimit.creditsCharged!, 0) : null;
    rateLimit.creditsRefunded = responses.some((res) => res.rateLimit.creditsRefunded);
    rateLimit.creditsReturned = responses.some((res) => res.rateLimit.creditsReturned != null)
      && responses.every((res) => !res.rateLimit.creditsRefunded || res.rateLimit.creditsReturned != null)
      ? responses.reduce((total, res) => total + (res.rateLimit.creditsReturned ?? 0), 0) : undefined;
    rateLimit.refundPending = responses.some((res) => res.rateLimit.refundPending);
    if (!responses.every((res) => res.rateLimit.creditStatus === rateLimit.creditStatus)) delete rateLimit.creditStatus;
  }

  return {
    parsed,
    currency,
    area,
    country,
    retailers,
    includeDeliveryFees,
    pastedCartTotal,
    pastedCartSavings: parsed.reportedSavings,
    singleStoreOptions,
    optimalSplitBasket: {
      itemsFound,
      priceStatus: splitStatus,
      itemsRequested: parsed.items.length,
      storesUsed,
      subtotalZar: splitSubtotal,
      deliveryFeesZar: splitDelivery,
      totalZar: splitTotal,
      savingsVsBestSingleStoreZar: savingsVsBestSingle ?? 0,
      verifiedSavingsVsBestSingleStoreZar: savingsVsBestSingle,
      lineItems: splitLineItems,
    },
    lines,
    pricedAt: Object.keys(pricedAt).length > 0 ? pricedAt : undefined,
    storeSelection: responses.find((result) => result.storeSelection)?.storeSelection,
    errors: allErrors,
    notices: [...allNotices.values()],
    warnings,
    rateLimit,
  };
}
