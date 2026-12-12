import { parseCartText, type ParsedCart } from "./cartParser";
import type { GroceryClient } from "./client";
import {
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
  Notice,
  OptimalSplitBasketSummary,
  OptimalSplitLineItem,
  RateLimitInfo,
  RequestOptions,
  SingleStoreBasketSummary,
  StoreSelection,
  WithRateLimit,
} from "./types";

export interface AuditCartOptions extends RequestOptions {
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
  const effectivePrice =
    typeof offer.memberPrice === "number" && Number.isFinite(offer.memberPrice) && offer.memberPrice < offer.price
      ? offer.memberPrice
      : offer.price;
  return {
    store: offer.store,
    storeName: offer.storeName || STORE_NAMES[offer.store as StoreSlug] || offer.store,
    productId: offer.productId,
    sourceKind: offer.sourceKind,
    observedAt: offer.observedAt === undefined ? offer.priceObservedAt : offer.observedAt,
    fetchedAt: offer.fetchedAt,
    cacheStatus: offer.cacheStatus,
    cacheAgeSeconds: offer.cacheAgeSeconds,
    priceLocation: offer.priceLocation,
    name: offer.name,
    unitPriceZar: round2(effectivePrice),
    lineTotalZar: round2(effectivePrice * qty),
    inStock: offer.inStock,
    stockState: offer.stockState,
    promotions: offer.promotions ?? [],
    url: offer.url,
    retailerUrl: offer.retailerUrl,
    barcodes: offer.barcodes,
  };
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

  const rawCountry = options.country ?? (typeof parsed.country === "string" ? parsed.country : "ZA");
  const country = normalizeCountryCode(rawCountry) ?? rawCountry.trim().toUpperCase();
  const area = options.area ?? parsed.area ?? DEFAULT_AREA;
  const retailers = options.retailers?.length
    ? [...new Set(options.retailers.map((r) => r.trim().toLowerCase()).filter(Boolean))]
    : null;
  const includeDeliveryFees = Boolean(options.includeDeliveryFees);
  const pastedCartTotal = parsed.reportedSubtotal ?? parsed.computedSubtotal;
  const warnings = [...parsed.warnings];

  // Path A: Standard optimizeBasket when <= 15 items and no explicit retailer subset filter
  if ((!retailers || retailers.length === 0) && parsed.items.length <= MAX_BASKET_ITEMS) {
    const basket = await client.optimizeBasket(
      {
        items: parsed.items.map((item) => ({
          query: item.searchQuery.slice(0, 80),
          quantity: item.qty,
        })),
        ...(country === "ZA" ? { area } : {}),
        ...(country !== "ZA" ? { country: country.toLowerCase() } : {}),
        postcode: options.postcode,
        storeId: options.storeId,
        ...(includeDeliveryFees ? { includeDeliveryFees: true } : {}),
      },
      { signal: options.signal, clientSource: options.clientSource },
    );

    const lines: CartAuditLine[] = parsed.items.map((item, idx) => {
      const resolved = basket.items[idx];
      const bestOffer = resolved?.bestOffer ?? null;
      const potentialSavingVsPasted =
        item.lineTotal !== null && bestOffer ? round2(item.lineTotal - bestOffer.lineTotalZar) : null;
      if (!bestOffer) {
        warnings.push(`No match found for "${item.searchQuery}".`);
      }
      return {
        rawName: item.rawName,
        searchQuery: item.searchQuery,
        qty: item.qty,
        qtyInferred: item.qtyInferred,
        pastedUnitPrice: item.unitPrice,
        pastedLineTotal: item.lineTotal,
        pastedLineSavings: item.lineSavings,
        matchedName: resolved?.matchedName ?? null,
        bestOffer,
        offersByStore: resolved?.offersByStore ?? {},
        potentialSavingVsPasted,
      };
    });

    return {
      parsed,
      area,
      country,
      retailers: null,
      includeDeliveryFees,
      pastedCartTotal,
      pastedCartSavings: parsed.reportedSavings,
      singleStoreOptions: basket.singleStoreOptions,
      optimalSplitBasket: basket.optimalSplitBasket,
      lines,
      pricedAt: basket.pricedAt,
      storeSelection: basket.storeSelection,
      errors: basket.errors ?? {},
      notices: basket.notices ?? [],
      warnings,
      rateLimit: basket.rateLimit,
    };
  }

  // Path B: Batched parallel compare (when --retailers is specified or > 15 items)
  const keepSet = retailers && retailers.length > 0 ? new Set(retailers) : null;
  const needsServerFilter =
    country !== "ZA" || Boolean(retailers?.some((slug) => slug.startsWith("za_")));
  const compareResults: Array<WithRateLimit<CompareResponse>> = [];
  const batchSize = 5;

  for (let i = 0; i < parsed.items.length; i += batchSize) {
    const chunk = parsed.items.slice(i, i + batchSize);
    const settled = await Promise.all(
      chunk.map((item) =>
        client.compare(item.searchQuery.slice(0, 80), {
          ...(country === "ZA" ? { area } : { country }),
          ...(needsServerFilter && retailers ? { store: retailers.join(",") } : {}),
          limit: 5,
          postcode: options.postcode,
          storeId: options.storeId,
          signal: options.signal,
          clientSource: options.clientSource,
        }),
      ),
    );
    compareResults.push(...settled);
  }

  const allErrors: Record<string, string> = {};
  const allNotices: Notice[] = [];
  const seenNotices = new Set<string>();
  const pricedAt: Record<string, string> = {};
  const storeTotals = new Map<
    string,
    { storeName: string; subtotal: number; itemsFound: number; missingItems: string[] }
  >();
  const discoveredStores = new Map<string, string>();

