#!/usr/bin/env node

// src/cli.ts
import { readFile as fsReadFile } from "fs/promises";

// src/constants.ts
var DEFAULT_BASE_URL = "https://azlabs.ai/api/v1/grocery";
var DEFAULT_TIMEOUT_MS = 45e3;
var DEFAULT_MAX_RETRIES = 2;
var DEFAULT_RETRY_DELAY_MS = 300;
var MAX_RETRY_DELAY_MS = 8e3;
var MAX_BASKET_ITEMS = 15;
var MAX_COMPARE_LIMIT = 10;
var MAX_SEARCH_LIMIT = 20;
var ALL_STORES = ["pnp", "checkers", "shoprite", "woolworths", "makro"];
var COUNTRIES = [
  "ZA",
  "US",
  "GB",
  "CA",
  "AU",
  "FR",
  "DE",
  "NL",
  "ES",
  "IE",
  "NZ",
  "CH",
  "SG",
  "SE",
  "IT",
  "AE",
  "BE",
  "AT",
  "NO",
  "DK",
  "FI",
  "IL",
  "CZ",
  "PL",
  "HU",
  "RU",
  "JP",
  "TW",
  "HK",
  "TH",
  "PH",
  "MX"
];
var TOTAL_STORE_COUNT = 340;
var COUNTRY_COUNT = COUNTRIES.length;
var COUNTRY_CURRENCIES = {
  ZA: "ZAR",
  US: "USD",
  GB: "GBP",
  CA: "CAD",
  AU: "AUD",
  FR: "EUR",
  DE: "EUR",
  NL: "EUR",
  ES: "EUR",
  IE: "EUR",
  NZ: "NZD",
  CH: "CHF",
  SG: "SGD",
  SE: "SEK",
  IT: "EUR",
  AE: "AED",
  BE: "EUR",
  AT: "EUR",
  NO: "NOK",
  DK: "DKK",
  FI: "EUR",
  IL: "ILS",
  CZ: "CZK",
  PL: "PLN",
  HU: "HUF",
  RU: "RUB",
  JP: "JPY",
  TW: "TWD",
  HK: "HKD",
  TH: "THB",
  PH: "PHP",
  MX: "MXN"
};
var CURRENCY_SYMBOLS = {
  ZAR: "R",
  USD: "$",
  GBP: "\xA3",
  CAD: "CA$",
  AUD: "A$",
  EUR: "\u20AC",
  NZD: "NZ$",
  CHF: "CHF ",
  SGD: "S$",
  SEK: "kr ",
  AED: "AED ",
  NOK: "kr ",
  DKK: "kr ",
  ILS: "\u20AA",
  CZK: "K\u010D ",
  PLN: "z\u0142 ",
  HUF: "Ft ",
  RUB: "\u20BD",
  JPY: "\xA5",
  TWD: "NT$",
  HKD: "HK$",
  THB: "\u0E3F",
  PHP: "\u20B1",
  MXN: "MX$"
};
function normalizeCountryCode(value) {
  if (typeof value !== "string") return null;
  const upper = value.trim().toUpperCase();
  if (!upper) return null;
  if (upper === "UK") return "GB";
  return COUNTRIES.includes(upper) ? upper : null;
}
var ZA_EXTRA_STORES = ["za_spar", "za_takealot", "za_dischem", "za_clicks"];
var STORE_NAMES = {
  pnp: "Pick n Pay",
  checkers: "Checkers",
  shoprite: "Shoprite",
  woolworths: "Woolworths",
  makro: "Makro"
};
var AREAS = [
  {
    slug: "western-cape",
    province: "Western Cape",
    place: "Cape Town",
    suburb: "Claremont",
    woolworthsZone: 10,
    woolworthsExact: true,
    makroPincode: "7700"
  },
  {
    slug: "gauteng",
    province: "Gauteng",
    place: "Johannesburg",
    suburb: "Sandton",
    woolworthsZone: 30,
    woolworthsExact: true,
    makroPincode: "2196"
  },
  {
    slug: "kwazulu-natal",
    province: "KwaZulu-Natal",
    place: "Durban",
    suburb: "Umhlanga",
    woolworthsZone: 60,
    woolworthsExact: true,
    makroPincode: "4320"
  },
  {
    slug: "eastern-cape",
    province: "Eastern Cape",
    place: "Gqeberha",
    suburb: "Walmer",
    woolworthsZone: 10,
    woolworthsExact: false,
    makroPincode: "6001"
  },
  {
    slug: "free-state",
    province: "Free State",
    place: "Bloemfontein",
    suburb: "Brandwag",
    woolworthsZone: 30,
    woolworthsExact: false,
    makroPincode: "9301"
  },
  {
    slug: "limpopo",
    province: "Limpopo",
    place: "Polokwane",
    suburb: "Polokwane Central",
    woolworthsZone: 30,
    woolworthsExact: false,
    makroPincode: "0700"
  },
  {
    slug: "mpumalanga",
    province: "Mpumalanga",
    place: "Mbombela",
    suburb: "Nelspruit",
    woolworthsZone: 30,
    woolworthsExact: false,
    makroPincode: "1200"
  },
  {
    slug: "north-west",
    province: "North West",
    place: "Rustenburg",
    suburb: "Rustenburg Central",
    woolworthsZone: 30,
    woolworthsExact: false,
    makroPincode: "0299"
  },
  {
    slug: "northern-cape",
    province: "Northern Cape",
    place: "Kimberley",
    suburb: "Kimberley Central",
    woolworthsZone: 10,
    woolworthsExact: false,
    makroPincode: "8301"
  }
];
var AREA_SLUGS = AREAS.map((area) => area.slug);
var DEFAULT_AREA = "western-cape";
var DELIVERY_FEES_ZAR = {
  checkers: 35,
  pnp: 35,
  woolworths: 50,
  makro: 90,
  shoprite: 0
};

