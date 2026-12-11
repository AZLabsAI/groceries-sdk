import { CURRENCY_SYMBOLS, STORE_NAMES, type AreaSlug, type CountryCode } from "./constants";

export interface ParsedCartItem {
  /** Original product title as pasted from the webpage/app. */
  rawName: string;
  /** Cross-store normalized query string with house-brand prefixes stripped and pack sizes kept. */
  searchQuery: string;
  /** Product URL extracted from markdown link `[Name](url)`, or null for plain-text pastes. */
  productUrl: string | null;
  /** Retailer SKU / product ID parsed from the product URL when available. */
  sku: string | null;
  /** Quantity (explicitly parsed or reconciled from item count + line total). */
  qty: number;
  /** Unit price in the cart's currency, if known or computed from `lineTotal / qty`. */
  unitPrice: number | null;
  /** Total price for this cart line in the cart's currency. */
  lineTotal: number | null;
  /** Savings amount shown on this line (e.g. `Save R5.00` -> `5.00`). */
  lineSavings: number | null;
  /** True when `qty > 1` was inferred via hidden `<input>` quantity reconciliation. */
  qtyInferred: boolean;
  /** Preceding aisle/category heading when present in the paste. */
  category: string | null;
}

export interface ParsedCart {
  /** Normalized retailer slug (`pnp`, `checkers`, `woolworths`, `za_spar`, `makro`, `shoprite`, international slug, or `generic`). */
  retailer: string | null;
  /** Human-readable retailer name. */
  retailerName: string | null;
  /** Detected ISO 3166-1 alpha-2 country code (any of 22 supported countries). */
  country: CountryCode | string | null;
  /** Detected ISO 4217 currency code (`ZAR`, `USD`, `GBP`, `CAD`, `AUD`, `EUR`, `NZD`, `CHF`, `SGD`, `SEK`, `AED`, `NOK`, `DKK`, `ILS`). */
  currency: string | null;
  /** Detected branch or store location name (e.g. `"Pick n Pay Kenilworth"`). */
  storeBranch: string | null;
  /** Mapped South African province slug (`western-cape`, `gauteng`, `kwazulu-natal`, etc.) when detectable. */
  area: AreaSlug | null;
  /** Item count reported by the cart header/badge (e.g. `Your cart (10)` or `10/45`). */
  reportedItemCount: number | null;
  /** Subtotal/total reported by the cart summary (e.g. `Cart total R396.90`). */
  reportedSubtotal: number | null;
  /** Total savings reported by the cart summary (e.g. `You're saving R15.00`). */
  reportedSavings: number | null;
  /** Loyalty points / rewards currency balance if displayed (e.g. Smart Shopper `R6.90`). */
  loyaltyPoints: number | null;
  /** Sum of `qty` across all parsed items. */
  computedItemCount: number;
  /** Sum of `lineTotal` across all parsed items (rounded to 2 decimal places). */
  computedSubtotal: number;
  /** True when item counts and subtotals reconcile cleanly (including via inferred quantities). */
  reconciled: boolean;
  /** Parsed line items inside the cart (upsells and navigation chrome excluded). */
  items: ParsedCartItem[];
  /** Transparent notes on inferred quantities or mismatches. */
  warnings: string[];
}

interface InternalItem extends ParsedCartItem {
  hasExplicitQty: boolean;
  isUpsell?: boolean;
}

const CURRENCY_TOKEN = "(?:R|ZAR|US\\$|CA\\$|C\\$|A\\$|AU\\$|NZ\\$|S\\$|CHF|AED|ILS|₪|SEK|NOK|DKK|kr|£|GBP|€|EUR|\\$)";
const AMOUNT_TOKEN = "(\\d{1,3}(?:[\\s.,]\\d{3})*(?:[.,]\\d{1,2})|\\d+(?:[.,]\\d{1,2})?)";

const AREA_KEYWORDS: ReadonlyArray<{ area: AreaSlug; terms: readonly string[] }> = [
  {
    area: "western-cape",
    terms: [
      "western cape",
      "kenilworth",
      "claremont",
      "rondebosch",
      "cape town",
      "constantia",
      "newlands",
      "wynberg",
      "sea point",
      "green point",
      "gardens",
      "observatory",
      "plumstead",
      "bergvliet",
      "tokai",
      "muizenberg",
      "table view",
      "blouberg",
      "century city",
      "bellville",
      "durbanville",
      "somerset west",
      "stellenbosch",
      "paarl",
      "george",
      "knysna",
      "hermanus",
      "fish hoek",
      "noordhoek",
      "canal walk",
      "v&a waterfront",
    ],
  },
  {
    area: "gauteng",
    terms: [
      "gauteng",
      "sandton",
      "joburg",
      "johannesburg",
      "pretoria",
      "centurion",
      "midrand",
      "rosebank",
      "bryanston",
      "fourways",
      "randburg",
      "bedfordview",
      "germiston",
      "kempton park",
      "benoni",
      "boksburg",
      "roodepoort",
      "soweto",
      "menlyn",
      "hatfield",
      "alberton",
      "morningside sandton",
      "melrose",
      "hyde park",
    ],
  },
  {
    area: "kwazulu-natal",
    terms: [
      "kwazulu-natal",
      "kwazulu natal",
      "kzn",
      "durban",
      "umhlanga",
      "ballito",
      "pietermaritzburg",
      "westville",
      "la lucia",
      "hillcrest",
      "kloof",
      "amanzimtoti",
      "gateway",
    ],
  },
  {
    area: "eastern-cape",
    terms: ["eastern cape", "gqeberha", "port elizabeth", "walmer", "east london", "makhanda"],
  },
  {
    area: "free-state",
    terms: ["free state", "bloemfontein", "brandwag"],
  },
  {
    area: "limpopo",
    terms: ["limpopo", "polokwane"],
  },
  {
    area: "mpumalanga",
    terms: ["mpumalanga", "mbombela", "nelspruit"],
  },
  {
    area: "north-west",
    terms: ["north west", "north-west", "rustenburg", "potchefstroom"],
  },
  {
    area: "northern-cape",
    terms: ["northern cape", "kimberley"],
  },
];

const CART_START_RE =
  /^(?:your cart|shopping cart|your trolley|your basket|my cart|my basket|items in your cart|cart items|basket items|votre panier|mon panier)(?:\s*\(\d+\)|\s+\d+\s+items?)?$/i;