  const lines: CartAuditLine[] = [];
  const splitLineItems: OptimalSplitLineItem[] = [];

  for (let idx = 0; idx < parsed.items.length; idx += 1) {
    const item = parsed.items[idx] as ParsedCart["items"][number];
    const cmp = compareResults[idx] as WithRateLimit<CompareResponse>;

    Object.assign(allErrors, cmp.errors ?? {});
    Object.assign(pricedAt, cmp.pricedAt ?? {});
    for (const notice of cmp.notices ?? []) {
      const key = `${notice.code}:${notice.message}`;
      if (!seenNotices.has(key)) {
        seenNotices.add(key);
        allNotices.push(notice);
      }
    }

    const offersByStore: Record<string, BasketLineOffer> = {};
    let matchedName: string | null = null;
    const firstMatch = cmp.matches[0];
    if (firstMatch) {
      matchedName = firstMatch.name;
      for (const offer of firstMatch.offers) {
        if (keepSet && !keepSet.has(offer.store)) continue;
        const lineOffer = toBasketLineOffer(offer, item.qty);
        if (!lineOffer) continue;
        discoveredStores.set(lineOffer.store, lineOffer.storeName);
        const existing = offersByStore[lineOffer.store];
        if (!existing || lineOffer.unitPriceZar < existing.unitPriceZar) {
          offersByStore[lineOffer.store] = lineOffer;
        }
      }
    }

    // Fall back to unmatched offers if no cross-store match or retailer only appeared in unmatched
    for (const [store, products] of Object.entries(cmp.unmatched ?? {})) {
      if (keepSet && !keepSet.has(store)) continue;
      if (offersByStore[store]) continue;
      const candidate = products[0];
      if (!candidate) continue;
      const lineOffer = toBasketLineOffer(candidate, item.qty);
      if (lineOffer) {
        discoveredStores.set(lineOffer.store, lineOffer.storeName);
        offersByStore[store] = lineOffer;
        if (!matchedName) matchedName = candidate.name;
      }
    }

    const offerList = Object.values(offersByStore).sort((a, b) => a.lineTotalZar - b.lineTotalZar);
    const inStockOffers = offerList.filter((o) => o.inStock);
    const bestOffer = inStockOffers[0] ?? offerList[0] ?? null;

    if (!bestOffer) {
      warnings.push(`No match found for "${item.searchQuery}".`);
    }

    const potentialSavingVsPasted =
      item.lineTotal !== null && bestOffer ? round2(item.lineTotal - bestOffer.lineTotalZar) : null;

    lines.push({
      rawName: item.rawName,
      searchQuery: item.searchQuery,
      qty: item.qty,
      qtyInferred: item.qtyInferred,
      pastedUnitPrice: item.unitPrice,
      pastedLineTotal: item.lineTotal,
      pastedLineSavings: item.lineSavings,
      matchedName,
      bestOffer,
      offersByStore,
      potentialSavingVsPasted,
    });

    splitLineItems.push({
      query: item.searchQuery,
      quantity: item.qty,
      chosenOffer: bestOffer,
    });
  }

  // Ensure every requested/discovered store appears in singleStoreOptions
  for (const slug of retailers ?? []) {
    if (!discoveredStores.has(slug)) {
      discoveredStores.set(slug, STORE_NAMES[slug as StoreSlug] ?? slug);
    }
  }
  for (const [slug, storeName] of discoveredStores.entries()) {
    storeTotals.set(slug, { storeName, subtotal: 0, itemsFound: 0, missingItems: [] });
  }
  for (const line of lines) {
    for (const [slug, acc] of storeTotals.entries()) {
      const offer = line.offersByStore[slug];
      if (offer) {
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
        includeDeliveryFees && country === "ZA" ? (DELIVERY_FEES_ZAR[store as StoreSlug] ?? 0) : 0;
      return {
        store,
        storeName: acc.storeName,
        itemsFound: acc.itemsFound,
        itemsRequested: parsed.items.length,
        missingItems: acc.missingItems,
        subtotalZar: acc.subtotal,
        deliveryFeeZar,
        totalZar: round2(acc.subtotal + deliveryFeeZar),
      };
    })
    .sort((a, b) => b.itemsFound - a.itemsFound || a.totalZar - b.totalZar);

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
  const bestCompleteSingle = singleStoreOptions.find((s) => s.itemsFound === parsed.items.length) ?? singleStoreOptions[0];
  const savingsVsBestSingle = bestCompleteSingle
    ? round2(Math.max(0, bestCompleteSingle.totalZar - splitTotal))
    : 0;

  const lastResult = compareResults[compareResults.length - 1] as WithRateLimit<CompareResponse>;

  return {
    parsed,
    area,
    country,
    retailers,
    includeDeliveryFees,
    pastedCartTotal,
    pastedCartSavings: parsed.reportedSavings,
    singleStoreOptions,
    optimalSplitBasket: {
      itemsFound: splitLineItems.filter((li) => li.chosenOffer !== null).length,
      itemsRequested: parsed.items.length,
      storesUsed,
      subtotalZar: splitSubtotal,
      deliveryFeesZar: splitDelivery,
      totalZar: splitTotal,
      savingsVsBestSingleStoreZar: savingsVsBestSingle,
      lineItems: splitLineItems,
    },
    lines,
    pricedAt: Object.keys(pricedAt).length > 0 ? pricedAt : undefined,
    storeSelection: compareResults.find((result) => result.storeSelection)?.storeSelection,
    errors: allErrors,
    notices: allNotices,
    warnings,
    rateLimit: lastResult.rateLimit,
  };
}