// src/cartParser.ts
var CURRENCY_TOKEN = "(?:R|ZAR|US\\$|CA\\$|C\\$|A\\$|AU\\$|NZ\\$|S\\$|CHF|AED|ILS|\u20AA|SEK|NOK|DKK|kr|\xA3|GBP|\u20AC|EUR|\\$)";
var AMOUNT_TOKEN = "(\\d{1,3}(?:[\\s.,]\\d{3})*(?:[.,]\\d{1,2})|\\d+(?:[.,]\\d{1,2})?)";
var AREA_KEYWORDS = [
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
      "v&a waterfront"
    ]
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
      "hyde park"
    ]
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
      "gateway"
    ]
  },
  {
    area: "eastern-cape",
    terms: ["eastern cape", "gqeberha", "port elizabeth", "walmer", "east london", "makhanda"]
  },
  {
    area: "free-state",
    terms: ["free state", "bloemfontein", "brandwag"]
  },
  {
    area: "limpopo",
    terms: ["limpopo", "polokwane"]
  },
  {
    area: "mpumalanga",
    terms: ["mpumalanga", "mbombela", "nelspruit"]
  },
  {
    area: "north-west",
    terms: ["north west", "north-west", "rustenburg", "potchefstroom"]
  },
  {
    area: "northern-cape",
    terms: ["northern cape", "kimberley"]
  }
];
var CART_START_RE = /^(?:your cart|shopping cart|your trolley|your basket|my cart|my basket|items in your cart|cart items|basket items|votre panier|mon panier)(?:\s*\(\d+\)|\s+\d+\s+items?)?$/i;
var HARD_STOP_RE = /^(?:we think you may like these|you may also like|you might also like|frequently bought together|recommended for you|customers also bought|similar items|people also bought|more like this|complete your meal|cart total|basket total|trolley total|order summary|checkout summary|proceed to checkout|go to checkout|continue to checkout|help & contact|need help\??)\b/i;
var UI_NOISE_PATTERNS = [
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
  /^\d+\s*\/\s*\d+$/
];
var KNOWN_CATEGORY_RE = /^(?:fresh\s+fruit\s*(?:&|and)\s*vegetables|fresh\s+meat[,\s]+poultry\s*(?:&|and)\s*seafood|meat[,\s]+poultry\s*(?:&|and)\s*seafood|household\s*(?:&|and)\s*cleaning|milk[,\s]+dairy\s*(?:&|and)\s*eggs|bakery|food\s+cupboard|pantry|beverages|frozen(?:\s+food)?|deli\s*(?:&|and)\s*party|personal\s+care(?:\s*(?:&|and)\s*hygiene)?|health\s*(?:&|and)\s*wellness|baby|pet\s+care|ready\s+meals(?:\s*(?:&|and)\s*desserts)?|chocolate,\s*chips\s*(?:&|and)\s*snacks|chilled\s*(?:&|and)\s*dairy|fruit\s*(?:&|and)\s*veg|meat\s*(?:&|and)\s*poultry|cleaning\s*(?:&|and)\s*household)$/i;
var PROMO_LINK_TEXT_RE = /^(?:combo\s+for\s+|save\s+|\d+\s+for\s+|r\d|select alternative|view offer|shop the offer|personal discounts|go to my personal discounts|buy again|favourites|favorites|shopping list|hypermarket|clothing|delivery to:|today\s+\d|tomorrow\s+\d|\d+$)/i;
var NON_PRODUCT_URL_RE = /\/(?:shop-the-offer|cart|basket|checkout|favourites|favorites|buy-again|shopping-lists?|delivery-details|select-address|online-specials|catalogues|personaldiscounts|faqs|ols-tncs|cpa|help-and-contact|careers|about-us|store-locator|returns-policy|privacy-portal)\b/i;
var PACK_ONLY_RE = /^(?:\d+(?:[.,]\d+)?\s*(?:g|kg|ml|l|lt|ltr|pack|pk|s|ea|each|pc|pcs)|single|prepack)$/i;
var HOUSE_BRAND_PREFIXES = [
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
  /^housebrand\s+/i
];
function round2(n) {
  return Math.round(n * 100) / 100;
}
function parsePriceAmount(raw) {
  let s = raw.trim().replace(/\s+/g, "");
  if (!s) return null;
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
function normalizeSearchQuery(rawName) {
  let q = rawName.replace(/[’‘]/g, "'").replace(/\s+/g, " ").trim();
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
function detectRetailerAndCountry(text) {
  const lower = text.toLowerCase();
  let retailer = null;
  let retailerName = null;
  let country = null;
  let currency = null;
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
function cleanBranchName(raw) {
  return raw.replace(/(?:Today|Tomorrow|Mon(?:day)?|Tue(?:sday)?|Wed(?:nesday)?|Thu(?:rsday)?|Fri(?:day)?|Sat(?:urday)?|Sun(?:day)?)\s*\d{1,2}:\d{2}.*$/i, "").replace(/\s+(?:Today|Tomorrow|Delivery|Collection|Select address|Change store).*$/i, "").replace(/\s+/g, " ").trim();
}
function extractStoreBranch(text) {
  const brandGroup = "(Pick\\s*n\\s*Pay|Checkers(?:\\s+Sixty60)?|Woolworths|SPAR|Makro|Shoprite)";
  const linkRe = new RegExp(
    `\\[${brandGroup}\\s+([^\\]\\n]+?)\\]\\([^)]*(?:delivery-details|select-address|store|branch|collection)[^)]*\\)`,
    "i"
  );
  const linkMatch = linkRe.exec(text);
  if (linkMatch) {
    const cleaned = cleanBranchName(`${linkMatch[1]} ${linkMatch[2]}`);
    if (cleaned.length > (linkMatch[1]?.length ?? 0) + 1) return cleaned;
  }
  const labeledRe = new RegExp(
    `(?:Delivering from|Shopping at|Selected store|Store branch|Branch|Store)\\s*[:\\-]\\s*(${brandGroup}\\s+[A-Za-z][A-Za-z0-9\\s'-]{1,40})`,
    "i"
  );
  const labeledMatch = labeledRe.exec(text);
  if (labeledMatch?.[1]) {
    const cleaned = cleanBranchName(labeledMatch[1]);
    if (cleaned) return cleaned;
  }
  const lineRe = new RegExp(
    `^${brandGroup}\\s+([A-Z][A-Za-z0-9\\s'-]{1,35}?)(?:\\s*(?:Today|Tomorrow|\\d{1,2}:\\d{2})|$)`,
    "m"
  );
  const lineMatch = lineRe.exec(text);
  if (lineMatch) {
    const candidate = cleanBranchName(`${lineMatch[1]} ${lineMatch[2]}`);
    if (candidate && !/\b(?:All Rights Reserved|Glossary|Franchise|Home|Clothing|Store Account)\b/i.test(candidate)) {
      return candidate;
    }
  }
  return null;
}
function detectArea(storeBranch, preUpsellText) {
  const sources = [storeBranch, preUpsellText].filter((s) => Boolean(s));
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
function extractReportedItemCount(text) {
  const patterns = [
    /(?:Your cart|Shopping cart|Your trolley|Your basket|My cart|My basket)\s*(?:\n\s*)?\((\d{1,4})(?:\s*items?)?\)/i,
    /\bitem limit\s*(\d{1,4})\s*\/\s*\d{1,4}\b/i,
    /^\[(\d{1,4})\]\([^)]*\/(?:cart|basket|trolley)[^)]*\)/im,
    /\b(\d{1,4})\s+items?\s+in\s+(?:your\s+)?(?:cart|basket|trolley)\b/i,
    /^\((\d{1,4})\s+items?\)$/im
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
function extractReportedSubtotal(text) {
  const specificRe = new RegExp(
    `(?:Cart total|Basket total|Trolley total|Cart subtotal|Order subtotal|Subtotal|Sub-total)\\s*[:\\-]?\\s*(?:\\n\\s*)?${CURRENCY_TOKEN}?\\s*${AMOUNT_TOKEN}`,
    "i"
  );
  const specific = specificRe.exec(text);
  if (specific?.[1]) {
    const val = parsePriceAmount(specific[1]);
    if (val !== null) return val;
  }
  const genericRe = new RegExp(
    `^(?:Estimated total|Order total|Balance to pay|Total)\\s*[:\\-]?\\s*(?:\\n\\s*)?${CURRENCY_TOKEN}\\s*${AMOUNT_TOKEN}`,
    "im"
  );
  const generic = genericRe.exec(text);
  if (generic?.[1]) {
    const val = parsePriceAmount(generic[1]);
    if (val !== null) return val;
  }
  return null;
}
function extractReportedSavings(text) {
  const re = new RegExp(
    `(?:You['\u2019]re saving|You saved|You save|Total savings?|Cart savings?)\\s*[:\\-]?\\s*(?:\\n\\s*)?${CURRENCY_TOKEN}?\\s*${AMOUNT_TOKEN}`,
    "i"
  );
  const m = re.exec(text);
  return m?.[1] ? parsePriceAmount(m[1]) : null;
}
function extractLoyaltyPoints(text) {
  const re = new RegExp(
    `(?:Smart Shopper points(?:\\s+available\\s+to\\s+spend)?|Xtra Savings(?:\\s+available)?|WRewards(?:\\s+available)?|Loyalty points(?:\\s+available)?|Rewards balance)\\s*[:\\-]?\\s*(?:\\n\\s*)?${CURRENCY_TOKEN}?\\s*${AMOUNT_TOKEN}`,
    "i"
  );
  const m = re.exec(text);
  return m?.[1] ? parsePriceAmount(m[1]) : null;
}
function extractSkuFromUrl(url) {
  const patterns = [
    /\/p\/([A-Za-z0-9_-]+)/i,
    /\/(?:A-|p-)([A-Za-z0-9_-]+)/i,
    /\/dp\/([A-Za-z0-9]+)/i,
    /\/ip\/[^/]+\/(\d+)/i
  ];
  for (const re of patterns) {
    const m = re.exec(url);
    if (m?.[1]) return m[1];
  }
  return null;
}
function parseMarkdownLinkLine(line) {
  const trimmed = line.trim();
  const exact = /^\[([^\]]+)\]\((https?:\/\/[^)\s]+|\/[^)\s]+)\)$/.exec(trimmed);
  if (exact) {
    return { label: exact[1].trim(), url: exact[2].trim(), trailingPrice: null };
  }
  const withPrice = new RegExp(
    `^\\[([^\\]]+)\\]\\((https?:\\/\\/[^)\\s]+|\\/[^)\\s]+)\\)(?:\\s*[-\u2013\\u2014|]?\\s*)${CURRENCY_TOKEN}\\s*${AMOUNT_TOKEN}$`,
    "i"
  ).exec(trimmed);
  if (withPrice) {
    return {
      label: withPrice[1].trim(),
      url: withPrice[2].trim(),
      trailingPrice: parsePriceAmount(withPrice[3])
    };
  }
  return null;
}
function isProductLink(label, url) {
  if (PROMO_LINK_TEXT_RE.test(label)) return false;
  if (NON_PRODUCT_URL_RE.test(url)) return false;
  if (/\/(?:p|prod|product|pd|item|dp|ip)\//i.test(url) || /\/(?:A-|p-)[A-Za-z0-9_-]+/i.test(url)) {
    return true;
  }
  return label.length >= 3 && !/^(?:home|login|sign in|help|terms|privacy)$/i.test(label);
}
function parsePriceLine(line) {
  const trimmed = line.trim();
  const prefixRe = new RegExp(`^${CURRENCY_TOKEN}\\s*${AMOUNT_TOKEN}$`, "i");
  const suffixRe = new RegExp(`^${AMOUNT_TOKEN}\\s*(?:\u20AC|EUR|ZAR)$`, "i");
  const m1 = prefixRe.exec(trimmed);
  if (m1?.[1]) return parsePriceAmount(m1[1]);
  const m2 = suffixRe.exec(trimmed);
  if (m2?.[1]) return parsePriceAmount(m2[1]);
  return null;
}
function parseSavingsLine(line) {
  const re = new RegExp(
    `^(?:Save|Saving|You save|Discount|Off)\\s*[:\\-]?\\s*${CURRENCY_TOKEN}\\s*${AMOUNT_TOKEN}$`,
    "i"
  );
  const m = re.exec(line.trim());
  return m?.[1] ? parsePriceAmount(m[1]) : null;
}
function parseWasPriceLine(line) {
  return new RegExp(`^(?:Was|Old price|RRP|Reg\\.?|Normally)\\s*[:\\-]?\\s*${CURRENCY_TOKEN}`, "i").test(
    line.trim()
  );
}
function parseUnitPriceLine(line) {
  const trimmed = line.trim();
  const multRe = new RegExp(
    `^(\\d{1,3})\\s*[x\xD7@]\\s*${CURRENCY_TOKEN}\\s*${AMOUNT_TOKEN}(?:\\s*(?:ea|each|\\/\\s*ea))?$`,
    "i"
  );
  const m1 = multRe.exec(trimmed);
  if (m1?.[1] && m1[2]) {
    const qty = Number.parseInt(m1[1], 10);
    const unitPrice = parsePriceAmount(m1[2]);
    if (qty > 0 && unitPrice !== null) return { qty, unitPrice };
  }
  const eachRe = new RegExp(`^${CURRENCY_TOKEN}\\s*${AMOUNT_TOKEN}\\s*(?:ea|each|\\/\\s*ea|\\/\\s*each)$`, "i");
  const m2 = eachRe.exec(trimmed);
  if (m2?.[1]) {
    const unitPrice = parsePriceAmount(m2[1]);
    if (unitPrice !== null) return { unitPrice };
  }
  return null;
}
function parseExplicitQtyLine(line, prevLine, nextLine) {
  const trimmed = line.trim();
  const explicitPatterns = [
    /^(?:Qty|Quantity)\s*[:\-]?\s*(\d{1,3})$/i,
    /^(\d{1,3})\s*[x×]$/i,
    /^[x×]\s*(\d{1,3})$/i
  ];
  for (const re of explicitPatterns) {
    const m = re.exec(trimmed);
    if (m?.[1]) {
      const n = Number.parseInt(m[1], 10);
      if (n >= 1 && n <= 999) return n;
    }
  }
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
function parseInlineItemLine(line) {
  const trimmed = line.trim();
  const re = new RegExp(
    `^(?:(\\d{1,3})\\s*[x\xD7]\\s+)?(.+?)(?:\\s*[-\u2013\\u2014|]\\s*|\\s{2,}|\\s+)${CURRENCY_TOKEN}\\s*${AMOUNT_TOKEN}$`,
    "i"
  );
  const m = re.exec(trimmed);
  if (!m?.[2] || !m[3]) return null;
  const candidateName = m[2].trim();
  if (/^(?:Save|Saving|You save|Was|Total|Cart total|Subtotal|Delivery|Balance|Combo For|\d+\s+For)\b/i.test(
    candidateName
  )) {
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
function isUiNoise(line) {
  return UI_NOISE_PATTERNS.some((re) => re.test(line.trim()));
}
function scoreInferredQty(item, q) {
  if (item.hasExplicitQty || item.lineTotal === null || item.lineTotal <= 0 || q < 2) return null;
  const cents = Math.round(item.lineTotal * 100);
  if (cents % q !== 0) return null;
  const unitCents = cents / q;
  if (unitCents < 100) return null;
  const unitRem = unitCents % 100;
  const origRem = cents % 100;
  let score = 0;
  if (item.lineSavings !== null && item.lineSavings > 0) {
    const savCents = Math.round(item.lineSavings * 100);
    if (savCents % q === 0) {
      const savPerUnit = savCents / q;
      if (savPerUnit % 100 === 0) score += 80;
      else if (savPerUnit % 50 === 0) score += 50;
      else score += 25;
    }
  }
  if (unitRem === 99 && origRem === 99 * q % 100) {
    score += 100;
  } else if (unitRem === 95 && origRem === 95 * q % 100) {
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
  if (origRem === 99) {
    score -= 25;
  }
  return score;
}
function reconcileQuantities(items, reportedItemCount, reportedSubtotal, currency, warnings) {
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
        `Parsed subtotal (${curSymbol}${computedSubtotal.toFixed(2)}) differs from reported subtotal (${curSymbol}${reportedSubtotal.toFixed(2)}).`
      );
      return false;
    }
    return true;
  }
  const delta = reportedItemCount - currentItemCount;
  const subtotalMatches = reportedSubtotal === null || Math.abs(computedSubtotal - reportedSubtotal) <= 0.05;
  if (delta > 0 && subtotalMatches && items.length > 0) {
    const NEG_INF = -1e9;
    let dp = Array(delta + 1).fill(NEG_INF);
    dp[0] = 0;
    const choice = items.map(
      () => Array(delta + 1).fill(null)
    );
    for (let idx = 0; idx < items.length; idx += 1) {
      const item = items[idx];
      const nextDp = Array(delta + 1).fill(NEG_INF);
      const itemChoices = choice[idx];
      for (let d = 0; d <= delta; d += 1) {
        if (dp[d] > NEG_INF / 2) {
          nextDp[d] = dp[d];
          itemChoices[d] = { extra: 0, prev: d };
        }
      }
      const maxExtra = Math.min(delta, 15);
      for (let extra = 1; extra <= maxExtra; extra += 1) {
        const q = 1 + extra;
        const s = scoreInferredQty(item, q);
        if (s === null) continue;
        for (let d = extra; d <= delta; d += 1) {
          const prevScore = dp[d - extra];
          if (prevScore <= NEG_INF / 2) continue;
          const candidateScore = prevScore + s;
          if (candidateScore > nextDp[d]) {
            nextDp[d] = candidateScore;
            itemChoices[d] = { extra, prev: d - extra };
          }
        }
      }
      dp = nextDp;
    }
    if (dp[delta] > NEG_INF / 2) {
      let rem = delta;
      for (let idx = items.length - 1; idx >= 0; idx -= 1) {
        const chosen = choice[idx]?.[rem];
        if (!chosen) continue;
        if (chosen.extra > 0) {
          const item = items[idx];
          const q = 1 + chosen.extra;
          item.qty = q;
          item.qtyInferred = true;
          if (item.lineTotal !== null) {
            item.unitPrice = round2(item.lineTotal / q);
          }
          warnings.push(
            `Inferred qty=${q} for "${item.rawName}" (${curSymbol}${(item.lineTotal ?? 0).toFixed(2)} / ${q} = ${curSymbol}${(item.unitPrice ?? 0).toFixed(2)} each) because the pasted webpage hid <input> quantity values.`
          );
        }
        rem = chosen.prev;
      }
      return true;
    }
  }
  warnings.push(
    `Cart item count mismatch: parsed ${currentItemCount} unit(s) across ${items.length} line(s), but cart header reports ${reportedItemCount}.`
  );
  if (reportedSubtotal !== null && Math.abs(computedSubtotal - reportedSubtotal) > 0.05) {
    warnings.push(
      `Parsed subtotal (${curSymbol}${computedSubtotal.toFixed(2)}) differs from reported subtotal (${curSymbol}${reportedSubtotal.toFixed(2)}).`
    );
  }
  return false;
}
function parseCartText(rawText) {
  const normalized = rawText.replace(/\r\n?/g, "\n");
  const rawLines = normalized.split("\n").map((l) => l.trim()).filter((l) => l.length > 0);
  let cartStartIdx = 0;
  let foundStartHeader = false;
  for (let i = 0; i < rawLines.length; i += 1) {
    if (CART_START_RE.test(rawLines[i])) {
      cartStartIdx = i + 1;
      foundStartHeader = true;
      break;
    }
  }
  let hardStopIdx = rawLines.length;
  for (let i = cartStartIdx; i < rawLines.length; i += 1) {
    if (HARD_STOP_RE.test(rawLines[i])) {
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
  const items = [];
  let current = null;
  let pendingPlainTitle = null;
  let currentCategory = null;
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
    const line = scanLines[i];
    const prev = i > 0 ? scanLines[i - 1] : void 0;
    const next = i + 1 < scanLines.length ? scanLines[i + 1] : void 0;
    if (/^add\s+to\s+(?:cart|basket|trolley)$/i.test(line)) {
      if (current) current.isUpsell = true;
      pendingPlainTitle = null;
      continue;
    }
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
          category: currentCategory
        };
      }
      continue;
    }
    const savings = parseSavingsLine(line);
    if (savings !== null) {
      if (current) current.lineSavings = savings;
      continue;
    }
    if (parseWasPriceLine(line)) {
      continue;
    }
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
          category: currentCategory
        };
        pendingPlainTitle = null;
      }
      if (current) {
        current.unitPrice = unitInfo.unitPrice;
        if (unitInfo.qty !== void 0) {
          current.qty = unitInfo.qty;
          current.hasExplicitQty = true;
        }
      }
      continue;
    }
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
          category: currentCategory
        };
        pendingPlainTitle = null;
      }
      if (current) {
        current.lineTotal = price;
      }
      continue;
    }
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
          category: currentCategory
        };
        pendingPlainTitle = null;
      } else if (current) {
        current.qty = explicitQty;
        current.hasExplicitQty = true;
      }
      continue;
    }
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
        category: currentCategory
      };
      continue;
    }
    if (KNOWN_CATEGORY_RE.test(line)) {
      finalizeCurrent();
      pendingPlainTitle = null;
      currentCategory = line;
      continue;
    }
    if (isUiNoise(line)) {
      continue;
    }
    if (!foundStartHeader && /^(?:Skip to |You're shopping:|Switch to:|Account:|Shop Aisles|Smart Shopper|Occasions|Summer|Christmas|More)$/i.test(
      line
    )) {
      continue;
    }
    if (pendingPlainTitle && PACK_ONLY_RE.test(line)) {
      pendingPlainTitle = `${pendingPlainTitle} ${line}`.trim();
      continue;
    }
    if (pendingPlainTitle) {
      currentCategory = pendingPlainTitle;
      pendingPlainTitle = null;
    }
    if (current && current.lineTotal !== null) {
      finalizeCurrent();
    }
    if (!current) {
      pendingPlainTitle = line;
    }
  }
  finalizeCurrent();
  const warnings = [];
  const reconciled = reconcileQuantities(items, reportedItemCount, reportedSubtotal, currency, warnings);
  const computedItemCount = items.reduce((sum, item) => sum + item.qty, 0);
  const computedSubtotal = round2(items.reduce((sum, item) => sum + (item.lineTotal ?? 0), 0));
  const cleanedItems = items.map(({ hasExplicitQty: _h, isUpsell: _u, ...rest }) => rest);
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
    warnings
  };
}

// src/errors.ts
var AzLabsError = class extends Error {
  status;
  code;
  rateLimit;
  details;
  recovery;
  constructor(message, options) {
    super(message, options.cause !== void 0 ? { cause: options.cause } : void 0);
    this.name = "AzLabsError";
    this.status = options.status;
    this.code = options.code;
    this.rateLimit = options.rateLimit;
    this.details = options.details;
    this.recovery = options.details?.recovery;
    Object.setPrototypeOf(this, new.target.prototype);
  }
};
var AzLabsAuthError = class extends AzLabsError {
  requiredPlan;
  constructor(message, options) {
    super(message, options);
    this.name = "AzLabsAuthError";
    this.requiredPlan = options.requiredPlan;
  }
};
var AzLabsRateLimitError = class extends AzLabsError {
  retryAfterSeconds;
  resetsAt;
  upgradeUrl;
  planUrl;
  constructor(message, options) {
    super(message, options);
    this.name = "AzLabsRateLimitError";
    this.retryAfterSeconds = options.retryAfterSeconds;
    this.resetsAt = options.resetsAt;
    this.upgradeUrl = options.upgradeUrl;
    this.planUrl = options.planUrl;
  }
};
var AzLabsValidationError = class extends AzLabsError {
  constructor(message, options) {
    super(message, {
      status: options?.status ?? 400,
      code: options?.code ?? "validation_error",
      rateLimit: options?.rateLimit,
      details: options?.details,
      cause: options?.cause
    });
    this.name = "AzLabsValidationError";
  }
};
var AzLabsNotFoundError = class extends AzLabsError {
  constructor(message, options) {
    super(message, {
      status: options?.status ?? 404,
      code: options?.code ?? "not_found",
      rateLimit: options?.rateLimit,
      details: options?.details,
      cause: options?.cause
    });
    this.name = "AzLabsNotFoundError";
  }
};