const HARD_STOP_RE =
  /^(?:we think you may like these|you may also like|you might also like|frequently bought together|recommended for you|customers also bought|similar items|people also bought|more like this|complete your meal|cart total|basket total|trolley total|order summary|checkout summary|proceed to checkout|go to checkout|continue to checkout|help & contact|need help\??)\b/i;

const UI_NOISE_PATTERNS: readonly RegExp[] = [
  /^qty$/i,
  /^quantity$/i,
  /^select alternative$/i,
  /^choose alternative$/i,
  /^about alternatives$/i,
  /^clear cart$/i,
  /^clear basket$/i,
  /^remove$/i,
  /^delete$/i,
  /^remove item$/i,
  /^move to favourites$/i,
  /^move to favorites$/i,
  /^save for later$/i,
  /^add note$/i,
  /^edit$/i,
  /^[+\-−×]$/,
  /^in stock$/i,
  /^out of stock$/i,
  /^low stock$/i,
  /^substitutions?\s+allowed$/i,
  /^smart shopper$/i,
  /^xtra savings$/i,
  /^wrewards$/i,
  /^save$/i,
  /^promo$/i,
  /^special$/i,
  /^on special$/i,
  /^you['’]?re not near the item limit/i,
  /^\(\d+\)$/,
  /^\d+\s*items?$/i,
  /^\d+\s*\/\s*\d+$/,
];

const KNOWN_CATEGORY_RE =
  /^(?:fresh\s+fruit\s*(?:&|and)\s*vegetables|fresh\s+meat[,\s]+poultry\s*(?:&|and)\s*seafood|meat[,\s]+poultry\s*(?:&|and)\s*seafood|household\s*(?:&|and)\s*cleaning|milk[,\s]+dairy\s*(?:&|and)\s*eggs|bakery|food\s+cupboard|pantry|beverages|frozen(?:\s+food)?|deli\s*(?:&|and)\s*party|personal\s+care(?:\s*(?:&|and)\s*hygiene)?|health\s*(?:&|and)\s*wellness|baby|pet\s+care|ready\s+meals(?:\s*(?:&|and)\s*desserts)?|chocolate,\s*chips\s*(?:&|and)\s*snacks|chilled\s*(?:&|and)\s*dairy|fruit\s*(?:&|and)\s*veg|meat\s*(?:&|and)\s*poultry|cleaning\s*(?:&|and)\s*household)$/i;

const PROMO_LINK_TEXT_RE =
  /^(?:combo\s+for\s+|save\s+|\d+\s+for\s+|r\d|select alternative|view offer|shop the offer|personal discounts|go to my personal discounts|buy again|favourites|favorites|shopping list|hypermarket|clothing|delivery to:|today\s+\d|tomorrow\s+\d|\d+$)/i;

const NON_PRODUCT_URL_RE =
  /\/(?:shop-the-offer|cart|basket|checkout|favourites|favorites|buy-again|shopping-lists?|delivery-details|select-address|online-specials|catalogues|personaldiscounts|faqs|ols-tncs|cpa|help-and-contact|careers|about-us|store-locator|returns-policy|privacy-portal)\b/i;

const PACK_ONLY_RE =
  /^(?:\d+(?:[.,]\d+)?\s*(?:g|kg|ml|l|lt|ltr|pack|pk|s|ea|each|pc|pcs)|single|prepack)$/i;

const HOUSE_BRAND_PREFIXES: readonly RegExp[] = [
  /^pnp\s+let['’]?s\s+cook\s+/i,
  /^pnp\s+crafted\s+collection\s+/i,
  /^pnp\s+live\s+well\s+/i,
  /^pnp\s+finest\s+/i,
  /^pick\s*['’]?n\s*pay\s+/i,
  /^pnp\s+/i,
  /^woolworths\s+/i,
  /^woolies\s+/i,
  /^wcellar\s+/i,
  /^wcollection\s+/i,
  /^checkers\s+forage\s+(?:&|and)\s+feast\s+/i,
  /^checkers\s+simple\s+truth\s+/i,
  /^forage\s+(?:&|and)\s+feast\s+/i,
  /^simple\s+truth\s+/i,
  /^checkers\s+/i,
  /^spar\s+/i,
  /^shoprite\s+/i,
  /^ritebrand\s+/i,
  /^makro\s+/i,
  /^no\s+name\s+/i,
  /^housebrand\s+/i,
];

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/** Parse currency number supporting `1,234.56`, `1 234.56`, `1.234,56`, and `3,20`. */
export function parsePriceAmount(raw: string): number | null {
  let s = raw.trim().replace(/\s+/g, "");
  if (!s) return null;

  // Handle European comma decimal (e.g. "3,20" or "1.234,50")
  if (/^\d{1,3}(?:\.\d{3})*,\d{1,2}$/.test(s)) {
    s = s.replace(/\./g, "").replace(",", ".");
  } else if (/^\d+,\d{1,2}$/.test(s)) {
    s = s.replace(",", ".");
  } else {
    s = s.replace(/,/g, "");
  }

  const parsed = Number.parseFloat(s);
  if (!Number.isFinite(parsed) || parsed < 0) return null;
  return round2(parsed);
}

/** Normalize product names for cross-store search/compare while preserving pack weights/volumes/counts and national brands. */
export function normalizeSearchQuery(rawName: string): string {
  let q = rawName.replace(/[’‘]/g, "'").replace(/\s+/g, " ").trim();
  // Strip any leading/trailing quantity prefix like "2x " if accidentally passed
  q = q.replace(/^\d{1,3}\s*[x×]\s+/i, "");
  let changed = true;
  while (changed) {
    changed = false;
    for (const re of HOUSE_BRAND_PREFIXES) {
      const next = q.replace(re, "");
      if (next !== q && next.trim().length > 0) {
        q = next.trim();
        changed = true;
      }
    }
  }
  return q.replace(/^[-–\u2014:,.\s]+|[-–\u2014:,.\s]+$/g, "").trim() || rawName.trim();
}

function detectRetailerAndCountry(text: string): {
  retailer: string | null;
  retailerName: string | null;
  country: CountryCode | string | null;
  currency: string | null;
} {
  const lower = text.toLowerCase();

  let retailer: string | null = null;
  let retailerName: string | null = null;
  let country: CountryCode | string | null = null;
  let currency: string | null = null;

  // Domain-first detection (highest confidence)
  if (/(?:pnp\.co\.za|pnphome\.co\.za|pnpclothing\.co\.za)/i.test(lower)) {
    retailer = "pnp";
    retailerName = STORE_NAMES.pnp;
    country = "ZA";
    currency = "ZAR";
  } else if (/checkers\.co\.za/i.test(lower)) {
    retailer = "checkers";
    retailerName = STORE_NAMES.checkers;
    country = "ZA";
    currency = "ZAR";
  } else if (/woolworths\.co\.za/i.test(lower)) {
    retailer = "woolworths";
    retailerName = STORE_NAMES.woolworths;
    country = "ZA";
    currency = "ZAR";
  } else if (/woolworths\.com\.au/i.test(lower)) {
    retailer = "au_woolworths";
    retailerName = "Woolworths AU";
    country = "AU";
    currency = "AUD";
  } else if (/coles\.com\.au/i.test(lower)) {
    retailer = "au_coles";
    retailerName = "Coles";
    country = "AU";
    currency = "AUD";
  } else if (/(?:spar\.co\.za|spar2u)/i.test(lower)) {
    retailer = "za_spar";
    retailerName = "SPAR";
    country = "ZA";
    currency = "ZAR";
  } else if (/makro\.co\.za/i.test(lower)) {
    retailer = "makro";
    retailerName = STORE_NAMES.makro;
    country = "ZA";
    currency = "ZAR";
  } else if (/shoprite\.co\.za/i.test(lower)) {
    retailer = "shoprite";
    retailerName = STORE_NAMES.shoprite;
    country = "ZA";
    currency = "ZAR";
  } else if (/tesco\.com/i.test(lower)) {
    retailer = "gb_tesco";
    retailerName = "Tesco";
    country = "GB";
    currency = "GBP";
  } else if (/sainsburys\.co\.uk/i.test(lower)) {
    retailer = "gb_sainsburys";
    retailerName = "Sainsbury's";
    country = "GB";
    currency = "GBP";
  } else if (/asda\.com/i.test(lower)) {
    retailer = "gb_asda";
    retailerName = "Asda";
    country = "GB";
    currency = "GBP";
  } else if (/waitrose\.com/i.test(lower)) {
    retailer = "gb_waitrose";
    retailerName = "Waitrose";
    country = "GB";
    currency = "GBP";
  } else if (/walmart\.com/i.test(lower)) {
    retailer = "us_walmart";
    retailerName = "Walmart";
    country = "US";
    currency = "USD";
  } else if (/target\.com/i.test(lower)) {
    retailer = "us_target";
    retailerName = "Target";
    country = "US";
    currency = "USD";
  } else if (/kroger\.com/i.test(lower)) {
    retailer = "us_kroger";
    retailerName = "Kroger";
    country = "US";
    currency = "USD";
  } else if (/loblaws\.ca/i.test(lower)) {
    retailer = "ca_loblaws";
    retailerName = "Loblaws";
    country = "CA";
    currency = "CAD";
  } else if (/metro\.ca/i.test(lower)) {
    retailer = "ca_metro";
    retailerName = "Metro";
    country = "CA";
    currency = "CAD";
  } else if (/carrefour\.fr/i.test(lower)) {
    retailer = "fr_carrefour";
    retailerName = "Carrefour";
    country = "FR";
    currency = "EUR";
  } else if (/(?:e\.leclerc|leclerc\.fr)/i.test(lower)) {
    retailer = "fr_leclerc";
    retailerName = "E.Leclerc";
    country = "FR";
    currency = "EUR";
  }

  // Fallback text-brand detection for plain-text pastes without URLs
  if (!retailer) {
    if (/\b(?:pick\s*n\s*pay|smart\s+shopper|pnp\s+let['’]?s\s+cook)\b/i.test(text) || /\bpnp\b/i.test(text)) {
      retailer = "pnp";
      retailerName = STORE_NAMES.pnp;
      country = "ZA";
      currency = "ZAR";
    } else if (/\b(?:checkers\s+sixty60|sixty60|xtra\s+savings|checkers)\b/i.test(text)) {
      retailer = "checkers";
      retailerName = STORE_NAMES.checkers;
      country = "ZA";
      currency = "ZAR";
    } else if (/\b(?:woolworths|wrewards|wcellar)\b/i.test(text) && !/\b(?:au|australia|aud|a\$)\b/i.test(text)) {
      retailer = "woolworths";
      retailerName = STORE_NAMES.woolworths;
      country = "ZA";
      currency = "ZAR";
    } else if (/\b(?:spar2u|spar\s+(?:kenilworth|claremont|sandton|durban|cape town|supermarket))\b/i.test(text)) {
      retailer = "za_spar";
      retailerName = "SPAR";
      country = "ZA";
      currency = "ZAR";
    } else if (/\bmakro\b/i.test(text)) {
      retailer = "makro";
      retailerName = STORE_NAMES.makro;
      country = "ZA";
      currency = "ZAR";
    } else if (/\bshoprite\b/i.test(text)) {
      retailer = "shoprite";
      retailerName = STORE_NAMES.shoprite;
      country = "ZA";
      currency = "ZAR";
    }
  }

  // Currency/country fallback for generic or international pastes
  if (!currency) {
    if (/(?:^|\s)R\s*\d+[.,]\d{2}\b|\bZAR\b/m.test(text)) {
      currency = "ZAR";
      country = country ?? "ZA";
    } else if (/£\s*\d|\bGBP\b|\.co\.uk\b/i.test(text)) {
      currency = "GBP";
      country = country ?? "GB";
    } else if (/₪\s*\d|\bILS\b|\.co\.il\b/i.test(text)) {
      currency = "ILS";
      country = country ?? "IL";
    } else if (/\bCHF\s*\d|\bCHF\b|\.ch\b/i.test(text)) {
      currency = "CHF";
      country = country ?? "CH";
    } else if (/\bAED\s*\d|\bAED\b|\.ae\b/i.test(text)) {
      currency = "AED";
      country = country ?? "AE";
    } else if (/S\$\s*\d|\bSGD\b|\.com\.sg\b/i.test(text)) {
      currency = "SGD";
      country = country ?? "SG";
    } else if (/NZ\$\s*\d|\bNZD\b|\.co\.nz\b/i.test(text)) {
      currency = "NZD";
      country = country ?? "NZ";
    } else if (/\bNOK\b|\.no\b/i.test(text)) {
      currency = "NOK";
      country = country ?? "NO";
    } else if (/\bDKK\b|\.dk\b/i.test(text)) {
      currency = "DKK";
      country = country ?? "DK";
    } else if (/\bSEK\b|\.se\b/i.test(text)) {
      currency = "SEK";
      country = country ?? "SE";
    } else if (/€\s*\d|\d+[.,]\d{2}\s*€|\bEUR\b/i.test(text)) {
      currency = "EUR";
      country = country ?? "FR";
    } else if (/(?:A\$|AU\$)\s*\d|\bAUD\b|\.com\.au\b/i.test(text)) {
      currency = "AUD";
      country = country ?? "AU";
    } else if (/(?:C\$|CA\$)\s*\d|\bCAD\b|\.ca\b/i.test(text)) {
      currency = "CAD";
      country = country ?? "CA";
    } else if (/\$\s*\d|\bUSD\b/i.test(text)) {
      currency = "USD";
      country = country ?? "US";
    }
  }

  if (!retailer) {
    retailer = "generic";
  }

  return { retailer, retailerName, country, currency };
}

function cleanBranchName(raw: string): string {
  return raw
    .replace(/(?:Today|Tomorrow|Mon(?:day)?|Tue(?:sday)?|Wed(?:nesday)?|Thu(?:rsday)?|Fri(?:day)?|Sat(?:urday)?|Sun(?:day)?)\s*\d{1,2}:\d{2}.*$/i, "")
    .replace(/\s+(?:Today|Tomorrow|Delivery|Collection|Select address|Change store).*$/i, "")
    .replace(/\s+/g, " ")
    .trim();
}

function extractStoreBranch(text: string): string | null {
  const brandGroup = "(Pick\\s*n\\s*Pay|Checkers(?:\\s+Sixty60)?|Woolworths|SPAR|Makro|Shoprite)";

  // 1. Markdown store-selector link (e.g. `[Pick n Pay KenilworthToday 16:30](https://www.pnp.co.za/delivery-details/select-address)`)
  const linkRe = new RegExp(
    `\\[${brandGroup}\\s+([^\\]\\n]+?)\\]\\([^)]*(?:delivery-details|select-address|store|branch|collection)[^)]*\\)`,
    "i",
  );
  const linkMatch = linkRe.exec(text);
  if (linkMatch) {
    const cleaned = cleanBranchName(`${linkMatch[1]} ${linkMatch[2]}`);
    if (cleaned.length > (linkMatch[1]?.length ?? 0) + 1) return cleaned;
  }

  // 2. Explicit store/branch label
  const labeledRe = new RegExp(
    `(?:Delivering from|Shopping at|Selected store|Store branch|Branch|Store)\\s*[:\\-]\\s*(${brandGroup}\\s+[A-Za-z][A-Za-z0-9\\s'-]{1,40})`,
    "i",
  );
  const labeledMatch = labeledRe.exec(text);
  if (labeledMatch?.[1]) {
    const cleaned = cleanBranchName(labeledMatch[1]);
    if (cleaned) return cleaned;
  }

  // 3. Standalone line like `Pick n Pay Kenilworth` or `Checkers Sixty60 Claremont`
  const lineRe = new RegExp(
    `^${brandGroup}\\s+([A-Z][A-Za-z0-9\\s'-]{1,35}?)(?:\\s*(?:Today|Tomorrow|\\d{1,2}:\\d{2})|$)`,
    "m",
  );
  const lineMatch = lineRe.exec(text);
  if (lineMatch) {
    const candidate = cleanBranchName(`${lineMatch[1]} ${lineMatch[2]}`);
    if (
      candidate &&
      !/\b(?:All Rights Reserved|Glossary|Franchise|Home|Clothing|Store Account)\b/i.test(candidate)
    ) {
      return candidate;
    }
  }

  return null;
}

function detectArea(storeBranch: string | null, preUpsellText: string): AreaSlug | null {
  const sources = [storeBranch, preUpsellText].filter((s): s is string => Boolean(s));
  for (const source of sources) {
    const lower = source.toLowerCase();
    for (const entry of AREA_KEYWORDS) {
      for (const term of entry.terms) {
        const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        if (new RegExp(`\\b${escaped}\\b`, "i").test(lower)) {
          return entry.area;
        }
      }
    }
  }
  return null;
}

function extractReportedItemCount(text: string): number | null {
  const patterns: readonly RegExp[] = [
    /(?:Your cart|Shopping cart|Your trolley|Your basket|My cart|My basket)\s*(?:\n\s*)?\((\d{1,4})(?:\s*items?)?\)/i,
    /\bitem limit\s*(\d{1,4})\s*\/\s*\d{1,4}\b/i,
    /^\[(\d{1,4})\]\([^)]*\/(?:cart|basket|trolley)[^)]*\)/im,
    /\b(\d{1,4})\s+items?\s+in\s+(?:your\s+)?(?:cart|basket|trolley)\b/i,
    /^\((\d{1,4})\s+items?\)$/im,
  ];
  for (const re of patterns) {
    const m = re.exec(text);
    if (m?.[1]) {
      const n = Number.parseInt(m[1], 10);
      if (Number.isFinite(n) && n >= 0) return n;
    }
  }
  return null;
}

function extractReportedSubtotal(text: string): number | null {
  const specificRe = new RegExp(
    `(?:Cart total|Basket total|Trolley total|Cart subtotal|Order subtotal|Subtotal|Sub-total)\\s*[:\\-]?\\s*(?:\\n\\s*)?${CURRENCY_TOKEN}?\\s*${AMOUNT_TOKEN}`,
    "i",
  );
  const specific = specificRe.exec(text);
  if (specific?.[1]) {
    const val = parsePriceAmount(specific[1]);
    if (val !== null) return val;
  }

  // Fallback for generic carts that only print `Total` or `Balance to pay`
  const genericRe = new RegExp(
    `^(?:Estimated total|Order total|Balance to pay|Total)\\s*[:\\-]?\\s*(?:\\n\\s*)?${CURRENCY_TOKEN}\\s*${AMOUNT_TOKEN}`,
    "im",
  );
  const generic = genericRe.exec(text);
  if (generic?.[1]) {
    const val = parsePriceAmount(generic[1]);
    if (val !== null) return val;
  }

  return null;
}

function extractReportedSavings(text: string): number | null {
  const re = new RegExp(
    `(?:You['’]re saving|You saved|You save|Total savings?|Cart savings?)\\s*[:\\-]?\\s*(?:\\n\\s*)?${CURRENCY_TOKEN}?\\s*${AMOUNT_TOKEN}`,
    "i",
  );
  const m = re.exec(text);
  return m?.[1] ? parsePriceAmount(m[1]) : null;
}

function extractLoyaltyPoints(text: string): number | null {
  const re = new RegExp(
    `(?:Smart Shopper points(?:\\s+available\\s+to\\s+spend)?|Xtra Savings(?:\\s+available)?|WRewards(?:\\s+available)?|Loyalty points(?:\\s+available)?|Rewards balance)\\s*[:\\-]?\\s*(?:\\n\\s*)?${CURRENCY_TOKEN}?\\s*${AMOUNT_TOKEN}`,
    "i",
  );
  const m = re.exec(text);
  return m?.[1] ? parsePriceAmount(m[1]) : null;
}

function extractSkuFromUrl(url: string): string | null {
  const patterns: readonly RegExp[] = [
    /\/p\/([A-Za-z0-9_-]+)/i,
    /\/(?:A-|p-)([A-Za-z0-9_-]+)/i,
    /\/dp\/([A-Za-z0-9]+)/i,
    /\/ip\/[^/]+\/(\d+)/i,
  ];
  for (const re of patterns) {
    const m = re.exec(url);
    if (m?.[1]) return m[1];
  }
  return null;
}

function parseMarkdownLinkLine(line: string): {
  label: string;
  url: string;
  trailingPrice?: number | null;
} | null {
  const trimmed = line.trim();
  const exact = /^\[([^\]]+)\]\((https?:\/\/[^)\s]+|\/[^)\s]+)\)$/.exec(trimmed);
  if (exact) {
    return { label: (exact[1] as string).trim(), url: (exact[2] as string).trim(), trailingPrice: null };
  }
  const withPrice = new RegExp(
    `^\\[([^\\]]+)\\]\\((https?:\\/\\/[^)\\s]+|\\/[^)\\s]+)\\)(?:\\s*[-–\\u2014|]?\\s*)${CURRENCY_TOKEN}\\s*${AMOUNT_TOKEN}$`,
    "i",
  ).exec(trimmed);
  if (withPrice) {
    return {
      label: (withPrice[1] as string).trim(),
      url: (withPrice[2] as string).trim(),
      trailingPrice: parsePriceAmount(withPrice[3] as string),
    };
  }
  return null;
}

