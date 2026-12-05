export const DEFAULT_BASE_URL = "https://azlabs.ai/api/v1/grocery";
export const DEFAULT_TIMEOUT_MS = 15_000;
export const DEFAULT_MAX_RETRIES = 2;
export const DEFAULT_RETRY_DELAY_MS = 300;
export const MAX_RETRY_DELAY_MS = 8_000;
export const MAX_BASKET_ITEMS = 15;

export const ALL_STORES = ["pnp", "checkers", "shoprite", "woolworths", "makro"] as const;
export type StoreSlug = (typeof ALL_STORES)[number];

export const COUNTRIES = ["ZA", "US", "CA", "FR", "GB", "AU"] as const;
export type CountryCode = (typeof COUNTRIES)[number];

/** Extra South African retailers served with ?country=ZA (SPAR SA is za_spar). */
export const ZA_EXTRA_STORES = ["za_spar", "za_takealot", "za_dischem", "za_faithfultonature", "za_wellnesswarehouse"] as const;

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