// src/cartAudit.ts
function round22(n) {
  return Math.round(n * 100) / 100;
}
function toBasketLineOffer(offer, qty) {
  if (typeof offer.price !== "number" || !Number.isFinite(offer.price)) return null;
  return {
    memberPrice: offer.memberPrice,
    offerTerms: offer.offerTerms,
    locationStatus: offer.locationStatus,
    store: offer.store,
    storeName: offer.storeName || STORE_NAMES[offer.store] || offer.store,
    productId: offer.productId,
    sourceKind: offer.sourceKind,
    sourceAttribution: offer.sourceAttribution,
    observedAt: offer.observedAt === void 0 ? offer.priceObservedAt : offer.observedAt,
    fetchedAt: offer.fetchedAt,
    cacheStatus: offer.cacheStatus,
    cacheAgeSeconds: offer.cacheAgeSeconds,
    priceLocation: offer.priceLocation,
    name: offer.name,
    unitPriceZar: round22(offer.price),
    lineTotalZar: round22(offer.price * qty),
    inStock: offer.inStock,
    stockState: offer.stockState,
    promotions: offer.promotions ?? [],
    url: offer.url,
    retailerUrl: offer.retailerUrl,
    barcodes: offer.barcodes
  };
}
function sameProduct(name, pasted) {
  const normalize = (text) => text.normalize("NFKC").toLowerCase().replace(/(\d)\s+(?=kg\b|g\b|ml\b|l\b)/gu, "$1").replace(/\s+/gu, " ").trim();
  return normalize(name) === normalize(pasted);
}
function confirmed(offer, quantity) {
  const terms = offer.offerTerms;
  const now = Date.now();
  if (terms?.validFrom != null && !(Date.parse(terms.validFrom) <= now)) return false;
  if (terms?.validTo != null) {
    const end = terms.validTo.length === 10 ? terms.validTo + "T23:59:59.999Z" : terms.validTo;
    if (!(Date.parse(end) >= now)) return false;
  }
  return offer.inStock === true && (!offer.stockState || offer.stockState === "in_stock") && offer.priceStatus !== "conditional" && (!offer.locationStatus || offer.locationStatus === "exact") && (!offer.sourceKind || offer.sourceKind === "catalogue") && offer.cacheStatus !== "stale" && !terms?.requiresMembership && !terms?.conditions?.length && (terms?.minimumQuantity ?? 1) === 1 && !(offer.promotions ?? []).some((label) => /\b(?:coupon|voucher|app only|digital|clip|when you|must buy|buy any|buy \d+|minimum spend|limit \d+|bogo|bundle deal|\d+ for)\b/i.test(label) || offer.memberPrice == null && /\b(?:members?|membership|loyalty|rewards?|clubcard|with (?:your )?card|smart shopper|xtra savings|wrewards|optimum|prime)\b|scene\+/i.test(label)) && Number.isFinite(offer.unitPriceZar) && offer.unitPriceZar > 0 && round22(offer.unitPriceZar * quantity) === offer.lineTotalZar;
}
function referenceEstimate(offer, quantity) {
  return offer.locationStatus === "reference" && confirmed({
    ...offer,
    locationStatus: "exact",
    priceStatus: "confirmed"
  }, quantity);
}
function basketPriceStatus(summary) {
  if (!summary.itemsRequested || summary.itemsFound !== summary.itemsRequested) return "incomplete";
  return summary.priceStatus ?? "confirmed";
}
function pastedCartDifference(audit, summary) {
  if (basketPriceStatus(summary) !== "confirmed" || summary.itemsRequested !== audit.parsed.items.length || !audit.parsed.reconciled || audit.parsed.items.some((item) => item.qtyInferred || item.lineTotal === null) || !Number.isFinite(summary.subtotalZar)) return null;
  return round22(audit.pastedCartTotal - summary.subtotalZar);
}
async function auditCart(client, rawText, options = {}) {
  const parsed = parseCartText(rawText);
  if (parsed.items.length === 0) {
    throw new AzLabsValidationError("No cart items could be parsed from the pasted text.", {
      code: "empty_cart"
    });
  }
  const country = normalizeCountryCode(options.country ?? parsed.country ?? "ZA");
  if (!country) throw new AzLabsValidationError("Unknown cart country.", { code: "invalid_country" });
  const currency = COUNTRY_CURRENCIES[country];
  if (parsed.currency && parsed.currency !== currency) {
    throw new AzLabsValidationError("Cart currency does not match the requested market.", { code: "currency_mismatch" });
  }
  const area = options.area ?? parsed.area ?? DEFAULT_AREA;
  const retailers = options.retailers?.length ? [...new Set(options.retailers.map((r) => r.trim().toLowerCase()).filter(Boolean))] : null;
  const includeDeliveryFees = Boolean(options.includeDeliveryFees);
  const pastedCartTotal = parsed.reportedSubtotal ?? parsed.computedSubtotal;
  const warnings = [...parsed.warnings];
  const location = {
    country,
    ...country === "ZA" ? { area } : {},
    postcode: options.postcode,
    storeId: options.storeId,
    requireExact: options.requireExact,
    maxObservationAgeDays: options.maxObservationAgeDays,
    maxCacheAgeSeconds: options.maxCacheAgeSeconds
  };
  const request = { signal: options.signal, clientSource: options.clientSource };
  const queries = parsed.items.map((item) => item.searchQuery.slice(0, 80));
  const comparisons = /* @__PURE__ */ new Map();
  const basket = !retailers?.length && parsed.items.length <= MAX_BASKET_ITEMS ? await client.optimizeBasket({
    ...location,
    items: parsed.items.map((item, i) => ({ query: queries[i], quantity: item.qty })),
    ...includeDeliveryFees ? { includeDeliveryFees: true } : {}
  }, request) : void 0;
  if (!basket) {
    const unique = [...new Set(queries)];
    for (let i = 0; i < unique.length; i += 5) {
      await Promise.all(unique.slice(i, i + 5).map(async (query) => {
        comparisons.set(query, await client.compare(query, {
          ...location,
          ...request,
          store: retailers?.join(","),
          limit: 5,
          recovery: false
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
  const allNotices = /* @__PURE__ */ new Map();
  for (const response of responses) {
    for (const notice of response.notices ?? []) allNotices.set(`${notice.code}:${notice.message}`, notice);
  }
  const discoveredStores = new Map(basket?.singleStoreOptions.map((option) => [option.store, option.storeName]));
  const splitLineItems = [];
  const lines = parsed.items.map((item, index) => {
    const query = queries[index];
    const resolved = basket?.items[index];
    const cmp = comparisons.get(query);
    const candidates = [];
    if (resolved && resolved.quantity === item.qty && resolved.query === query) {
      candidates.push(...Object.values(resolved.offersByStore ?? {}));
      if (resolved.bestOffer) candidates.push(resolved.bestOffer);
    }
    if (cmp) {
      for (const match of cmp.matches) {
        for (const product of match.offers) {
          const offer = toBasketLineOffer(product, item.qty);
          if (offer && !match.size && !match.barcodes?.length) offer.priceStatus = "conditional";
          if (offer) candidates.push(offer);
        }
      }
      if (retailers?.length === 1) {
        const store = retailers[0];
        const exact = cmp.unmatched?.[store]?.find((product) => store === parsed.retailer && item.sku && item.sku === product.productId);
        const offer = exact && toBasketLineOffer(exact, item.qty);
        if (offer) candidates.push(offer);
      }
    }
    const offersByStore = /* @__PURE__ */ Object.create(null);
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
    const bestOffer = offers.filter((offer) => offer.priceStatus === "confirmed" || referenceEstimate(offer, item.qty)).sort((a, b) => Number(a.priceStatus === "conditional") - Number(b.priceStatus === "conditional") || a.lineTotalZar - b.lineTotalZar)[0] ?? null;
    if (!bestOffer) warnings.push(offers.length ? `Unconfirmed price or stock for "${item.rawName}". Excluded from totals.` : `No verified match for "${item.rawName}". Substitutes excluded.`);
    splitLineItems.push({ query: item.searchQuery, quantity: item.qty, chosenOffer: bestOffer });
    return {
      rawName: item.rawName,
      searchQuery: item.searchQuery,
      qty: item.qty,
      qtyInferred: item.qtyInferred,
      pastedUnitPrice: item.unitPrice,
      pastedLineTotal: item.lineTotal,
      pastedLineSavings: item.lineSavings,
      matchedName: bestOffer?.name ?? offers[0]?.name ?? null,
      bestOffer,
      offersByStore,
      potentialSavingVsPasted: parsed.reconciled && !item.qtyInferred && item.lineTotal !== null && bestOffer?.priceStatus === "confirmed" ? round22(item.lineTotal - bestOffer.lineTotalZar) : null
    };
  });
  const storeTotals = /* @__PURE__ */ new Map();
  for (const slug of retailers ?? []) {
    if (!discoveredStores.has(slug)) {
      discoveredStores.set(slug, STORE_NAMES[slug] ?? slug);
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
        acc.subtotal = round22(acc.subtotal + offer.lineTotalZar);
        acc.itemsFound += 1;
      } else {
        acc.missingItems.push(line.searchQuery);
      }
    }
  }
  const singleStoreOptions = [...storeTotals.entries()].map(([store, acc]) => {
    const deliveryFeeZar = acc.itemsFound && includeDeliveryFees && country === "ZA" ? DELIVERY_FEES_ZAR[store] ?? 0 : 0;
    return {
      store,
      storeName: acc.storeName,
      priceStatus: basketPriceStatus({
        itemsFound: acc.itemsFound,
        itemsRequested: parsed.items.length,
        priceStatus: acc.conditional || includeDeliveryFees && country === "ZA" && !Object.hasOwn(DELIVERY_FEES_ZAR, store) ? "conditional" : "confirmed"
      }),
      itemsFound: acc.itemsFound,
      itemsRequested: parsed.items.length,
      missingItems: acc.missingItems,
      subtotalZar: acc.subtotal,
      deliveryFeeZar,
      totalZar: round22(acc.subtotal + deliveryFeeZar)
    };
  }).sort((a, b) => b.itemsFound - a.itemsFound || Number(a.priceStatus === "conditional") - Number(b.priceStatus === "conditional") || a.totalZar - b.totalZar);
  const storesUsed = [
    ...new Set(
      splitLineItems.map((li) => li.chosenOffer?.store).filter((s) => Boolean(s))
    )
  ];
  const splitSubtotal = round22(
    splitLineItems.reduce((sum, li) => sum + (li.chosenOffer?.lineTotalZar ?? 0), 0)
  );
  const splitDelivery = includeDeliveryFees && country === "ZA" ? round22(storesUsed.reduce((sum, s) => sum + (DELIVERY_FEES_ZAR[s] ?? 0), 0)) : 0;
  const splitTotal = round22(splitSubtotal + splitDelivery);
  const bestCompleteSingle = singleStoreOptions.find((s) => s.priceStatus === "confirmed");
  const itemsFound = splitLineItems.filter((li) => li.chosenOffer !== null).length;
  const splitStatus = basketPriceStatus({
    itemsFound,
    itemsRequested: parsed.items.length,
    priceStatus: splitLineItems.some((line) => line.chosenOffer?.priceStatus !== "confirmed") || includeDeliveryFees && country === "ZA" && storesUsed.some((s) => !Object.hasOwn(DELIVERY_FEES_ZAR, s)) ? "conditional" : "confirmed"
  });
  const savingsVsBestSingle = parsed.reconciled && !parsed.items.some((item) => item.qtyInferred) && splitStatus === "confirmed" && bestCompleteSingle ? round22(Math.max(0, bestCompleteSingle.totalZar - splitTotal)) : null;
  const rateLimit = { ...responses[responses.length - 1].rateLimit };
  if (responses.length > 1) {
    rateLimit.creditsCharged = responses.every((res) => res.rateLimit.creditsCharged != null) ? responses.reduce((total, res) => total + res.rateLimit.creditsCharged, 0) : null;
    rateLimit.creditsRefunded = responses.some((res) => res.rateLimit.creditsRefunded);
    rateLimit.creditsReturned = responses.some((res) => res.rateLimit.creditsReturned != null) && responses.every((res) => !res.rateLimit.creditsRefunded || res.rateLimit.creditsReturned != null) ? responses.reduce((total, res) => total + (res.rateLimit.creditsReturned ?? 0), 0) : void 0;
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
      lineItems: splitLineItems
    },
    lines,
    pricedAt: Object.keys(pricedAt).length > 0 ? pricedAt : void 0,
    storeSelection: responses.find((result) => result.storeSelection)?.storeSelection,
    errors: allErrors,
    notices: [...allNotices.values()],
    warnings,
    rateLimit
  };
}

// src/client.ts
function parseHeaderInt(headers, name) {
  const raw = headers.get(name);
  if (raw === null || raw.trim() === "") return null;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) ? parsed : null;
}
function parseRateLimitHeaders(headers) {
  const limit = parseHeaderInt(headers, "x-azl-ratelimit-limit");
  const remaining = parseHeaderInt(headers, "x-azl-ratelimit-remaining") ?? parseHeaderInt(headers, "x-azl-quota-remaining");
  const monthlyRemaining = parseHeaderInt(headers, "x-azl-monthly-remaining");
  const monthlyLimit = parseHeaderInt(headers, "x-azl-monthly-limit");
  const monthlyReset = headers.get("x-azl-monthly-reset");
  const refundedRaw = headers.get("x-azl-credits-refunded");
  const creditsRefunded = refundedRaw !== null && (refundedRaw.trim() === "1" || refundedRaw.trim().toLowerCase() === "true");
  const creditsCharged = parseHeaderInt(headers, "x-azl-credits-charged");
  return {
    limit,
    remaining,
    monthlyRemaining,
    monthlyLimit,
    monthlyReset: monthlyReset && monthlyReset.trim() ? monthlyReset.trim() : null,
    creditsRefunded,
    creditsCharged,
    creditsReturned: parseHeaderInt(headers, "x-azl-credits-returned") ?? void 0,
    retryAfterSeconds: parseRetryAfterSeconds(headers) ?? void 0,
    creditStatus: headers.get("x-azl-credit-status") ?? void 0,
    refundPending: headers.has("x-azl-refund-pending") ? headers.get("x-azl-refund-pending") === "1" : void 0
  };
}
function parseRetryAfterSeconds(headers) {
  const raw = headers.get("retry-after");
  if (!raw) return null;
  const trimmed = raw.trim();
  if (/^\d+$/.test(trimmed)) {
    return Number.parseInt(trimmed, 10);
  }
  const timestamp = Date.parse(trimmed);
  if (!Number.isNaN(timestamp)) {
    return Math.max(0, Math.ceil((timestamp - Date.now()) / 1e3));
  }
  return null;
}
function computeBackoffMs(baseDelayMs, attempt) {
  if (baseDelayMs <= 0) return 0;
  const exponential = Math.min(baseDelayMs * 2 ** attempt, MAX_RETRY_DELAY_MS);
  const jitter = Math.random() * exponential * 0.25;
  return Math.round(exponential + jitter);
}
function sleep(ms, signal) {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason ?? new Error("Request aborted"));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal?.reason ?? new Error("Request aborted"));
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}
var UNSENT_ERROR_CODES = /* @__PURE__ */ new Set(["ECONNREFUSED", "ENOTFOUND", "EAI_AGAIN", "UND_ERR_CONNECT_TIMEOUT"]);
function wasNeverSent(error) {
  const cause = error?.cause;
  const failures = cause?.errors?.length ? cause.errors : [cause];
  return failures.every((failure) => UNSENT_ERROR_CODES.has(failure?.code ?? ""));
}
function normalizeCountryParam(country) {
  if (country === void 0) return void 0;
  const trimmed = country.trim();
  if (!trimmed) return void 0;
  const normalized = normalizeCountryCode(trimmed);
  return (normalized ?? trimmed).toLowerCase();
}
function checkedInt(key, value, min, max) {
  if (value !== void 0 && (!Number.isInteger(value) || value < min || value > max)) {
    throw new AzLabsValidationError(`${key} must be an integer from ${min} to ${max}.`, { code: `invalid_${key}` });
  }
  return value;
}
function priceFilters(options) {
  return {
    require_exact: options.requireExact,
    max_observation_age_days: checkedInt("max_observation_age_days", options.maxObservationAgeDays, 0, 365),
    max_cache_age_seconds: checkedInt("max_cache_age_seconds", options.maxCacheAgeSeconds, 0, 86400)
  };
}
function targetCountry(options) {
  const explicit = normalizeCountryParam(options.country);
  return explicit ?? (options.store?.includes(",") || options.store?.startsWith("za_") ? "za" : void 0);
}
function buildQuery(params) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== void 0 && value !== "") {
      search.set(key, String(value));
    }
  }
  const qs = search.toString();
  return qs ? `?${qs}` : "";
}
async function parseResponseBody(response) {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return { raw: text };
  }
}
var GroceryClient = class {
  apiKey;
  baseUrl;
  timeoutMs;
  maxRetries;
  retryDelayMs;
  explicitRetries;
  fetchImpl;
  /** Rate-limit metadata parsed from the most recent HTTP response. */
  lastRateLimit = null;
  constructor(config) {
    if (!config || typeof config.apiKey !== "string" || config.apiKey.trim().length === 0) {
      throw new AzLabsValidationError(
        "A non-empty apiKey is required. Create a free key at https://azlabs.ai/account.",
        { code: "missing_api_key" }
      );
    }
    const fetchFn = config.fetch ?? globalThis.fetch;
    if (typeof fetchFn !== "function") {
      throw new AzLabsValidationError(
        "No global fetch implementation found. Provide a custom `fetch` option or use Node.js 18+.",
        { code: "missing_fetch" }
      );
    }
    this.apiKey = config.apiKey.trim();
    this.baseUrl = (config.baseUrl ?? DEFAULT_BASE_URL).replace(/\/+$/, "");
    this.timeoutMs = typeof config.timeoutMs === "number" && config.timeoutMs > 0 ? config.timeoutMs : DEFAULT_TIMEOUT_MS;
    this.explicitRetries = typeof config.maxRetries === "number" && config.maxRetries >= 0;
    this.maxRetries = this.explicitRetries ? Math.floor(config.maxRetries) : DEFAULT_MAX_RETRIES;
    this.retryDelayMs = typeof config.retryDelayMs === "number" && config.retryDelayMs >= 0 ? config.retryDelayMs : DEFAULT_RETRY_DELAY_MS;
    this.fetchImpl = fetchFn;
  }
  /**
   * Compare available prices for a product across covered retailers in any of 32 countries (`GET /compare`).
   */
  async compare(query, options = {}) {
    const trimmed = query.trim();
    if (!trimmed) {
      throw new AzLabsValidationError('Parameter "query" must be a non-empty string.', {
        code: "missing_query"
      });
    }
    const qs = buildQuery({
      q: trimmed,
      area: options.area,
      country: targetCountry(options),
      store: options.store,
      limit: checkedInt("limit", options.limit, 1, MAX_COMPARE_LIMIT),
      recovery: options.recovery,
      ...priceFilters(options),
      include: options.include,
      postcode: options.postcode,
      store_id: options.storeId
    });
    return this.request("GET", `/compare${qs}`, void 0, options);
  }
  /**
   * Search products at one retailer or all covered retailers across 32 countries (`GET /search`).
   */
  async search(query, options = {}) {
    const trimmed = query.trim();
    if (!trimmed) {
      throw new AzLabsValidationError('Parameter "query" must be a non-empty string.', {
        code: "missing_query"
      });
    }
    const qs = buildQuery({
      q: trimmed,
      store: options.store,
      area: options.area,
      country: targetCountry(options),
      limit: checkedInt("limit", options.limit, 1, MAX_SEARCH_LIMIT),
      recovery: options.recovery,
      ...priceFilters(options),
      include: options.include,
      postcode: options.postcode,
      store_id: options.storeId
    });
    return this.request("GET", `/search${qs}`, void 0, options);
  }
  /**
   * Look up a single product by its retailer-specific `productId` (`GET /products`).
   */
  async getProduct(store, id, options = {}) {
    const trimmedStore = String(store).trim().toLowerCase();
    const trimmedId = id.trim();
    if (!trimmedStore) {
      throw new AzLabsValidationError('Parameter "store" is required.', {
        code: "invalid_store"
      });
    }
    if (!trimmedId) {
      throw new AzLabsValidationError('Parameter "id" is required.', {
        code: "missing_parameter"
      });
    }
    const qs = buildQuery({
      store: trimmedStore,
      id: trimmedId,
      ...priceFilters(options),
      area: options.area,
      postcode: options.postcode,
      store_id: options.storeId,
      include: options.include
    });
    return this.request("GET", `/products${qs}`, void 0, options);
  }
  /**
   * Look up an EAN-8, UPC-A, EAN-13, or GTIN-14 barcode across retailers (`GET /barcode/{ean}`).
   */
  async lookupBarcode(ean, options = {}) {
    const trimmed = ean.trim();
    if (!trimmed) {
      throw new AzLabsValidationError('Parameter "ean" must be a non-empty barcode string.', {
        code: "invalid_barcode"
      });
    }
    const qs = buildQuery({ area: options.area, store: options.store, ...priceFilters(options) });
    return this.request(
      "GET",
      `/barcode/${encodeURIComponent(trimmed)}${qs}`,
      void 0,
      options
    );
  }
  /**
   * List supported retailers (South Africa by default, or any of 32 countries / 340 stores via `country`), pricing/stock capabilities, and plan coverage (`GET /stores`).
   * Does not consume quota.
   */
  async listStores(options = {}) {
    const qs = buildQuery({ country: normalizeCountryParam(options.country) });
    return this.request("GET", `/stores${qs}`, void 0, options);
  }
  /**
   * Optimize a multi-item grocery basket or recipe across retailers (`POST /optimize-basket`).
   */
  async optimizeBasket(request, options = {}) {
    if (!request || !Array.isArray(request.items) || request.items.length === 0) {
      throw new AzLabsValidationError(
        'Field "items" must be a non-empty array of 1 to 15 queries.',
        { code: "missing_items" }
      );
    }
    if (request.items.length > MAX_BASKET_ITEMS) {
      throw new AzLabsValidationError(
        `A basket request may include at most ${MAX_BASKET_ITEMS} items.`,
        { code: "too_many_items" }
      );
    }
    const { storeId, requireExact, maxObservationAgeDays, maxCacheAgeSeconds, ...basket } = request;
    const payload = {
      ...basket,
      ...priceFilters({ requireExact, maxObservationAgeDays, maxCacheAgeSeconds }),
      country: normalizeCountryParam(request.country),
      ...storeId !== void 0 ? { store_id: storeId } : {}
    };
    return this.request(
      "POST",
      "/optimize-basket",
      payload,
      options
    );
  }
  /**
   * Normalize and match a caller-supplied multi-store product payload (`POST /compare-payload`).
   */
  async comparePayload(request, options = {}) {
    if (!request || !request.byStore || typeof request.byStore !== "object" || Object.keys(request.byStore).length === 0) {
      throw new AzLabsValidationError(
        'Field "byStore" must be an object containing at least one store product array.',
        { code: "missing_by_store" }
      );
    }
    return this.request(
      "POST",
      "/compare-payload",
      request,
      options
    );
  }
  /** Dated records from authenticated searches and public basket editions. */
  async getPriceHistory(options) {
    const q = options.q?.trim();
    const productId = options.productId?.trim();
    if (Boolean(q) === Boolean(productId) || q && (q.length < 2 || q.length > 100) || productId && productId.length > 256) {
      throw new AzLabsValidationError("Specify either q (2\u2013100 characters) or an exact productId (up to 256 characters).", {
        code: "invalid_history_filter"
      });
    }
    const qs = buildQuery({
      q,
      productId,
      country: normalizeCountryCode(options.country) ?? options.country,
      store: options.store,
      area: options.area,
      priceLocation: options.priceLocation,
      size: options.size,
      from: options.from,
      to: options.to,
      limit: options.limit
    });
    return this.request("GET", `/price-history${qs}`, void 0, options);
  }
  async listWatchlists(options = {}) {
    return this.request("GET", "/watchlists", void 0, options);
  }
  async createWatchlist(input, options = {}) {
    return this.request("POST", "/watchlists", input, options);
  }
  /** Omitted fields are preserved. Replacing items removes alerts for dropped products. */
  async updateWatchlist(input, options = {}) {
    return this.request("PATCH", "/watchlists", input, options);
  }
  /** Delete the selected list, its products and associated alerts. */
  async deleteWatchlist(input, options = {}) {
    return this.request("DELETE", "/watchlists", input, options);
  }
  async request(method, path, body, { signal: callerSignal, clientSource }) {
    const url = `${this.baseUrl}${path}`;
    const headers = {
      Authorization: `Bearer ${this.apiKey}`,
      Accept: "application/json"
    };
    const location = globalThis.location;
    if (!location || new URL(url, location.href).origin === location.origin) {
      headers["X-AZLabs-Client"] = clientSource === "cli" || clientSource === "mcp" ? clientSource : "sdk";
    }
    let serializedBody;
    if (body !== void 0) {
      headers["Content-Type"] = "application/json";
      serializedBody = JSON.stringify(body);
    }
    let lastError;
    const retries = path === "/watchlists" && method !== "GET" ? 0 : this.maxRetries;
    const mayReplayCharge = this.explicitRetries || path === "/watchlists" || path === "/stores" || path.startsWith("/stores?");
    for (let attempt = 0; attempt <= retries; attempt += 1) {
      if (callerSignal?.aborted) {
        throw new AzLabsError("Request was aborted by caller.", {
          status: 0,
          code: "aborted",
          cause: callerSignal.reason
        });
      }
      const controller = new AbortController();
      let timedOut = false;
      const onCallerAbort = () => controller.abort(callerSignal?.reason);
      callerSignal?.addEventListener("abort", onCallerAbort, { once: true });
      const timeoutId = setTimeout(() => {
        timedOut = true;
        controller.abort(new Error(`Request timed out after ${this.timeoutMs}ms`));
      }, this.timeoutMs);
      try {
        const response = await this.fetchImpl(url, {
          method,
          headers,
          body: serializedBody,
          signal: controller.signal
        });
        const rateLimit = parseRateLimitHeaders(response.headers);
        this.lastRateLimit = rateLimit;
        const payload = await Promise.race([
          parseResponseBody(response),
          new Promise((_, reject) => {
            const signal = controller.signal;
            if (signal.aborted) reject(signal.reason);
            else signal.addEventListener("abort", () => reject(signal.reason), { once: true });
          })
        ]);
        clearTimeout(timeoutId);
        callerSignal?.removeEventListener("abort", onCallerAbort);
        if (response.ok) {
          if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
            throw new AzLabsError("Unexpected non-object JSON response from AZ Labs API.", {
              status: response.status,
              code: "invalid_response",
              rateLimit
            });
          }
          return Object.assign({}, payload, { rateLimit });
        }
        const errorObj = this.buildHttpError(response, payload, rateLimit);
        if (response.status >= 500 && attempt < retries && (mayReplayCharge || rateLimit.creditsCharged === 0)) {
          lastError = errorObj;
          await sleep(computeBackoffMs(this.retryDelayMs, attempt), callerSignal);
          continue;
        }
        throw errorObj;
      } catch (err) {
        clearTimeout(timeoutId);
        callerSignal?.removeEventListener("abort", onCallerAbort);
        if (err instanceof AzLabsError) {
          throw err;
        }
        if (callerSignal?.aborted) {
          throw new AzLabsError("Request was aborted by caller.", {
            status: 0,
            code: "aborted",
            cause: err
          });
        }
        const wrapped = new AzLabsError(
          timedOut ? `AZ Labs Grocery API request timed out after ${this.timeoutMs}ms.` : err instanceof Error ? `Network error calling AZ Labs Grocery API: ${err.message}` : "Network error calling AZ Labs Grocery API.",
          {
            status: 0,
            code: timedOut ? "timeout" : "network_error",
            cause: err
          }
        );
        lastError = wrapped;
        if (attempt < retries && (mayReplayCharge || !timedOut && wasNeverSent(err))) {
          await sleep(computeBackoffMs(this.retryDelayMs, attempt), callerSignal);
          continue;
        }
        throw wrapped;
      }
    }
    throw lastError instanceof Error ? lastError : new AzLabsError("Request failed after retries.", {
      status: 0,
      code: "request_failed"
    });
  }
  buildHttpError(response, payload, rateLimit) {
    const body = payload && typeof payload === "object" ? payload : {};
    const code = body.error?.code ?? `http_${response.status}`;
    const message = body.error?.message ?? `AZ Labs Grocery API returned HTTP ${response.status}${response.statusText ? ` ${response.statusText}` : ""}.`;
    const details = body;
    if (response.status === 400) {
      return new AzLabsValidationError(message, {
        status: 400,
        code,
        rateLimit,
        details
      });
    }
    if (response.status === 401 || response.status === 403) {
      return new AzLabsAuthError(message, {
        status: response.status,
        code,
        rateLimit,
        details,
        requiredPlan: body.error?.requiredPlan
      });
    }
    if (response.status === 404) {
      return new AzLabsNotFoundError(message, {
        status: 404,
        code,
        rateLimit,
        details
      });
    }
    if (response.status === 429) {
      return new AzLabsRateLimitError(message, {
        status: 429,
        code,
        rateLimit,
        details,
        retryAfterSeconds: rateLimit.retryAfterSeconds ?? null,
        resetsAt: body.error?.resets_at ?? body.resets_at,
        upgradeUrl: body.error?.upgrade_url ?? body.upgrade_url,
        planUrl: body.error?.plan_url ?? body.plan_url
      });
    }
    return new AzLabsError(message, {
      status: response.status,
      code,
      rateLimit,
      details
    });
  }
};
function createGroceryClient(config) {
  return new GroceryClient(config);
}