function isProductLink(label: string, url: string): boolean {
  if (PROMO_LINK_TEXT_RE.test(label)) return false;
  if (NON_PRODUCT_URL_RE.test(url)) return false;
  if (/\/(?:p|prod|product|pd|item|dp|ip)\//i.test(url) || /\/(?:A-|p-)[A-Za-z0-9_-]+/i.test(url)) {
    return true;
  }
  // Allow generic shop product URLs inside the cart section unless clearly non-product
  return label.length >= 3 && !/^(?:home|login|sign in|help|terms|privacy)$/i.test(label);
}

function parsePriceLine(line: string): number | null {
  const trimmed = line.trim();
  const prefixRe = new RegExp(`^${CURRENCY_TOKEN}\\s*${AMOUNT_TOKEN}$`, "i");
  const suffixRe = new RegExp(`^${AMOUNT_TOKEN}\\s*(?:€|EUR|ZAR)$`, "i");
  const m1 = prefixRe.exec(trimmed);
  if (m1?.[1]) return parsePriceAmount(m1[1]);
  const m2 = suffixRe.exec(trimmed);
  if (m2?.[1]) return parsePriceAmount(m2[1]);
  return null;
}

function parseSavingsLine(line: string): number | null {
  const re = new RegExp(
    `^(?:Save|Saving|You save|Discount|Off)\\s*[:\\-]?\\s*${CURRENCY_TOKEN}\\s*${AMOUNT_TOKEN}$`,
    "i",
  );
  const m = re.exec(line.trim());
  return m?.[1] ? parsePriceAmount(m[1]) : null;
}

