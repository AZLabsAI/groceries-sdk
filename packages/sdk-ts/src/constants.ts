export const DEFAULT_BASE_URL = "https://azlabs.ai/api/v1/grocery";
// The server spends up to 20s on a search or compare. Waiting less abandons requests that are still charged.
export const DEFAULT_TIMEOUT_MS = 45_000;
export const DEFAULT_MAX_RETRIES = 2;
export const DEFAULT_RETRY_DELAY_MS = 300;
export const MAX_RETRY_DELAY_MS = 8_000;
export const MAX_BASKET_ITEMS = 15;
export const MAX_COMPARE_LIMIT = 10;
export const MAX_SEARCH_LIMIT = 20;

export const ALL_STORES = ["pnp", "checkers", "shoprite", "woolworths", "makro"] as const;
export type StoreSlug = (typeof ALL_STORES)[number];

export const COUNTRIES = [
  "ZA",
  "US",
  "CA",
  "FR",
  "GB",
  "AU",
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
] as const;
export type CountryCode = (typeof COUNTRIES)[number];

export const COUNTRY_SLUGS = [
  "za",
  "us",
  "ca",
  "fr",
  "uk",
  "au",
  "de",
  "nl",
  "es",
  "ie",
  "nz",
  "ch",
  "sg",
  "se",
  "it",
  "ae",
  "be",
  "at",
  "no",
  "dk",
  "fi",
  "il",
] as const;
export type CountrySlug = (typeof COUNTRY_SLUGS)[number];

/** Live store count per country (251 stores across 22 countries). */
export const COUNTRY_STORE_COUNTS: Readonly<Record<CountryCode, number>> = {
  ZA: 9,
  US: 36,
  CA: 33,
  FR: 11,
  GB: 10,
  AU: 9,
  DE: 8,
  NL: 8,
  ES: 9,
  IE: 9,
  NZ: 7,
  CH: 8,
  SG: 9,
  SE: 9,
  IT: 10,
  AE: 8,
  BE: 9,
  AT: 7,
  NO: 12,
  DK: 10,
  FI: 12,
  IL: 8,
};

export const TOTAL_STORE_COUNT = 251;
export const COUNTRY_COUNT = COUNTRIES.length;

/** ISO 4217 currency per supported country (14 currencies). */
export const COUNTRY_CURRENCIES: Readonly<Record<CountryCode, string>> = {
  ZA: "ZAR",
  US: "USD",
  CA: "CAD",
  FR: "EUR",
  GB: "GBP",
  AU: "AUD",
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
};

export const CURRENCY_SYMBOLS: Readonly<Record<string, string>> = {
  ZAR: "R",
  USD: "$",
  GBP: "£",
  CAD: "CA$",
  AUD: "A$",
  EUR: "€",
  NZD: "NZ$",
  CHF: "CHF ",
  SGD: "S$",
  SEK: "kr ",
  AED: "AED ",
  NOK: "kr ",
  DKK: "kr ",
  ILS: "₪",
};

/** Normalize a country code or public slug (`uk` -> `GB`, case-insensitive). Returns null when unknown. */
export function normalizeCountryCode(value: string | null | undefined): CountryCode | null {
  if (typeof value !== "string") return null;
  const upper = value.trim().toUpperCase();
  if (!upper) return null;
  if (upper === "UK") return "GB";
  return (COUNTRIES as readonly string[]).includes(upper) ? (upper as CountryCode) : null;
}

/** Extra South African retailers served with ?country=ZA (9 total SA stores: 5 core + 4 extra, incl. SPAR SA as za_spar). */
export const ZA_EXTRA_STORES = ["za_spar", "za_takealot", "za_dischem", "za_clicks"] as const;

export const STORE_NAMES: Record<StoreSlug, string> = {
  pnp: "Pick n Pay",
  checkers: "Checkers",
  shoprite: "Shoprite",
  woolworths: "Woolworths",
  makro: "Makro",
};

export const AREAS = [
  {
    slug: "western-cape",
    province: "Western Cape",
    place: "Cape Town",
    suburb: "Claremont",
    woolworthsZone: 10,
    woolworthsExact: true,
    makroPincode: "7700",
  },
  {
    slug: "gauteng",
    province: "Gauteng",
    place: "Johannesburg",
    suburb: "Sandton",
    woolworthsZone: 30,
    woolworthsExact: true,
    makroPincode: "2196",
  },
  {
    slug: "kwazulu-natal",
    province: "KwaZulu-Natal",
    place: "Durban",
    suburb: "Umhlanga",
    woolworthsZone: 60,
    woolworthsExact: true,
    makroPincode: "4320",
  },
  {
    slug: "eastern-cape",
    province: "Eastern Cape",
    place: "Gqeberha",
    suburb: "Walmer",
    woolworthsZone: 10,
    woolworthsExact: false,
    makroPincode: "6001",
  },
  {
    slug: "free-state",
    province: "Free State",
    place: "Bloemfontein",
    suburb: "Brandwag",
    woolworthsZone: 30,
    woolworthsExact: false,
    makroPincode: "9301",
  },
  {
    slug: "limpopo",
    province: "Limpopo",
    place: "Polokwane",
    suburb: "Polokwane Central",
    woolworthsZone: 30,
    woolworthsExact: false,
    makroPincode: "0700",
  },
  {
    slug: "mpumalanga",
    province: "Mpumalanga",
    place: "Mbombela",
    suburb: "Nelspruit",
    woolworthsZone: 30,
    woolworthsExact: false,
    makroPincode: "1200",
  },
  {
    slug: "north-west",
    province: "North West",
    place: "Rustenburg",
    suburb: "Rustenburg Central",
    woolworthsZone: 30,
    woolworthsExact: false,
    makroPincode: "0299",
  },
  {
    slug: "northern-cape",
    province: "Northern Cape",
    place: "Kimberley",
    suburb: "Kimberley Central",
    woolworthsZone: 10,
    woolworthsExact: false,
    makroPincode: "8301",
  },
] as const;

export type AreaInfo = (typeof AREAS)[number];
export type AreaSlug = AreaInfo["slug"];

export const AREA_SLUGS: readonly AreaSlug[] = AREAS.map((area) => area.slug);
export const DEFAULT_AREA: AreaSlug = "western-cape";

export const DELIVERY_FEES_ZAR: Readonly<Record<StoreSlug, number>> = {
  checkers: 35,
  pnp: 35,
  woolworths: 50,
  makro: 90,
  shoprite: 0,
};