// src/starterData.ts
var STARTER_DATA = {
  "ZA": {
    "currency": "ZAR",
    "chips": [
      "Koo Baked Beans in Tomato Sauce 400g",
      "Albany Everyday White Bread 700g",
      "Tastic Long Grain Parboiled Rice 2kg",
      "Kellogg's Corn Flakes 500g",
      "Coca-Cola Original Taste 2L",
      "Sunlight Dishwashing Liquid 750ml"
    ],
    "comparisons": [
      "Koo Baked Beans in Tomato Sauce 400g",
      "Albany Everyday White Bread 700g",
      "Tastic Long Grain Parboiled Rice 2kg"
    ],
    "basket": [
      "Koo Baked Beans in Tomato Sauce 400g",
      "Albany Everyday White Bread 700g",
      "Tastic Long Grain Parboiled Rice 2kg"
    ]
  },
  "US": {
    "currency": "USD",
    "chips": [
      "General Mills Cheerios 8.9 oz",
      "Kerrygold Salted Irish Butter 8 oz",
      "King Arthur Unbleached All-Purpose Flour 5 lb",
      "Heinz Simply Tomato Ketchup 31 oz",
      "Rummo Spaghetti Pasta 16 oz",
      "Stumptown Coffee Founders Blend Whole Bean 12 oz"
    ],
    "comparisons": [
      "General Mills Cheerios 8.9 oz",
      "Kerrygold Salted Irish Butter 8 oz",
      "King Arthur Unbleached All-Purpose Flour 5 lb"
    ],
    "basket": [
      "General Mills Cheerios 8.9 oz",
      "Kerrygold Salted Irish Butter 8 oz",
      "King Arthur Unbleached All-Purpose Flour 5 lb"
    ]
  },
  "CA": {
    "currency": "CAD",
    "chips": [
      "Kraft Smooth Peanut Butter 1 kg",
      "100% Whole Wheat Bread 675 g",
      "Salted Butter 454 g",
      "Heinz Beans in Tomato Sauce 398 ml",
      "Ruffles Regular Potato Chips 200 g",
      "Robin Hood All Purpose Flour 2.5 kg"
    ],
    "comparisons": [
      "Kraft Smooth Peanut Butter 1 kg",
      "100% Whole Wheat Bread 675 g",
      "Salted Butter 454 g"
    ],
    "basket": [
      "Kraft Smooth Peanut Butter 1 kg",
      "100% Whole Wheat Bread 675 g",
      "Salted Butter 454 g"
    ]
  },
  "FR": {
    "currency": "EUR",
    "chips": [
      "Pr\xE9sident Beurre doux gastronomique 125 g",
      "Bonne Maman Confiture de fraise Intense 335 g",
      "Panzani Nouilles fines 500 g",
      "Nutella 1 kg",
      "Amora Moutarde Forte 185 g",
      "Brets Chips saveur Poulet Brais\xE9 125 g"
    ],
    "comparisons": [
      "Pr\xE9sident Beurre doux gastronomique 125 g",
      "Bonne Maman Confiture de fraise Intense 335 g",
      "Panzani Nouilles fines 500 g"
    ],
    "basket": [
      "Pr\xE9sident Beurre doux gastronomique 125 g",
      "Bonne Maman Confiture de fraise Intense 335 g",
      "Panzani Nouilles fines 500 g"
    ]
  },
  "GB": {
    "currency": "GBP",
    "chips": [
      "Whole Milk 2 litre",
      "Free Range Eggs 12",
      "Chopped Tomatoes 400g",
      "Basmati Rice 1kg",
      "Plain White Flour 1.5kg",
      "Unsalted Butter 250g"
    ],
    "comparisons": [
      "Whole Milk 2 litre",
      "Free Range Eggs 12",
      "Chopped Tomatoes 400g"
    ],
    "basket": [
      "Whole Milk 2 litre",
      "Free Range Eggs 12",
      "Chopped Tomatoes 400g"
    ]
  },
  "AU": {
    "currency": "AUD",
    "chips": [
      "Full Cream Milk 2L",
      "Full Cream Milk 1L",
      "Vegemite 380g",
      "Sanitarium Weet-Bix 575g",
      "Arnott's Tim Tam Original 200g",
      "Helga's Traditional White Bread 750g"
    ],
    "comparisons": [
      "Full Cream Milk 2L",
      "Full Cream Milk 1L"
    ],
    "basket": [
      "Full Cream Milk 2L",
      "Vegemite 380g",
      "Sanitarium Weet-Bix 575g"
    ]
  },
  "DE": {
    "currency": "EUR",
    "chips": [
      "Vollmilch 3,5 % 1 l",
      "Butter 250 g",
      "Barilla Spaghetti Nr. 5 500 g",
      "Haferdrink 1 l",
      "Eier 10 St\xFCck",
      "Nutella 450 g"
    ],
    "comparisons": [
      "Vollmilch 3,5 % 1 l",
      "Butter 250 g",
      "Barilla Spaghetti Nr. 5 500 g"
    ],
    "basket": [
      "Vollmilch 3,5 % 1 l",
      "Butter 250 g",
      "Barilla Spaghetti Nr. 5 500 g"
    ]
  },
  "NL": {
    "currency": "EUR",
    "chips": [
      "Calv\xE9 Pindakaas 350 g",
      "Halfvolle melk 1 l",
      "Roomboter ongezouten 250 g",
      "Scharreleieren 10 stuks",
      "Spaghetti 500 g",
      "Coca-Cola 1,5 l"
    ],
    "comparisons": [
      "Calv\xE9 Pindakaas 350 g",
      "Halfvolle melk 1 l",
      "Roomboter ongezouten 250 g"
    ],
    "basket": [
      "Calv\xE9 Pindakaas 350 g",
      "Halfvolle melk 1 l",
      "Roomboter ongezouten 250 g"
    ]
  },
  "ES": {
    "currency": "EUR",
    "chips": [
      "Aceite de oliva virgen extra 1 l",
      "Arroz largo 1 kg",
      "Caf\xE9 molido natural 500 g",
      "Leche entera 1 l",
      "Macarrones 1 kg",
      "Huevos 12 unidades"
    ],
    "comparisons": [
      "Aceite de oliva virgen extra 1 l",
      "Arroz largo 1 kg",
      "Caf\xE9 molido natural 500 g"
    ],
    "basket": [
      "Aceite de oliva virgen extra 1 l",
      "Arroz largo 1 kg",
      "Caf\xE9 molido natural 500 g"
    ]
  },
  "IE": {
    "currency": "EUR",
    "chips": [
      "Irish Creamery Butter 227g",
      "Free Range Eggs 12",
      "Porridge Oats 1kg",
      "Spaghetti 500g",
      "Basmati Rice 1kg",
      "Granulated Sugar 1kg"
    ],
    "comparisons": [
      "Irish Creamery Butter 227g",
      "Free Range Eggs 12",
      "Porridge Oats 1kg"
    ],
    "basket": [
      "Irish Creamery Butter 227g",
      "Free Range Eggs 12",
      "Porridge Oats 1kg"
    ]
  },
  "NZ": {
    "currency": "NZD",
    "chips": [
      "Oat Milk 1 L",
      "Chickpeas 400 g",
      "Coconut Milk 400 ml",
      "Almond Milk 1 L",
      "Anchor Butter 500 g",
      "Free Range Eggs 12"
    ],
    "comparisons": [
      "Oat Milk 1 L",
      "Chickpeas 400 g",
      "Coconut Milk 400 ml"
    ],
    "basket": [
      "Oat Milk 1 L",
      "Chickpeas 400 g",
      "Coconut Milk 400 ml"
    ]
  },
  "CH": {
    "currency": "CHF",
    "chips": [
      "Die Butter 250 g",
      "Vollmilch 1 l",
      "Kaffee 500 g",
      "Spaghetti 500 g",
      "Eier 6 St\xFCck",
      "Langkornreis 1 kg"
    ],
    "comparisons": [
      "Die Butter 250 g",
      "Vollmilch 1 l",
      "Kaffee 500 g"
    ],
    "basket": [
      "Die Butter 250 g",
      "Vollmilch 1 l",
      "Kaffee 500 g"
    ]
  },
  "SG": {
    "currency": "SGD",
    "chips": [
      "Supreme Gold Basmati Rice 5 kg",
      "Ayam Brand Coconut Milk 200 ml",
      "Full Cream UHT Milk 1 L",
      "President Salted Butter 200 g",
      "Oat Milk Unsweetened 1 L",
      "Extra Virgin Olive Oil 500 ml"
    ],
    "comparisons": [
      "Supreme Gold Basmati Rice 5 kg",
      "Ayam Brand Coconut Milk 200 ml",
      "Full Cream UHT Milk 1 L"
    ],
    "basket": [
      "Supreme Gold Basmati Rice 5 kg",
      "Ayam Brand Coconut Milk 200 ml",
      "Full Cream UHT Milk 1 L"
    ]
  },
  "SE": {
    "currency": "SEK",
    "chips": [
      "Arla Ko Mellanmj\xF6lk 1 l",
      "Sm\xF6r Normalsaltat 500 g",
      "Str\xF6socker 2 kg",
      "Vetemj\xF6l 2 kg",
      "Gevalia Bryggkaffe 450 g",
      "Garant Vetemj\xF6l 2 kg"
    ],
    "comparisons": [
      "Arla Ko Mellanmj\xF6lk 1 l",
      "Sm\xF6r Normalsaltat 500 g",
      "Str\xF6socker 2 kg"
    ],
    "basket": [
      "Arla Ko Mellanmj\xF6lk 1 l",
      "Sm\xF6r Normalsaltat 500 g",
      "Str\xF6socker 2 kg"
    ]
  },
  "IT": {
    "currency": "EUR",
    "chips": [
      "Passata di pomodoro 700 g",
      "Spaghetti 500 g",
      "Olio extra vergine di oliva 1 l",
      "Latte UHT intero 1 l",
      "Burro 250 g",
      "Caff\xE8 macinato 500 g"
    ],
    "comparisons": [
      "Passata di pomodoro 700 g",
      "Spaghetti 500 g",
      "Olio extra vergine di oliva 1 l"
    ],
    "basket": [
      "Passata di pomodoro 700 g",
      "Spaghetti 500 g",
      "Olio extra vergine di oliva 1 l"
    ]
  },
  "AE": {
    "currency": "AED",
    "chips": [
      "Tilda Pure Basmati Rice 1 kg",
      "Al Jazira Organic Eggs 10",
      "Lurpak Spreadable Butter 250 g",
      "Al Rawabi Full Cream Milk 2 L",
      "Thai Choice Coconut Milk 400 ml",
      "Capilano Organic Raw Honey 340 g"
    ],
    "comparisons": [
      "Tilda Pure Basmati Rice 1 kg",
      "Al Jazira Organic Eggs 10",
      "Lurpak Spreadable Butter 250 g"
    ],
    "basket": [
      "Tilda Pure Basmati Rice 1 kg",
      "Al Jazira Organic Eggs 10",
      "Lurpak Spreadable Butter 250 g"
    ]
  },
  "BE": {
    "currency": "EUR",
    "chips": [
      "Volle melk 1 l",
      "Bio-eieren 6 stuks",
      "Nutella Hazelnootpasta 200 g",
      "Sinaasappelsap 1 l",
      "Tomatenketchup 500 ml",
      "Rijst 1 kg"
    ],
    "comparisons": [
      "Volle melk 1 l",
      "Bio-eieren 6 stuks",
      "Nutella Hazelnootpasta 200 g"
    ],
    "basket": [
      "Volle melk 1 l",
      "Bio-eieren 6 stuks",
      "Nutella Hazelnootpasta 200 g"
    ]
  },
  "AT": {
    "currency": "EUR",
    "chips": [
      "Wiener Zucker Feinkristallzucker 1 kg",
      "Vollmilch 3,5 % 1 l",
      "Butter 250 g",
      "Weizenmehl 1 kg",
      "Barilla Spaghetti Nr. 5 500 g",
      "Joghurt Natur 3,6 % 500 g"
    ],
    "comparisons": [
      "Wiener Zucker Feinkristallzucker 1 kg",
      "Vollmilch 3,5 % 1 l",
      "Butter 250 g"
    ],
    "basket": [
      "Wiener Zucker Feinkristallzucker 1 kg",
      "Vollmilch 3,5 % 1 l",
      "Butter 250 g"
    ]
  },
  "NO": {
    "currency": "NOK",
    "chips": [
      "Tine Helmelk 1 l",
      "Egg 10 stk",
      "Tine Sm\xF8r Setertype 500 g",
      "Sopps Spaghetti 500 g",
      "Filtermalt Kaffe 250 g",
      "Sukker 1 kg"
    ],
    "comparisons": [
      "Tine Helmelk 1 l",
      "Egg 10 stk",
      "Tine Sm\xF8r Setertype 500 g"
    ],
    "basket": [
      "Tine Helmelk 1 l",
      "Egg 10 stk",
      "Tine Sm\xF8r Setertype 500 g"
    ]
  },
  "DK": {
    "currency": "DKK",
    "chips": [
      "Arla Minim\xE6lk 0,4 % 1 l",
      "Lurpak Saltet Sm\xF8rbar 200 g",
      "Skrabe\xE6g 15 stk",
      "Finvalsede Havregryn 1 kg",
      "Spaghetti 500 g",
      "Formalet Kaffe 400 g"
    ],
    "comparisons": [
      "Arla Minim\xE6lk 0,4 % 1 l",
      "Lurpak Saltet Sm\xF8rbar 200 g",
      "Skrabe\xE6g 15 stk"
    ],
    "basket": [
      "Arla Minim\xE6lk 0,4 % 1 l",
      "Lurpak Saltet Sm\xF8rbar 200 g",
      "Skrabe\xE6g 15 stk"
    ]
  },
  "FI": {
    "currency": "EUR",
    "chips": [
      "Paulig Juhla Mokka kahvi 500 g",
      "Rasvaton maito 1 l",
      "Valio Luomu voi 200 g",
      "Spagetti 1 kg",
      "Dansukker Siro erikoishieno sokeri 1 kg",
      "Puolikarkea vehn\xE4jauho 2 kg"
    ],
    "comparisons": [
      "Paulig Juhla Mokka kahvi 500 g",
      "Rasvaton maito 1 l",
      "Valio Luomu voi 200 g"
    ],
    "basket": [
      "Paulig Juhla Mokka kahvi 500 g",
      "Rasvaton maito 1 l",
      "Valio Luomu voi 200 g"
    ]
  },
  "IL": {
    "currency": "ILS",
    "chips": [
      "\u05E7\u05D5\u05D8\u05D2\u05F3 5% 250 \u05D2\u05E8\u05DD",
      "\u05D7\u05DC\u05D1 1% 1 \u05DC\u05D9\u05D8\u05E8",
      "\u05D1\u05D9\u05E6\u05D9\u05DD 12 \u05D9\u05D7\u05D9\u05D3\u05D5\u05EA",
      "\u05E7\u05E4\u05D4 \u05D8\u05D5\u05E8\u05E7\u05D9 \u05E2\u05DC\u05D9\u05EA 200 \u05D2\u05E8\u05DD",
      "\u05E9\u05DE\u05DF \u05D6\u05D9\u05EA 750 \u05DE\u05F4\u05DC",
      "\u05D0\u05D5\u05E8\u05D6 \u05D1\u05E1\u05DE\u05D8\u05D9 \u05E1\u05D5\u05D2\u05EA 1 \u05E7\u05F4\u05D2"
    ],
    "comparisons": [
      "\u05E7\u05D5\u05D8\u05D2\u05F3 5% 250 \u05D2\u05E8\u05DD",
      "\u05D7\u05DC\u05D1 1% 1 \u05DC\u05D9\u05D8\u05E8",
      "\u05D1\u05D9\u05E6\u05D9\u05DD 12 \u05D9\u05D7\u05D9\u05D3\u05D5\u05EA"
    ],
    "basket": [
      "\u05E7\u05D5\u05D8\u05D2\u05F3 5% 250 \u05D2\u05E8\u05DD",
      "\u05D7\u05DC\u05D1 1% 1 \u05DC\u05D9\u05D8\u05E8",
      "\u05D1\u05D9\u05E6\u05D9\u05DD 12 \u05D9\u05D7\u05D9\u05D3\u05D5\u05EA"
    ]
  },
  "CZ": {
    "currency": "CZK",
    "chips": [
      "M\xE1slo 250 g",
      "Ml\xE9ko 1 l",
      "R\xFD\u017Ee 1 kg",
      "Mlet\xE1 k\xE1va",
      "\u0160pagety 500 g",
      "Olivov\xFD olej"
    ],
    "comparisons": [
      "M\xE1slo 250 g",
      "Ml\xE9ko 1 l",
      "R\xFD\u017Ee 1 kg"
    ],
    "basket": [
      "M\xE1slo 250 g",
      "Ml\xE9ko 1 l",
      "R\xFD\u017Ee 1 kg"
    ]
  },
  "PL": {
    "currency": "PLN",
    "chips": [
      "Kawa mielona",
      "Mleko UHT 1 l",
      "Mas\u0142o",
      "Ry\u017C",
      "Makaron spaghetti",
      "Oliwa z oliwek"
    ],
    "comparisons": [
      "Kawa mielona",
      "Mleko UHT 1 l",
      "Mas\u0142o"
    ],
    "basket": [
      "Kawa mielona",
      "Mleko UHT 1 l",
      "Mas\u0142o"
    ]
  },
  "HU": {
    "currency": "HUF",
    "chips": [
      "Vaj",
      "UHT tej 1 l",
      "Toj\xE1s",
      "Rizs 1 kg",
      "\u0150r\xF6lt k\xE1v\xE9",
      "Spagetti"
    ],
    "comparisons": [
      "Vaj",
      "UHT tej 1 l",
      "Toj\xE1s"
    ],
    "basket": [
      "Vaj",
      "UHT tej 1 l",
      "Toj\xE1s"
    ]
  },
  "RU": {
    "currency": "RUB",
    "chips": [
      "\u042F\u0439\u0446\u0430",
      "\u041C\u043E\u043B\u043E\u043A\u043E 1 \u043B",
      "\u0425\u043B\u0435\u0431",
      "\u041C\u0430\u0441\u043B\u043E \u0441\u043B\u0438\u0432\u043E\u0447\u043D\u043E\u0435",
      "\u0420\u0438\u0441",
      "\u041A\u043E\u0444\u0435 \u043C\u043E\u043B\u043E\u0442\u044B\u0439"
    ],
    "comparisons": [
      "\u042F\u0439\u0446\u0430",
      "\u041C\u043E\u043B\u043E\u043A\u043E 1 \u043B",
      "\u0425\u043B\u0435\u0431"
    ],
    "basket": [
      "\u042F\u0439\u0446\u0430",
      "\u041C\u043E\u043B\u043E\u043A\u043E 1 \u043B",
      "\u0425\u043B\u0435\u0431"
    ]
  },
  "JP": {
    "currency": "JPY",
    "chips": [
      "\u725B\u4E73",
      "\u5375",
      "\u30D0\u30BF\u30FC",
      "\u7C73",
      "\u30B3\u30FC\u30D2\u30FC",
      "\u30B9\u30D1\u30B2\u30C3\u30C6\u30A3"
    ],
    "comparisons": [
      "\u725B\u4E73",
      "\u5375",
      "\u30D0\u30BF\u30FC"
    ],
    "basket": [
      "\u725B\u4E73",
      "\u5375",
      "\u30D0\u30BF\u30FC"
    ]
  },
  "TW": {
    "currency": "TWD",
    "chips": [
      "\u6A44\u6B16\u6CB9",
      "\u9BAE\u5976",
      "\u96DE\u86CB",
      "\u5410\u53F8",
      "\u91AC\u6CB9",
      "\u5496\u5561"
    ],
    "comparisons": [
      "\u6A44\u6B16\u6CB9",
      "\u9BAE\u5976",
      "\u96DE\u86CB"
    ],
    "basket": [
      "\u6A44\u6B16\u6CB9",
      "\u9BAE\u5976",
      "\u96DE\u86CB"
    ]
  },
  "HK": {
    "currency": "HKD",
    "chips": [
      "Rice",
      "Milk 1L",
      "Eggs",
      "Bread",
      "Coffee",
      "Pasta"
    ],
    "comparisons": [
      "Rice",
      "Milk 1L",
      "Eggs"
    ],
    "basket": [
      "Rice",
      "Milk 1L",
      "Eggs"
    ]
  },
  "TH": {
    "currency": "THB",
    "chips": [
      "\u0E02\u0E49\u0E32\u0E27\u0E2B\u0E2D\u0E21\u0E21\u0E30\u0E25\u0E34",
      "\u0E19\u0E21",
      "\u0E44\u0E02\u0E48\u0E44\u0E01\u0E48",
      "\u0E02\u0E19\u0E21\u0E1B\u0E31\u0E07",
      "\u0E01\u0E32\u0E41\u0E1F",
      "\u0E19\u0E49\u0E33\u0E21\u0E31\u0E19\u0E1B\u0E32\u0E25\u0E4C\u0E21"
    ],
    "comparisons": [
      "\u0E02\u0E49\u0E32\u0E27\u0E2B\u0E2D\u0E21\u0E21\u0E30\u0E25\u0E34",
      "\u0E19\u0E21",
      "\u0E44\u0E02\u0E48\u0E44\u0E01\u0E48"
    ],
    "basket": [
      "\u0E02\u0E49\u0E32\u0E27\u0E2B\u0E2D\u0E21\u0E21\u0E30\u0E25\u0E34",
      "\u0E19\u0E21",
      "\u0E44\u0E02\u0E48\u0E44\u0E01\u0E48"
    ]
  },
  "PH": {
    "currency": "PHP",
    "chips": [
      "Rice 5kg",
      "Fresh Milk 1L",
      "Eggs",
      "Bread",
      "Coffee",
      "Corned Beef"
    ],
    "comparisons": [
      "Rice 5kg",
      "Fresh Milk 1L",
      "Eggs"
    ],
    "basket": [
      "Rice 5kg",
      "Fresh Milk 1L",
      "Eggs"
    ]
  },
  "MX": {
    "currency": "MXN",
    "chips": [
      "Huevo",
      "Leche",
      "Arroz",
      "Aceite",
      "Caf\xE9 soluble",
      "Frijol"
    ],
    "comparisons": [
      "Huevo",
      "Leche",
      "Arroz"
    ],
    "basket": [
      "Huevo",
      "Leche",
      "Arroz"
    ]
  }
};