function parseWasPriceLine(line: string): boolean {
  return new RegExp(`^(?:Was|Old price|RRP|Reg\\.?|Normally)\\s*[:\\-]?\\s*${CURRENCY_TOKEN}`, "i").test(
    line.trim(),
  );
}

function parseUnitPriceLine(line: string): { qty?: number; unitPrice: number } | null {
  const trimmed = line.trim();
  // e.g. "2 × R44.99" or "2 @ R44.99" or "2 x R44.99 each"
  const multRe = new RegExp(
    `^(\\d{1,3})\\s*[x×@]\\s*${CURRENCY_TOKEN}\\s*${AMOUNT_TOKEN}(?:\\s*(?:ea|each|\\/\\s*ea))?$`,
    "i",
  );
  const m1 = multRe.exec(trimmed);
  if (m1?.[1] && m1[2]) {
    const qty = Number.parseInt(m1[1], 10);
    const unitPrice = parsePriceAmount(m1[2]);
    if (qty > 0 && unitPrice !== null) return { qty, unitPrice };
  }

  // e.g. "R44.99 each" or "R44.99 / ea"
  const eachRe = new RegExp(`^${CURRENCY_TOKEN}\\s*${AMOUNT_TOKEN}\\s*(?:ea|each|\\/\\s*ea|\\/\\s*each)$`, "i");
  const m2 = eachRe.exec(trimmed);
  if (m2?.[1]) {
    const unitPrice = parsePriceAmount(m2[1]);
    if (unitPrice !== null) return { unitPrice };
  }

  return null;
}

function parseExplicitQtyLine(line: string, prevLine: string | undefined, nextLine: string | undefined): number | null {
  const trimmed = line.trim();
  const explicitPatterns: readonly RegExp[] = [
    /^(?:Qty|Quantity)\s*[:\-]?\s*(\d{1,3})$/i,
    /^(\d{1,3})\s*[x×]$/i,
    /^[x×]\s*(\d{1,3})$/i,
  ];
  for (const re of explicitPatterns) {
    const m = re.exec(trimmed);
    if (m?.[1]) {
      const n = Number.parseInt(m[1], 10);
      if (n >= 1 && n <= 999) return n;
    }
  }

  // Standalone integer between `-` and `+` buttons OR right after bare `Qty`
  if (/^\d{1,2}$/.test(trimmed)) {
    const n = Number.parseInt(trimmed, 10);
    if (n >= 1 && n <= 99) {
      const prevIsMinusOrQty = Boolean(prevLine && (/^[-−]$/.test(prevLine) || /^qty$/i.test(prevLine)));
      const nextIsPlus = Boolean(nextLine && /^\+$/.test(nextLine));
      if (prevIsMinusOrQty || nextIsPlus) return n;
    }
  }

  return null;
}

function parseInlineItemLine(line: string): {
  rawName: string;
  qty: number;
  hasExplicitQty: boolean;
  lineTotal: number;
} | null {
  const trimmed = line.trim();
  // Match "2x Product Name ... R69.98" or "Product Name - R34.99" or "Product Name   $4.99"
  const re = new RegExp(
    `^(?:(\\d{1,3})\\s*[x×]\\s+)?(.+?)(?:\\s*[-–\\u2014|]\\s*|\\s{2,}|\\s+)${CURRENCY_TOKEN}\\s*${AMOUNT_TOKEN}$`,
    "i",
  );
  const m = re.exec(trimmed);
  if (!m?.[2] || !m[3]) return null;
  const candidateName = m[2].trim();
  // Reject summary/savings/was lines
  if (
    /^(?:Save|Saving|You save|Was|Total|Cart total|Subtotal|Delivery|Balance|Combo For|\d+\s+For)\b/i.test(
      candidateName,
    )
  ) {
    return null;
  }
  const lineTotal = parsePriceAmount(m[3]);
  if (lineTotal === null) return null;

  let qty = 1;
  let hasExplicitQty = false;
  let cleanName = candidateName;
  if (m[1]) {
    qty = Number.parseInt(m[1], 10);
    hasExplicitQty = qty > 0;
  } else {
    const suffixQty = /^(.+?)\s*\(?[x×]\s*(\d{1,3})\)?$/i.exec(candidateName);
    if (suffixQty?.[1] && suffixQty[2]) {
      cleanName = suffixQty[1].trim();
      qty = Number.parseInt(suffixQty[2], 10);
      hasExplicitQty = qty > 0;
    }
  }

  if (cleanName.length < 2) return null;
  return { rawName: cleanName, qty: Math.max(1, qty), hasExplicitQty, lineTotal };
}