// src/starters.ts
function getMarketStarters(country = "ZA") {
  const code = normalizeCountryCode(country);
  if (!code) throw new RangeError(`Unsupported country: ${country}`);
  const data = STARTER_DATA[code];
  return { ...data, chips: [...data.chips], comparisons: [...data.comparisons], basket: [...data.basket] };
}

// src/priceEvidence.ts
var sourceLabels = {
  catalogue: "Retailer catalogue",
  observation: "Historical observation",
  promotion: "Advertised promotion",
  mixed: "Multiple price sources",
  sample: "Saved example",
  unknown: "Source unknown"
};
function priceSourceLabel(kind) {
  return kind && Object.hasOwn(sourceLabels, kind) ? sourceLabels[kind] : sourceLabels.unknown;
}
function formatPriceEvidence(price) {
  const parts = [priceSourceLabel(price.sourceKind)];
  const day = price.observedAt === void 0 ? price.priceObservedAt : price.observedAt;
  if (day) parts.push(`observed ${day}`);
  else if (price.sourceKind === "observation") parts.push("observation date unknown");
  if (price.cacheStatus === "stale" || price.cacheStatus === "cached") {
    const age = price.cacheAgeSeconds;
    const label = price.cacheStatus === "stale" ? "STALE cache" : "Cached";
    parts.push(typeof age === "number" ? `${label} (${age}s old)` : label);
  }
  if (price.fetchedAt) parts.push(`retrieved ${price.fetchedAt}`);
  if (price.priceLocation) parts.push(price.priceLocation);
  if (price.locationStatus) parts.push(`location ${price.locationStatus}`);
  const terms = price.offerTerms;
  if (terms?.requiresMembership) parts.push("membership required");
  if (terms?.minimumQuantity) parts.push(`minimum quantity ${terms.minimumQuantity}`);
  if (terms?.validFrom) parts.push(`from ${terms.validFrom}`);
  if (terms?.validTo) parts.push(`until ${terms.validTo}`);
  if (terms?.conditions?.length) parts.push(...terms.conditions);
  if (price.sourceAttribution) parts.push(price.sourceAttribution);
  return parts.join(" \xB7 ");
}
function formatRecovery(result, currency) {
  const { recovery, lastKnownPrices } = result;
  const lines = [];
  if (recovery && !result.notices?.some((notice) => notice.code === recovery.reason)) {
    lines.push(`${recovery.reason}: ${recovery.message}`);
  }
  const row = (p, unit, historical) => {
    const price = p.price == null ? "price unavailable" : `${unit} ${p.price.toFixed(2)}`;
    const stock = historical ? "current stock unknown" : p.stockState ?? (p.inStock ? "in_stock" : "unknown");
    return `- ${p.storeName} (${p.store}) \xB7 ${p.name} \xB7 ${price} \xB7 ${stock} \xB7 ${formatPriceEvidence(p)}`;
  };
  const other = recovery?.alternatives;
  if (other?.products?.length) {
    lines.push("", `Alternative retailers (${other.country}, separate from requested results)${other.preview ? " \xB7 preview only" : ""}`);
    for (const product of other.products) {
      lines.push(row({
        ...product,
        priceLocation: product.priceLocation ?? other.pricedAt?.[product.store],
        locationStatus: product.locationStatus ?? other.locationStatus?.[product.store]
      }, other.currency, false));
    }
  }
  if (lastKnownPrices?.length) {
    lines.push("", "Last-known prices (historical only, excluded from current comparisons)");
    for (const product of lastKnownPrices) lines.push(row(product, currency, true));
  }
  return lines;
}
function formatCreditStatus(rate) {
  if (!rate) return [];
  const parts = [];
  const pending = rate.refundPending || rate.creditStatus === "refund_pending" || rate.creditStatus === "charge_pending";
  const count = (value) => `${value} ${value === 1 ? "credit" : "credits"}`;
  if (rate.creditsCharged != null) parts.push(`${count(rate.creditsCharged)} ${pending ? "reserved" : "charged"}`);
  if (rate.creditsReturned != null) parts.push(`${count(rate.creditsReturned)} returned`);
  else if (rate.creditsRefunded) parts.push("refund confirmed");
  if (pending) parts.push(rate.creditStatus === "charge_pending" ? "charge pending" : "refund pending");
  return parts;
}
function formatPriceLocations(pricedAt, selection) {
  const applied = selection?.applied ?? {};
  const defaults = selection?.defaultsUsed ?? {};
  const locations = { ...pricedAt, ...applied, ...defaults };
  return Object.entries(locations).map(([store, label]) => {
    const context = Object.hasOwn(defaults, store) ? " (reference)" : Object.hasOwn(applied, store) ? " (applied)" : "";
    return `${store}${context}: ${label}`;
  });
}
function formatPriceHistory(history) {
  const lines = [
    `Price history \xB7 ${history.country} \xB7 ${history.from} to ${history.to}`,
    "Stored prices only. Missing dates have no record. Stock refers to the recorded listing."
  ];
  if (history.truncated) lines.push("Results truncated. Narrow the date range or product filters.");
  if (!history.points.length) lines.push("No stored prices match these filters.");
  for (const point of history.points) {
    const tags = [
      point.date,
      point.store,
      point.productId,
      point.name,
      point.size,
      point.area,
      `${point.currency} ${point.price}`,
      point.memberPrice === null ? void 0 : `member ${point.currency} ${point.memberPrice}`,
      point.promotions.join(", "),
      point.stockState,
      point.origin === "basket" ? "Public basket edition" : "Account capture",
      formatPriceEvidence(point)
    ];
    lines.push(tags.filter(Boolean).join(" \xB7 "));
  }
  return lines.join("\n");
}