function isUiNoise(line: string): boolean {
  return UI_NOISE_PATTERNS.some((re) => re.test(line.trim()));
}

function scoreInferredQty(item: InternalItem, q: number): number | null {
  if (item.hasExplicitQty || item.lineTotal === null || item.lineTotal <= 0 || q < 2) return null;
  const cents = Math.round(item.lineTotal * 100);
  if (cents % q !== 0) return null;

  const unitCents = cents / q;
  if (unitCents < 100) return null; // unrealistic < 1.00 unit grocery item

  const unitRem = unitCents % 100;
  const origRem = cents % 100;
  let score = 0;

  // 1. Line savings divisibility signal (e.g., Save R10.00 across 2 items -> R5.00 each)
  if (item.lineSavings !== null && item.lineSavings > 0) {
    const savCents = Math.round(item.lineSavings * 100);
    if (savCents % q === 0) {
      const savPerUnit = savCents / q;
      if (savPerUnit % 100 === 0) score += 80;
      else if (savPerUnit % 50 === 0) score += 50;
      else score += 25;
    }
  }

  // 2. Retail unit-price ending patterns (.98 / 2 = .99, .97 / 3 = .99, .96 / 4 = .99, .90 / 2 = .95, etc.)
  if (unitRem === 99 && origRem === (99 * q) % 100) {
    score += 100;
  } else if (unitRem === 95 && origRem === (95 * q) % 100) {
    score += 80;
  } else if (unitRem === 90) {
    score += 55;
  } else if (unitRem === 50) {
    score += 45;
  } else if (unitRem === 0) {
    score += 40;
  } else if (unitRem === 49 || unitRem === 79 || unitRem === 89 || unitRem === 69 || unitRem === 39 || unitRem === 29 || unitRem === 19) {
    score += 20;
  } else if (unitRem % 5 === 0) {
    score += 10;
  } else {
    score -= 10;
  }

  // Slight penalty if the lineTotal itself already ends in .99 (typical single-unit retail price)
  if (origRem === 99) {
    score -= 25;
  }

  return score;
}

function reconcileQuantities(
  items: InternalItem[],
  reportedItemCount: number | null,
  reportedSubtotal: number | null,
  currency: string | null,
  warnings: string[],
): boolean {
  const curSymbol = (currency && CURRENCY_SYMBOLS[currency.toUpperCase()]) ?? "$";
  const currentItemCount = items.reduce((sum, item) => sum + item.qty, 0);
  const pricedItems = items.filter((i) => i.lineTotal !== null);
  const computedSubtotal = round2(pricedItems.reduce((sum, item) => sum + (item.lineTotal ?? 0), 0));

  if (reportedItemCount === null) {
    return reportedSubtotal === null || Math.abs(computedSubtotal - reportedSubtotal) <= 0.05;
  }

  if (currentItemCount === reportedItemCount) {
    if (reportedSubtotal !== null && Math.abs(computedSubtotal - reportedSubtotal) > 0.05) {
      warnings.push(
        `Parsed subtotal (${curSymbol}${computedSubtotal.toFixed(2)}) differs from reported subtotal (${curSymbol}${reportedSubtotal.toFixed(2)}).`,
      );
      return false;
    }
    return true;
  }

  const delta = reportedItemCount - currentItemCount;
  const subtotalMatches =
    reportedSubtotal === null || Math.abs(computedSubtotal - reportedSubtotal) <= 0.05;

  if (delta > 0 && subtotalMatches && items.length > 0) {
    // Bounded DP over extra units (0..delta) across items to find highest-scoring exact reconciliation
    const NEG_INF = -1e9;
    let dp: number[] = Array(delta + 1).fill(NEG_INF);
    dp[0] = 0;
    const choice: Array<Array<{ extra: number; prev: number } | null>> = items.map(() =>
      Array(delta + 1).fill(null),
    );

    for (let idx = 0; idx < items.length; idx += 1) {
      const item = items[idx] as InternalItem;
      const nextDp: number[] = Array(delta + 1).fill(NEG_INF);
      const itemChoices = choice[idx] as Array<{ extra: number; prev: number } | null>;

      // Option 0: keep qty=1 (extra=0)
      for (let d = 0; d <= delta; d += 1) {
        if ((dp[d] as number) > NEG_INF / 2) {
          nextDp[d] = dp[d] as number;
          itemChoices[d] = { extra: 0, prev: d };
        }
      }

      // Options extra=1..min(delta, 15) -> qty = 1 + extra
      const maxExtra = Math.min(delta, 15);
      for (let extra = 1; extra <= maxExtra; extra += 1) {
        const q = 1 + extra;
        const s = scoreInferredQty(item, q);
        if (s === null) continue;
        for (let d = extra; d <= delta; d += 1) {
          const prevScore = dp[d - extra] as number;
          if (prevScore <= NEG_INF / 2) continue;
          const candidateScore = prevScore + s;
          if (candidateScore > (nextDp[d] as number)) {
            nextDp[d] = candidateScore;
            itemChoices[d] = { extra, prev: d - extra };
          }
        }
      }

      dp = nextDp;
    }

    if ((dp[delta] as number) > NEG_INF / 2) {
      // Backtrack chosen quantities
      let rem = delta;
      for (let idx = items.length - 1; idx >= 0; idx -= 1) {
        const chosen = choice[idx]?.[rem];
        if (!chosen) continue;
        if (chosen.extra > 0) {
          const item = items[idx] as InternalItem;
          const q = 1 + chosen.extra;
          item.qty = q;
          item.qtyInferred = true;
          if (item.lineTotal !== null) {
            item.unitPrice = round2(item.lineTotal / q);
          }
          warnings.push(
            `Inferred qty=${q} for "${item.rawName}" (${curSymbol}${(item.lineTotal ?? 0).toFixed(2)} / ${q} = ${curSymbol}${(item.unitPrice ?? 0).toFixed(2)} each) because the pasted webpage hid <input> quantity values.`,
          );
        }
        rem = chosen.prev;
      }
      return true;
    }
  }

  warnings.push(
    `Cart item count mismatch: parsed ${currentItemCount} unit(s) across ${items.length} line(s), but cart header reports ${reportedItemCount}.`,
  );
  if (reportedSubtotal !== null && Math.abs(computedSubtotal - reportedSubtotal) > 0.05) {
    warnings.push(
      `Parsed subtotal (${curSymbol}${computedSubtotal.toFixed(2)}) differs from reported subtotal (${curSymbol}${reportedSubtotal.toFixed(2)}).`,
    );
  }
  return false;
}

/**
 * Deterministically parse raw copied webpage text (desktop or mobile selection, markdown links or plain text)
 * from South African and international supermarket cart pages.
 *
 * Extracts retailer/branch/area/totals/loyalty metadata before stripping navigation chrome and upsell carousels,
 * and reconciles hidden HTML `<input>` quantities when line totals sum to the reported cart subtotal.
 */