// src/cli.ts
var CLI_NAME = "azlabs-groceries";
var CLI_VERSION = "1.1.2";
var DASHBOARD_URL = "https://azlabs.ai/account";
var COMMANDS = [
  "starters",
  "compare",
  "history",
  "search",
  "barcode",
  "basket",
  "product",
  "stores",
  "openapi",
  "parse-cart",
  "audit-cart"
];
var UsageError = class extends Error {
  constructor(message) {
    super(message);
    this.name = "UsageError";
  }
};
var VALUE_FLAGS = {
  "--area": "area",
  "--postcode": "postcode",
  "--store-id": "storeId",
  "--max-observation-age-days": "maxObservationAgeDays",
  "--max-cache-age-seconds": "maxCacheAgeSeconds",
  "--product-id": "productId",
  "--price-location": "priceLocation",
  "--size": "size",
  "--from": "from",
  "--to": "to",
  "--country": "country",
  "--retailers": "retailers",
  "--limit": "limit",
  "--file": "file",
  "--api-key": "apiKey",
  "--base-url": "baseUrl"
};
function parseArgs(argv) {
  const out = {
    command: null,
    positionals: [],
    json: false,
    delivery: false,
    help: false,
    version: false
  };
  const rest = [];
  let onlyPositionals = false;
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (onlyPositionals) {
      rest.push(token);
      continue;
    }
    if (token === "--") {
      onlyPositionals = true;
      continue;
    }
    if (token === "--help" || token === "-h") {
      out.help = true;
      continue;
    }
    if (token === "--version" || token === "-v") {
      out.version = true;
      continue;
    }
    if (token === "--json") {
      out.json = true;
      continue;
    }
    if (token === "--delivery") {
      out.delivery = true;
      continue;
    }
    if (token === "--require-exact") {
      out.requireExact = true;
      continue;
    }
    if (token === "--no-recovery") {
      out.recovery = false;
      continue;
    }
    if (token.startsWith("--")) {
      const eq = token.indexOf("=");
      const name = eq === -1 ? token : token.slice(0, eq);
      const key = VALUE_FLAGS[name];
      if (!key) {
        throw new UsageError(`Unknown option "${name}". Run "${CLI_NAME} --help".`);
      }
      let value;
      if (eq !== -1) {
        value = token.slice(eq + 1);
      } else {
        value = argv[i + 1];
        i += 1;
      }
      if (value === void 0 || value === "" || eq === -1 && value.startsWith("--")) {
        throw new UsageError(`Option "${name}" requires a value.`);
      }
      out[key] = value;
      continue;
    }
    if (token.length > 1 && token.startsWith("-") && !/^-\d/.test(token)) {
      throw new UsageError(`Unknown option "${token}". Run "${CLI_NAME} --help".`);
    }
    rest.push(token);
  }
  out.command = rest[0] ?? null;
  out.positionals = rest.slice(1);
  return out;
}
function helpText() {
  return `${CLI_NAME} ${CLI_VERSION}
AZ Labs Groceries CLI: supermarket prices, basket optimization and barcode matching across ${TOTAL_STORE_COUNT} stores in ${COUNTRY_COUNT} countries (${COUNTRIES.join(", ")}; UK alias accepted for GB).

Usage:
  ${CLI_NAME} <command> [arguments] [options]

Commands:
  starters                         Show offline sample queries for a country (no API key needed)
  compare <query>                  Compare one product across retailers
  history <query>                  Read dated prices by name or use --product-id <id> instead
  search <query>                   Search products at one or all retailers
  barcode <ean>                    Look up an EAN-8, UPC-A, EAN-13 or GTIN-14 barcode
  basket <item1> [item2 ...]       Optimize a basket (max ${MAX_BASKET_ITEMS} items, "2x Milk 2L" sets quantity)
  parse-cart [--file <path>]       Parse pasted supermarket cart text from --file or stdin (no API key needed)
  audit-cart [--file <path>]       Parse pasted cart text and compare all items against available offers
  product <retailer> <id>          Fetch one product by its retailer product id
  stores                           List retailers and plan coverage (no quota cost)
  openapi                          Show the live OpenAPI 3.1 spec summary (no API key needed)

Options:
  --country <code>                 Country (${COUNTRY_COUNT} supported, UK accepted for GB; default: ZA):
                                   ${COUNTRIES.join(", ")}
  --area <slug>                    South Africa only. Province (default: western-cape). One of:
                                   ${AREA_SLUGS.join(", ")}
  --postcode <code>                Pricing postcode where supported (four digits in ZA)
  --store-id <id>                  Pick n Pay branch in ZA or BilkaToGo branch in DK
  --retailers <a,b,...>            Limit to retailers (ZA ids; other countries: see "stores --country XX"): ${ALL_STORES.join(", ")}, ${ZA_EXTRA_STORES.join(", ")}
                                   (compare, search, history, barcode, audit-cart)
  --no-recovery                    Omit other retailers and historical prices (compare, search)
  --limit <n>                      Compare 1\u201310, search 1\u201320 per retailer, history 1\u2013500 total
  --require-exact                  Exclude reference locations (compare, search, product, basket, audit-cart)
  --max-observation-age-days <n>   Historical observation age cap (0\u2013365 days)
  --max-cache-age-seconds <n>      Cache age cap (0\u201386400 seconds)
  --from <date> --to <date>        Inclusive YYYY-MM-DD history window (default 90 days, max 366)
  --price-location <label>         Exact history location returned with an offer
  --size <size>                    Filter history by pack size
  --file <path>                    Read pasted cart text from file instead of stdin (parse-cart, audit-cart)
  --delivery                       Include delivery fees (basket, audit-cart)
  --json                           Print raw JSON instead of formatted text
  --api-key <key>                  API key (default: $GROCERY_API_KEY, $AZLABS_GROCERY_API_KEY or $AZLABS_API_KEY)
  --base-url <url>                 Override API base URL (default: ${DEFAULT_BASE_URL})
  -h, --help                       Show this help
  -v, --version                    Show version

Notes:
  --postcode and --store-id apply to compare, search, basket, audit-cart and ZA product lookup.
  History costs one API credit and can include public basket records. Missing days have no record.
  Check each price's source, date and location. A cached price or historical observation may be out of date.
  "search" with several --retailers makes one request per retailer.

Examples:
  export AZLABS_API_KEY=sk-azl-live-...
  ${CLI_NAME} compare "2L Coke" --area gauteng
  ${CLI_NAME} compare "Vollmilch" --country DE
  ${CLI_NAME} compare "Melk" --country NO
  ${CLI_NAME} starters --country NO --json
  ${CLI_NAME} search "bread" --country ZA --retailers za_spar
  ${CLI_NAME} search "full cream milk" --retailers pnp,checkers --limit 3
  ${CLI_NAME} barcode 5449000009067
  ${CLI_NAME} basket "Clover Milk 2L" "2x Albany Brown Bread 700g" --delivery
  pbpaste | ${CLI_NAME} parse-cart --json
  pbpaste | ${CLI_NAME} audit-cart --delivery
  ${CLI_NAME} openapi

Exit codes: 0 ok, 1 API or network error, 2 usage error.
Get a free API key at ${DASHBOARD_URL}
`;
}
function parseArea(value) {
  if (value === void 0) return void 0;
  const slug = value.trim().toLowerCase();
  if (!AREA_SLUGS.includes(slug)) {
    throw new UsageError(`Invalid --area "${value}". Valid areas: ${AREA_SLUGS.join(", ")}.`);
  }
  return slug;
}
function parseCountry(value) {
  if (value === void 0) return void 0;
  const code = normalizeCountryCode(value);
  if (!code) {
    throw new UsageError(`Invalid --country "${value}". Valid countries: ${COUNTRIES.join(", ")} (UK accepted for GB).`);
  }
  return code;
}
function parseRetailers(value, country) {
  if (value === void 0) return void 0;
  const slugs = value.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  if (slugs.length === 0) {
    throw new UsageError(`--retailers needs at least one of: ${ALL_STORES.join(", ")}.`);
  }
  if (country && country !== "ZA") {
    return [...new Set(slugs)];
  }
  const valid = [...ALL_STORES, ...ZA_EXTRA_STORES];
  for (const slug of slugs) {
    if (!valid.includes(slug)) {
      throw new UsageError(`Unknown retailer "${slug}". Valid retailers: ${valid.join(", ")}.`);
    }
  }
  return [...new Set(slugs)];
}
function parseLimit(value) {
  if (value === void 0) return void 0;
  if (!/^\d+$/.test(value.trim()) || Number.parseInt(value, 10) < 1) {
    throw new UsageError(`Invalid --limit "${value}". Use a positive integer.`);
  }
  return Number.parseInt(value, 10);
}
function requireText(label, parts) {
  const text = parts.join(" ").trim();
  if (!text) throw new UsageError(`Missing ${label}. Run "${CLI_NAME} --help".`);
  return text;
}
function pad(text, width) {
  return text.length >= width ? text : text + " ".repeat(width - text.length);
}
function stockLabel(p) {
  const state = p.stockState ?? (p.inStock ? "in_stock" : "out_of_stock");
  if (state === "in_stock") return "in stock";
  if (state === "out_of_stock") return "out of stock";
  return "stock unknown";
}
function productLine(p, indent = "  ", currency = "ZAR") {
  const priceText = p.priceFormatted ?? fmtMoney(p.price, currency);
  const bits = [`${indent}${pad(p.storeName || p.store, 12)} ${pad(priceText, 9)} ${stockLabel(p)}`];
  if (typeof p.memberPrice === "number") bits.push(`member ${fmtMoney(p.memberPrice, currency)}`);
  if (p.unitPrice?.label) bits.push(p.unitPrice.label);
  if (p.promotions?.length) bits.push(`promo: ${p.promotions.join("; ")}`);
  bits.push(formatPriceEvidence(p));
  return bits.join("  ");
}
function rateLimitLine(rl) {
  if (!rl) return null;
  const parts = [];
  if (rl.remaining !== null) parts.push(`${rl.remaining}${rl.limit !== null ? `/${rl.limit}` : ""} left today`);
  if (rl.monthlyRemaining !== null) {
    parts.push(`${rl.monthlyRemaining}${rl.monthlyLimit !== null ? `/${rl.monthlyLimit}` : ""} left this month`);
  }
  parts.push(...formatCreditStatus(rl));
  return parts.length ? `Quota: ${parts.join(", ")}` : null;
}
function footer(res, includeArea = true) {
  const lines = [];
  const errors = Object.entries(res.errors ?? {});
  if (errors.length) {
    lines.push("", "Retailer errors:");
    for (const [store, message] of errors) lines.push(`  ${store}: ${message}`);
  }
  if (res.notices?.length) {
    lines.push("", "Notices:");
    for (const n of res.notices) lines.push(`  ${n.code}: ${n.message}`);
  }
  const quota = rateLimitLine(res.rateLimit);
  const locations = formatPriceLocations(res.pricedAt, res.storeSelection);
  if (locations.length) lines.push("", "Retailer pricing locations:", ...locations.map((line) => `  ${line}`));
  if (includeArea && res.area || quota) lines.push("");
  if (includeArea && res.area) lines.push(`Area: ${res.area}`);
  if (quota) lines.push(quota);
  return lines;
}
function formatMatches(matches, currency = "ZAR") {
  const lines = [];
  if (matches.length === 0) {
    lines.push("No matching products found at more than one retailer.");
    return lines;
  }
  for (const m of matches) {
    lines.push(`${m.name}${m.size ? ` (${m.size})` : ""}`);
    const cheapest = new Set(m.cheapestStores);
    for (const offer of m.offers) {
      lines.push(productLine(offer, cheapest.has(offer.store) ? "* " : "  ", currency));
    }
    if (m.cheapestStores.length) lines.push(`  Cheapest in stock: ${m.cheapestStores.join(", ")}`);
    if (m.lowestPriceStores.length) lines.push(`  Lowest price: ${m.lowestPriceStores.join(", ")}`);
    if (typeof m.saving === "number") lines.push(`  Saving: ${fmtMoney(m.saving, currency)}`);
    lines.push("");
  }
  lines.pop();
  return lines;
}
function formatCompare(res, currency = "ZAR") {
  currency = res.currency ?? currency;
  const lines = [`Compare: ${res.query}`, "", ...formatMatches(res.matches, currency)];
  const unmatched = Object.entries(res.unmatched ?? {}).filter(([, items]) => items.length > 0);
  if (unmatched.length) {
    lines.push("", "Unmatched listings:");
    for (const [, items] of unmatched) {
      for (const p of items.slice(0, 3)) lines.push(`${productLine(p, "  ", currency)}  ${p.name}`);
    }
  }
  lines.push(...formatRecovery(res, currency), ...footer(res, currency === "ZAR"));
  return `${lines.join("\n")}
`;
}
function formatSearch(res, currency = "ZAR") {
  currency = res.currency ?? currency;
  const lines = [`Search: ${res.query} (${res.stores.join(", ") || "no retailers"})`, ""];
  if (res.products.length === 0) lines.push("No products found.");
  for (const p of res.products) {
    lines.push(`${productLine(p, "", currency)}  ${p.name}${p.size ? ` (${p.size})` : ""}  [${p.productId}]`);
  }
  lines.push(...formatRecovery(res, currency), ...footer(res, currency === "ZAR"));
  return `${lines.join("\n")}
`;
}
function formatBarcode(res) {
  const lines = [`Barcode: ${res.barcode} (${res.format})  found: ${res.found ? "yes" : "no"}`, ""];
  lines.push(...formatRecovery(res, "ZAR"));
  if (res.found) lines.push(...formatMatches(res.matches), "");
  lines.push("Per retailer:");
  for (const [store, r] of Object.entries(res.lookup?.retailers ?? {})) {
    lines.push(`  ${pad(store, 12)} ${r.status}${r.productId ? `  [${r.productId}]` : ""}${r.note ? `  ${r.note}` : ""}`);
  }
  lines.push(...footer(res));
  return `${lines.join("\n")}
`;
}
function basketOfferLine(o, currency) {
  return `${pad(o.storeName || o.store, 12)} ${pad(fmtMoney(o.lineTotalZar, currency), 9)} (${fmtMoney(o.unitPriceZar, currency)} each)  ${o.name}  ${formatPriceEvidence(o)}`;
}
function formatBasket(res, currency = "ZAR") {
  currency = res.currency ?? currency;
  const lines = ["Basket", ""];
  const split = res.optimalSplitBasket;
  lines.push(...formatRecovery(res, res.currency ?? currency));
  if (split.itemsFound < split.itemsRequested) {
    lines.push(split.itemsFound === 0 ? "No lines priced. Basket total unavailable." : "Partial basket. Subtotals exclude unpriced lines.");
  }
  for (const item of res.items) {
    lines.push(`${item.quantity}x ${item.query}${item.matchedName ? ` -> ${item.matchedName}` : " -> no match"}`);
    if (item.bestOffer) lines.push(`    best: ${basketOfferLine(item.bestOffer, currency)}`);
  }
  if (split.itemsFound === 0) return [...lines, ...footer(res, currency === "ZAR"), ""].join("\n");
  lines.push("", "Single-store totals:");
  for (const s of res.singleStoreOptions) {
    const missing = s.missingItems.length ? `  missing: ${s.missingItems.join(", ")}` : "";
    lines.push(
      `  ${pad(s.storeName || s.store, 12)} ${pad(fmtMoney(s.totalZar, currency), 10)} ${s.itemsFound}/${s.itemsRequested} items${s.deliveryFeeZar ? `  incl. delivery ${fmtMoney(s.deliveryFeeZar, currency)}` : ""}  ${basketPriceStatus(s)}${missing}`
    );
  }
  lines.push("", `${split.itemsFound < split.itemsRequested ? "Partial split" : "Optimal split"}: ${fmtMoney(split.totalZar, currency)} across ${split.storesUsed.join(", ") || "no stores"}`);
  lines.push(`  items ${split.itemsFound}/${split.itemsRequested}, subtotal ${fmtMoney(split.subtotalZar, currency)}${currency === "ZAR" ? `, delivery ${fmtMoney(split.deliveryFeesZar, currency)}` : ", delivery excluded"}`);
  if (basketPriceStatus(split) === "confirmed" && split.verifiedSavingsVsBestSingleStoreZar != null && res.singleStoreOptions.some((s) => basketPriceStatus(s) === "confirmed")) {
    lines.push(`  saving vs best single store: ${fmtMoney(split.verifiedSavingsVsBestSingleStoreZar, currency)}`);
  } else lines.push(`  ${basketPriceStatus(split)} split, no comparable savings`);
  for (const li of split.lineItems) {
    lines.push(li.chosenOffer ? `    ${li.quantity}x ${basketOfferLine(li.chosenOffer, currency)}` : `    ${li.quantity}x ${li.query}  not found`);
  }
  lines.push(...footer(res, currency === "ZAR"));
  return `${lines.join("\n")}
`;
}
function formatProduct(res) {
  const p = res.product;
  const store = res.store ?? p.store;
  const code = normalizeCountryCode(store.includes("_") ? store.split("_")[0] : "ZA");
  const currency = code ? COUNTRY_CURRENCIES[code] : "";
  const lines = [
    p.name,
    `  Retailer:  ${p.storeName || p.store}`,
    `  Product id: ${p.productId}`,
    `  Price:     ${p.priceFormatted ?? fmtMoney(p.price, currency)}${typeof p.memberPrice === "number" ? ` (member ${fmtMoney(p.memberPrice, currency)})` : ""}`,
    `  Stock:     ${stockLabel(p)}`,
    `  Source:    ${formatPriceEvidence(p)}`
  ];
  if (p.size) lines.push(`  Size:      ${p.size}`);
  if (p.unitPrice?.label) lines.push(`  Unit price: ${p.unitPrice.label}`);
  if (p.promotions?.length) lines.push(`  Promos:    ${p.promotions.join("; ")}`);
  if (p.barcodes?.length) lines.push(`  Barcodes:  ${p.barcodes.join(", ")}`);
  const link = p.url ?? p.retailerUrl;
  if (link) lines.push(`  Link:      ${link}`);
  lines.push(...formatRecovery(res, currency));
  lines.push(...footer(res));
  return `${lines.join("\n")}
`;
}
function formatStores(res) {
  const lines = [`Retailers (${res.country}, plan: ${res.plan})`, ""];
  for (const r of res.retailers) {
    const f = r.features;
    const flags = [
      priceSourceLabel(r.sourceKind),
      r.coverage ? `coverage: ${r.coverage.readiness} (sample only)` : null,
      f.liveStock ? "live stock" : "no stock data",
      f.promotions ? "promos" : null,
      `barcodes: ${f.barcodes}`
    ].filter(Boolean);
    lines.push(`${pad(r.id, 11)} ${pad(r.displayName || r.name, 14)} ${r.includedInPlan === false ? "not in plan" : "in plan    "}  ${flags.join(", ")}`);
    lines.push(`${" ".repeat(12)}${r.pricingNote}`);
  }
  lines.push(...footer(res));
  return `${lines.join("\n")}
`;
}
function formatOpenApi(doc, url) {
  const lines = [
    `${doc.info?.title ?? "OpenAPI document"} v${doc.info?.version ?? "?"}  (OpenAPI ${doc.openapi ?? "?"})`,
    `Source: ${url}`
  ];
  const servers = (doc.servers ?? []).map((s) => s.url).filter(Boolean);
  if (servers.length) lines.push(`Servers: ${servers.join(", ")}`);
  lines.push("", "Endpoints:");
  for (const [path, ops] of Object.entries(doc.paths ?? {})) {
    for (const [method, op] of Object.entries(ops)) {
      if (!["get", "post", "put", "patch", "delete"].includes(method)) continue;
      lines.push(`  ${pad(method.toUpperCase(), 5)} ${pad(path, 22)} ${op.summary ?? ""}`.trimEnd());
    }
  }
  return `${lines.join("\n")}
`;
}
function fmtMoney(value, currency) {
  if (typeof value !== "number" || !Number.isFinite(value)) return "n/a";
  const sym = currency ? CURRENCY_SYMBOLS[currency.toUpperCase()] ?? `${currency} ` : "";
  return `${sym}${value.toFixed(2)}`;
}
function formatParsedCart(parsed) {
  const titleParts = [parsed.retailerName || parsed.retailer || "Unknown Store"];
  if (parsed.storeBranch) titleParts.push(`(${parsed.storeBranch})`);
  const lines = [
    `Parsed Cart: ${titleParts.join(" ")}`,
    `Country: ${parsed.country ?? "unknown"}  Currency: ${parsed.currency ?? "unknown"}  Area: ${parsed.area ?? "unknown"}`,
    `Items: ${parsed.computedItemCount} unit(s) across ${parsed.items.length} line(s)${parsed.reportedItemCount !== null ? ` (reported: ${parsed.reportedItemCount})` : ""}  Reconciled: ${parsed.reconciled ? "yes" : "no"}`,
    `Subtotal: ${fmtMoney(parsed.computedSubtotal, parsed.currency)}${parsed.reportedSubtotal !== null ? ` (reported: ${fmtMoney(parsed.reportedSubtotal, parsed.currency)})` : ""}${parsed.reportedSavings !== null ? `  Savings: ${fmtMoney(parsed.reportedSavings, parsed.currency)}` : ""}${parsed.loyaltyPoints !== null ? `  Loyalty: ${fmtMoney(parsed.loyaltyPoints, parsed.currency)}` : ""}`,
    ""
  ];
  if (parsed.items.length === 0) {
    lines.push("No cart items found.");
  } else {
    lines.push(`${pad("Qty", 5)} ${pad("Item", 42)} ${pad("Search Query", 36)} ${pad("Unit", 9)} ${pad("Total", 9)} Save`);
    for (const item of parsed.items) {
      const qtyLabel = `${item.qty}${item.qtyInferred ? "*" : ""}`;
      const saveLabel = item.lineSavings !== null ? fmtMoney(item.lineSavings, parsed.currency) : "";
      lines.push(
        `${pad(qtyLabel, 5)} ${pad(item.rawName.slice(0, 41), 42)} ${pad(item.searchQuery.slice(0, 35), 36)} ` + `${pad(fmtMoney(item.unitPrice, parsed.currency), 9)} ${pad(fmtMoney(item.lineTotal, parsed.currency), 9)} ${saveLabel}`.trimEnd()
      );
    }
  }
  if (parsed.warnings.length > 0) {
    lines.push("", "Warnings:");
    for (const w of parsed.warnings) lines.push(`  - ${w}`);
  }
  return `${lines.join("\n")}
`;
}
function formatCartAudit(audit) {
  const code = normalizeCountryCode(audit.country);
  const cur = audit.parsed.currency ?? (code ? COUNTRY_CURRENCIES[code] : null);
  const branch = audit.parsed.storeBranch ? ` (${audit.parsed.storeBranch})` : "";
  const lines = [
    `Cart Audit: ${audit.parsed.retailerName || audit.parsed.retailer || "Pasted Cart"}${branch}`,
    `Pasted subtotal: ${fmtMoney(audit.pastedCartTotal, cur)} (${audit.parsed.items.length} lines, ${audit.parsed.computedItemCount} units)${audit.pastedCartSavings !== null ? ` | Reported savings: ${fmtMoney(audit.pastedCartSavings, cur)}` : ""}${audit.parsed.loyaltyPoints !== null ? ` | Loyalty: ${fmtMoney(audit.parsed.loyaltyPoints, cur)}` : ""}`,
    `${audit.country === "ZA" ? `Area: ${audit.area}  ` : ""}Country: ${audit.country}${audit.retailers ? `  Retailers: ${audit.retailers.join(", ")}` : ""}`
  ];
  if (audit.warnings.length > 0) {
    lines.push("", "Warnings:");
    for (const w of audit.warnings) lines.push(`  - ${w}`);
  }
  lines.push("", "Line-by-line comparison:");
  for (const line of audit.lines) {
    const qtyTag = `${line.qty}x${line.qtyInferred ? "*" : ""}`;
    const pastedStr = line.pastedLineTotal !== null ? fmtMoney(line.pastedLineTotal, cur) : "n/a";
    if (!line.bestOffer) {
      lines.push(`  ${pad(qtyTag, 4)} ${line.rawName}  [pasted: ${pastedStr}] -> no confirmed match`);
      for (const offer of Object.values(line.offersByStore)) {
        lines.push(`    Excluded: ${offer.storeName} (${offer.stockState ?? "conditional"})  ${formatPriceEvidence(offer)}`);
      }
      continue;
    }
    const delta = line.potentialSavingVsPasted;
    const deltaStr = delta === null ? "" : delta > 0 ? `  (save ${fmtMoney(delta, cur)})` : delta < 0 ? `  (+${fmtMoney(Math.abs(delta), cur)})` : "  (same)";
    lines.push(
      `  ${pad(qtyTag, 4)} ${pad(line.rawName.slice(0, 38), 39)} pasted ${pad(pastedStr, 8)} -> ${pad(line.bestOffer.storeName || line.bestOffer.store, 12)} ${fmtMoney(line.bestOffer.lineTotalZar, cur)}${deltaStr}  ${formatPriceEvidence(line.bestOffer)}`
    );
  }
  lines.push("", "Single-store totals vs pasted cart:");
  for (const s of audit.singleStoreOptions) {
    const diff = pastedCartDifference(audit, s);
    const diffLabel = diff === null ? "no comparison" : diff > 0 ? `save ${fmtMoney(diff, cur)} before delivery` : diff < 0 ? `+${fmtMoney(Math.abs(diff), cur)} before delivery` : "even before delivery";
    const missing = s.missingItems.length ? `  missing: ${s.missingItems.join(", ")}` : "";
    lines.push(
      `  ${pad(s.storeName || s.store, 12)} ${pad(fmtMoney(s.totalZar, cur), 10)} ${s.itemsFound}/${s.itemsRequested} items${s.deliveryFeeZar ? ` (incl. delivery ${fmtMoney(s.deliveryFeeZar, cur)})` : ""}  [${basketPriceStatus(s)}, ${diffLabel}]${missing}`
    );
  }
  const split = audit.optimalSplitBasket;
  const splitDiff = pastedCartDifference(audit, split);
  const splitLabel = splitDiff === null ? `${basketPriceStatus(split)}, no comparison` : splitDiff > 0 ? `save ${fmtMoney(splitDiff, cur)} before delivery` : splitDiff < 0 ? `+${fmtMoney(Math.abs(splitDiff), cur)} before delivery` : "matches pasted before delivery";
  lines.push(
    "",
    `Optimal split: ${fmtMoney(split.totalZar, cur)} across ${split.storesUsed.join(", ") || "no stores"} (${split.itemsFound}/${split.itemsRequested} items, ${splitLabel})`
  );
  lines.push(...footer(audit, audit.country === "ZA"));
  return `${lines.join("\n")}
`;
}
function lowestStores(offers, eligible) {
  const priced = offers.filter((o) => typeof o.price === "number" && eligible(o));
  if (priced.length === 0) return [];
  const min = Math.min(...priced.map((o) => o.price));
  return priced.filter((o) => o.price === min).map((o) => o.store);
}
function filterCompareByRetailers(res, retailers) {
  const keep = new Set(retailers);
  const matches = [];
  for (const m of res.matches) {
    const offers = m.offers.filter((o) => keep.has(o.store));
    if (offers.length === 0) continue;
    const dropped = offers.length !== m.offers.length;
    matches.push({
      ...m,
      offers,
      cheapestStores: dropped ? lowestStores(offers, (o) => o.inStock) : m.cheapestStores,
      lowestPriceStores: dropped ? lowestStores(offers, (o) => o.stockState !== "out_of_stock" && o.inStock !== false || o.stockState === "unknown") : m.lowestPriceStores,
      saving: dropped ? null : m.saving
    });
  }
  const unmatched = {};
  for (const [store, items] of Object.entries(res.unmatched ?? {})) {
    if (keep.has(store)) unmatched[store] = items;
  }
  return { ...res, matches, unmatched };
}
function parseBasketItem(raw) {
  const m = /^(\d{1,3})\s*[x×]\s*(.+)$/i.exec(raw.trim());
  if (m && Number.parseInt(m[1], 10) > 0) {
    return { query: m[2].trim(), quantity: Number.parseInt(m[1], 10) };
  }
  return raw.trim();
}
function defaultIO() {
  return {
    stdout: (t) => void process.stdout.write(t),
    stderr: (t) => void process.stderr.write(t),
    env: process.env,
    readFile: (path) => fsReadFile(path, "utf8"),
    stdin: async () => {
      if (process.stdin.isTTY) {
        throw new UsageError("No cart text provided. Pipe cart text via stdin or pass --file <path>.");
      }
      const chunks = [];
      for await (const chunk of process.stdin) {
        chunks.push(typeof chunk === "string" ? Buffer.from(chunk, "utf8") : chunk);
      }
      return Buffer.concat(chunks).toString("utf8");
    }
  };
}
async function readCartInput(args, io) {
  let raw = "";
  if (args.file && args.file !== "-") {
    if (!io.readFile) {
      throw new UsageError("File reading is not available in this environment.");
    }
    try {
      raw = await io.readFile(args.file);
    } catch (err) {
      throw new UsageError(`Could not read "${args.file}": ${err instanceof Error ? err.message : String(err)}`);
    }
  } else if (io.stdin) {
    raw = await io.stdin();
  } else {
    throw new UsageError("No cart input provided. Pass --file <path> or pipe cart text to stdin.");
  }
  if (!raw.trim()) {
    throw new UsageError("Cart input is empty. Paste webpage cart text via stdin or --file <path>.");
  }
  return raw;
}
function resolveApiKey(explicit, env) {
  for (const value of [explicit, env.GROCERY_API_KEY, env.AZLABS_GROCERY_API_KEY, env.AZLABS_API_KEY]) {
    if (value && value.trim()) return value.trim();
  }
  return "";
}
function json(value) {
  return `${JSON.stringify(value, null, 2)}
`;
}
function reportError(err, wantJson, io) {
  if (err instanceof UsageError) {
    io.stderr(`Error: ${err.message}
`);
    return 2;
  }
  if (err instanceof AzLabsError) {
    if (wantJson) {
      io.stderr(json({
        error: {
          code: err.code,
          message: err.message,
          status: err.status,
          retryAfterSeconds: err instanceof AzLabsRateLimitError ? err.retryAfterSeconds : void 0
        },
        recovery: err.recovery,
        rateLimit: err.rateLimit
      }));
      return 1;
    }
    const lines = [`Error${err.code ? ` [${err.code}]` : ""}: ${err.message}`];
    if (err.recovery && err.recovery.message !== err.message) lines.push(err.recovery.message);
    lines.push(...formatCreditStatus(err.rateLimit));
    if (err instanceof AzLabsAuthError) {
      lines.push(`Check your API key at ${DASHBOARD_URL}`);
      if (err.requiredPlan) lines.push(`Required plan: ${err.requiredPlan}`);
    }
    if (err instanceof AzLabsRateLimitError) {
      if (err.retryAfterSeconds !== null && err.retryAfterSeconds !== void 0) {
        lines.push(`Retry after ${err.retryAfterSeconds}s`);
      }
      if (err.upgradeUrl && err.code !== "attempt_limit_reached") lines.push(`Upgrade: ${err.upgradeUrl}`);
    }
    io.stderr(`${lines.join("\n")}
`);
    return 1;
  }
  const message = err instanceof Error ? err.message : String(err);
  io.stderr(wantJson ? json({ error: { code: "unexpected_error", message } }) : `Error: ${message}
`);
  return 1;
}
async function fetchOpenApi(baseUrl, io) {
  const fetchFn = io.fetch ?? globalThis.fetch;
  if (typeof fetchFn !== "function") {
    throw new UsageError("No global fetch found. Use Node.js 18 or newer.");
  }
  const url = `${baseUrl.replace(/\/+$/, "")}/openapi.json`;
  let res;
  try {
    res = await fetchFn(url, { headers: { Accept: "application/json", "X-AZLabs-Client": "cli" } });
  } catch (err) {
    throw new AzLabsError(`Could not reach ${url}: ${err instanceof Error ? err.message : String(err)}`, {
      status: 0,
      code: "network_error"
    });
  }
  const text = await res.text();
  if (!res.ok) {
    throw new AzLabsError(`OpenAPI request failed with HTTP ${res.status} at ${url}.`, {
      status: res.status,
      code: `http_${res.status}`
    });
  }
  let doc;
  try {
    doc = JSON.parse(text);
  } catch {
    throw new AzLabsError(`Response from ${url} was not valid JSON.`, { status: res.status, code: "invalid_response" });
  }
  return { url, text, doc };
}
async function runCli(argv, ioOverrides = {}) {
  const io = { ...defaultIO(), ...ioOverrides };
  let args;
  try {
    args = parseArgs(argv);
  } catch (err) {
    return reportError(err, false, io);
  }
  if (args.version) {
    io.stdout(`${CLI_NAME} ${CLI_VERSION}
`);
    return 0;
  }
  if (args.help || args.command === null || args.command === "help") {
    const text = helpText();
    if (args.command === null && !args.help) {
      io.stderr(text);
      return 2;
    }
    io.stdout(text);
    return 0;
  }
  const command = args.command;
  if (!COMMANDS.includes(command)) {
    io.stderr(`Error: Unknown command "${args.command}". Run "${CLI_NAME} --help".
`);
    return 2;
  }
  try {
    const baseUrl = (args.baseUrl ?? io.env.GROCERY_API_BASE_URL ?? DEFAULT_BASE_URL).trim();
    const area = parseArea(args.area);
    const age = (value, max) => {
      if (value === void 0) return void 0;
      if (!/^\d+$/.test(value) || Number(value) > max) throw new UsageError(`Age must be an integer from 0 to ${max}.`);
      return Number(value);
    };
    const freshness = {
      maxObservationAgeDays: age(args.maxObservationAgeDays, 365),
      maxCacheAgeSeconds: age(args.maxCacheAgeSeconds, 86400)
    };
    const location = { postcode: args.postcode, storeId: args.storeId, requireExact: args.requireExact, ...freshness };
    if (!["compare", "search", "product", "basket", "audit-cart"].includes(command)) {
      if (args.postcode || args.storeId || args.requireExact) throw new UsageError("Location filters apply to compare, search, product, basket and audit-cart.");
      if (command !== "barcode" && (args.maxObservationAgeDays || args.maxCacheAgeSeconds)) throw new UsageError("Freshness filters require a price lookup.");
    }
    const country = parseCountry(args.country);
    if (args.recovery === false && command !== "compare" && command !== "search") {
      throw new UsageError("--no-recovery applies to compare and search.");
    }
    if (command === "barcode" && country && country !== "ZA") throw new UsageError("Barcode lookup supports South Africa only.");
    if (command !== "history" && [args.productId, args.priceLocation, args.size, args.from, args.to].some((v) => v !== void 0)) {
      throw new UsageError("--product-id, --price-location, --size, --from and --to are history filters.");
    }
    const currency = COUNTRY_CURRENCIES[country ?? "ZA"];
    const emit = (value, formatted) => io.stdout(args.json ? json(value) : formatted());
    if (command === "starters") {
      const code = country ?? "ZA";
      const starters = getMarketStarters(code);
      emit(
        { country: code, ...starters },
        () => `Sample queries (${code}, ${starters.currency})
Search: ${starters.chips.join(", ")}
Compare: ${starters.comparisons.join(", ")}
Basket: ${starters.basket.join(", ")}
`
      );
      return 0;
    }
    if (command === "openapi") {
      const { url, text, doc } = await fetchOpenApi(baseUrl, io);
      io.stdout(args.json ? `${JSON.stringify(JSON.parse(text), null, 2)}
` : formatOpenApi(doc, url));
      return 0;
    }
    if (command === "parse-cart") {
      const rawText = await readCartInput(args, io);
      const parsed = parseCartText(rawText);
      emit(parsed, () => formatParsedCart(parsed));
      return 0;
    }
    let rawCartText = "";
    let parsedCartCountry;
    if (command === "audit-cart") {
      rawCartText = await readCartInput(args, io);
      const preview = parseCartText(rawCartText);
      if (preview.items.length === 0) {
        throw new UsageError("No cart items could be parsed from the input.");
      }
      parsedCartCountry = typeof preview.country === "string" ? preview.country : void 0;
    }
    const retailers = parseRetailers(args.retailers, country ?? parsedCartCountry);
    const limit = parseLimit(args.limit);
    if (command === "compare" && limit && limit > MAX_COMPARE_LIMIT) throw new UsageError("compare --limit must be between 1 and 10.");
    if (command === "search" && limit && limit > MAX_SEARCH_LIMIT) throw new UsageError("search --limit must be between 1 and 20.");
    let query = "";
    if (command === "history") {
      query = args.positionals.join(" ").trim();
      if (Boolean(query) === Boolean(args.productId?.trim()) || query && (query.length < 2 || query.length > 100) || args.productId && args.productId.trim().length > 256) {
        throw new UsageError("history requires either a name (2\u2013100 characters) or --product-id <id>.");
      }
      if (limit && limit > 500) throw new UsageError("history --limit must be between 1 and 500.");
      if (area && country && country !== "ZA") throw new UsageError("history --area applies to South Africa only.");
    }
    if (command === "compare" || command === "search") query = requireText("<query>", args.positionals);
    if (command === "barcode") {
      const ean = args.positionals[0]?.trim() ?? "";
      if (!/^\d{8,14}$/.test(ean)) throw new UsageError("barcode needs <ean>: 8 to 14 digits (EAN-8, UPC-A, EAN-13, GTIN-14).");
      query = ean;
    }
    if (command === "basket") {
      if (args.positionals.length === 0) throw new UsageError("basket needs at least one item.");
      if (args.positionals.length > MAX_BASKET_ITEMS) {
        throw new UsageError(`basket accepts at most ${MAX_BASKET_ITEMS} items (got ${args.positionals.length}).`);
      }
    }
    if (command === "product" && args.positionals.length < 2) {
      throw new UsageError("product needs <retailer> <id>, for example: product pnp 000000000000123456_EA");
    }
    const apiKey = resolveApiKey(args.apiKey, io.env);
    if (!apiKey) {
      io.stderr(
        `Error: Missing API key. Set AZLABS_API_KEY (or GROCERY_API_KEY) or pass --api-key.
Get a free key at ${DASHBOARD_URL}
`
      );
      return 1;
    }
    const client = createGroceryClient({ apiKey, baseUrl, ...io.fetch ? { fetch: io.fetch } : {} });
    switch (command) {
      case "history": {
        const res = await client.getPriceHistory({
          ...query ? { q: query } : { productId: args.productId },
          clientSource: "cli",
          country,
          area,
          store: retailers?.join(","),
          limit,
          size: args.size,
          priceLocation: args.priceLocation,
          from: args.from,
          to: args.to
        });
        emit(res, () => [formatPriceHistory(res), ...footer(res)].join("\n") + "\n");
        return 0;
      }
      case "audit-cart": {
        const res = await auditCart(client, rawCartText, {
          clientSource: "cli",
          ...location,
          ...area ? { area } : {},
          ...country ? { country } : {},
          ...retailers ? { retailers } : {},
          ...args.delivery ? { includeDeliveryFees: true } : {}
        });
        emit(res, () => formatCartAudit(res));
        return 0;
      }
      case "compare": {
        let res = await client.compare(query, {
          recovery: args.recovery,
          clientSource: "cli",
          ...location,
          area,
          limit,
          ...country ? { country } : {},
          store: retailers?.join(",")
        });
        if (retailers) res = filterCompareByRetailers(res, retailers);
        emit(res, () => formatCompare(res, res.currency ?? currency));
        return 0;
      }
      case "search": {
        const res = await client.search(query, {
          recovery: args.recovery,
          clientSource: "cli",
          store: retailers?.join(",") ?? "all",
          area,
          limit,
          country,
          ...location
        });
        emit(res, () => formatSearch(res, res.currency ?? currency));
        return 0;
      }
      case "barcode": {
        const res = await client.lookupBarcode(query, { clientSource: "cli", area, store: retailers?.join(","), ...freshness });
        emit(res, () => formatBarcode(res));
        return 0;
      }
      case "basket": {
        const res = await client.optimizeBasket({
          items: args.positionals.map(parseBasketItem),
          ...location,
          ...area ? { area } : {},
          ...country ? { country: country.toLowerCase() } : {},
          ...args.delivery ? { includeDeliveryFees: true } : {}
        }, { clientSource: "cli" });
        emit(res, () => formatBasket(res, res.currency ?? currency));
        return 0;
      }
      case "product": {
        const res = await client.getProduct(args.positionals[0], args.positionals.slice(1).join(" "), { clientSource: "cli", area, ...location });
        emit(res, () => formatProduct(res));
        return 0;
      }
      case "stores": {
        const res = await client.listStores({ clientSource: "cli", country });
        emit(res, () => formatStores(res));
        return 0;
      }
    }
    return 0;
  } catch (err) {
    return reportError(err, args.json, io);
  }
}

// src/cli-entry.ts
runCli(process.argv.slice(2)).then(
  (code) => {
    process.exitCode = code;
  },
  (err) => {
    process.stderr.write(`Error: ${err instanceof Error ? err.message : String(err)}
`);
    process.exitCode = 1;
  }
);
//# sourceMappingURL=cli.js.map