export function parseCartText(rawText: string): ParsedCart {
  const normalized = rawText.replace(/\r\n?/g, "\n");
  const rawLines = normalized
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  // Locate cart start and hard-stop slice bounds
  let cartStartIdx = 0;
  let foundStartHeader = false;
  for (let i = 0; i < rawLines.length; i += 1) {
    if (CART_START_RE.test(rawLines[i] as string)) {
      cartStartIdx = i + 1;
      foundStartHeader = true;
      break;
    }
  }

  let hardStopIdx = rawLines.length;
  for (let i = cartStartIdx; i < rawLines.length; i += 1) {
    if (HARD_STOP_RE.test(rawLines[i] as string)) {
      hardStopIdx = i;
      break;
    }
  }

  const preUpsellText = rawLines.slice(0, hardStopIdx).join("\n");
  const { retailer, retailerName, country, currency } = detectRetailerAndCountry(normalized);
  const storeBranch = extractStoreBranch(preUpsellText);
  const area = country === "ZA" || !country ? detectArea(storeBranch, preUpsellText) : null;

  const reportedItemCount = extractReportedItemCount(preUpsellText);
  const postCartText = rawLines.slice(cartStartIdx).join("\n");
  const reportedSubtotal = extractReportedSubtotal(postCartText) ?? extractReportedSubtotal(normalized);
  const reportedSavings = extractReportedSavings(postCartText) ?? extractReportedSavings(normalized);
  const loyaltyPoints = extractLoyaltyPoints(normalized);

  const scanLines = rawLines.slice(cartStartIdx, hardStopIdx);
  const items: InternalItem[] = [];
  let current: InternalItem | null = null;
  let pendingPlainTitle: string | null = null;
  let currentCategory: string | null = null;

  const finalizeCurrent = () => {
    if (!current) return;
    if (current.isUpsell) {
      current = null;
      return;
    }
    if (current.unitPrice === null && current.lineTotal !== null) {
      current.unitPrice = round2(current.lineTotal / current.qty);
    } else if (current.lineTotal === null && current.unitPrice !== null) {
      current.lineTotal = round2(current.unitPrice * current.qty);
    }
    items.push(current);
    current = null;
  };

  for (let i = 0; i < scanLines.length; i += 1) {
    const line = scanLines[i] as string;
    const prev = i > 0 ? scanLines[i - 1] : undefined;
    const next = i + 1 < scanLines.length ? scanLines[i + 1] : undefined;

    // 1. Explicit "Add to cart" marker -> any item just created is an upsell recommendation, never a cart item
    if (/^add\s+to\s+(?:cart|basket|trolley)$/i.test(line)) {
      if (current) current.isUpsell = true;
      pendingPlainTitle = null;
      continue;
    }

    // 2. Markdown link `[Label](url)`
    const md = parseMarkdownLinkLine(line);
    if (md) {
      if (isProductLink(md.label, md.url)) {
        if (pendingPlainTitle) {
          currentCategory = pendingPlainTitle;
          pendingPlainTitle = null;
        }
        finalizeCurrent();
        current = {
          rawName: md.label,
          searchQuery: normalizeSearchQuery(md.label),
          productUrl: md.url,
          sku: extractSkuFromUrl(md.url),
          qty: 1,
          unitPrice: md.trailingPrice ?? null,
          lineTotal: md.trailingPrice ?? null,
          lineSavings: null,
          qtyInferred: false,
          hasExplicitQty: false,
          category: currentCategory,
        };
      }
      continue;
    }

    // 3. Savings line (`Save R5.00`)
    const savings = parseSavingsLine(line);
    if (savings !== null) {
      if (current) current.lineSavings = savings;
      continue;
    }

    // 4. Was / old price line (`Was R36.99`)
    if (parseWasPriceLine(line)) {
      continue;
    }

    // 5. Unit price / multiplier line (`2 × R44.99`, `R44.99 each`) — check BEFORE inline item!
    const unitInfo = parseUnitPriceLine(line);
    if (unitInfo) {
      if (!current && pendingPlainTitle) {
        current = {
          rawName: pendingPlainTitle,
          searchQuery: normalizeSearchQuery(pendingPlainTitle),
          productUrl: null,
          sku: null,
          qty: 1,
          unitPrice: null,
          lineTotal: null,
          lineSavings: null,
          qtyInferred: false,
          hasExplicitQty: false,
          category: currentCategory,
        };
        pendingPlainTitle = null;
      }
      if (current) {
        current.unitPrice = unitInfo.unitPrice;
        if (unitInfo.qty !== undefined) {
          current.qty = unitInfo.qty;
          current.hasExplicitQty = true;
        }
      }
      continue;
    }

    // 6. Plain price line (`R34.99`, `$4.99`, `£2.50`, `€3.20`)
    const price = parsePriceLine(line);
    if (price !== null) {
      if (!current && pendingPlainTitle) {
        current = {
          rawName: pendingPlainTitle,
          searchQuery: normalizeSearchQuery(pendingPlainTitle),
          productUrl: null,
          sku: null,
          qty: 1,
          unitPrice: null,
          lineTotal: null,
          lineSavings: null,
          qtyInferred: false,
          hasExplicitQty: false,
          category: currentCategory,
        };
        pendingPlainTitle = null;
      }
      if (current) {
        current.lineTotal = price;
      }
      continue;
    }

    // 7. Explicit quantity (`Qty 2`, `2x`, `-` / `2` / `+`)
    const explicitQty = parseExplicitQtyLine(line, prev, next);
    if (explicitQty !== null) {
      if (!current && pendingPlainTitle) {
        current = {
          rawName: pendingPlainTitle,
          searchQuery: normalizeSearchQuery(pendingPlainTitle),
          productUrl: null,
          sku: null,
          qty: explicitQty,
          unitPrice: null,
          lineTotal: null,
          lineSavings: null,
          qtyInferred: false,
          hasExplicitQty: true,
          category: currentCategory,
        };
        pendingPlainTitle = null;
      } else if (current) {
        current.qty = explicitQty;
        current.hasExplicitQty = true;
      }
      continue;
    }

    // 8. Inline single-line item (`2x Milk 2L R69.98` or `Milk 2L - R34.99`)
    const inline = parseInlineItemLine(line);
    if (inline) {
      if (pendingPlainTitle) {
        currentCategory = pendingPlainTitle;
        pendingPlainTitle = null;
      }
      finalizeCurrent();
      current = {
        rawName: inline.rawName,
        searchQuery: normalizeSearchQuery(inline.rawName),
        productUrl: null,
        sku: null,
        qty: inline.qty,
        unitPrice: round2(inline.lineTotal / inline.qty),
        lineTotal: inline.lineTotal,
        lineSavings: null,
        qtyInferred: false,
        hasExplicitQty: inline.hasExplicitQty,
        category: currentCategory,
      };
      continue;
    }

    // 9. Known category header
    if (KNOWN_CATEGORY_RE.test(line)) {
      finalizeCurrent();
      pendingPlainTitle = null;
      currentCategory = line;
      continue;
    }

    // 10. UI noise
    if (isUiNoise(line)) {
      continue;
    }

    // 11. Skip top-nav / generic header lines when no start header was matched
    if (
      !foundStartHeader &&
      /^(?:Skip to |You're shopping:|Switch to:|Account:|Shop Aisles|Smart Shopper|Occasions|Summer|Christmas|More)$/i.test(
        line,
      )
    ) {
      continue;
    }

    // 12. Pack-size continuation line for a pending plain-text title (e.g. "Clover Milk" then "2L")
    if (pendingPlainTitle && PACK_ONLY_RE.test(line)) {
      pendingPlainTitle = `${pendingPlainTitle} ${line}`.trim();
      continue;
    }

    // 13. Plain-text candidate: if previous pending title never got a price/qty, promote it to category
    if (pendingPlainTitle) {
      currentCategory = pendingPlainTitle;
      pendingPlainTitle = null;
    }

    // If current item already has a price, finalize it before starting a new plain-text candidate
    if (current && current.lineTotal !== null) {
      finalizeCurrent();
    }

    // If current item has NO price yet and another plain line arrives, treat non-URL current as finished only if priced, otherwise keep pending
    if (!current) {
      pendingPlainTitle = line;
    }
  }

  finalizeCurrent();

  const warnings: string[] = [];
  const reconciled = reconcileQuantities(items, reportedItemCount, reportedSubtotal, currency, warnings);

  const computedItemCount = items.reduce((sum, item) => sum + item.qty, 0);
  const computedSubtotal = round2(items.reduce((sum, item) => sum + (item.lineTotal ?? 0), 0));

  const cleanedItems: ParsedCartItem[] = items.map(({ hasExplicitQty: _h, isUpsell: _u, ...rest }) => rest);

  return {
    retailer,
    retailerName,
    country,
    currency,
    storeBranch,
    area,
    reportedItemCount,
    reportedSubtotal,
    reportedSavings,
    loyaltyPoints,
    computedItemCount,
    computedSubtotal,
    reconciled,
    items: cleanedItems,
    warnings,
  };
}
