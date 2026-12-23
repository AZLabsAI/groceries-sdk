import type { AreaSlug, CountryCode, StoreSlug } from "./constants";

export type SearchStoreFilter = StoreSlug | "all" | (string & {});
export type IncludeOption = "barcodes";
export type StockState = "in_stock" | "out_of_stock" | "unknown";
export type BarcodeFormat = "EAN-8" | "EAN-13" | "GTIN-14";
export type PricingBasis = "store" | "zone" | "delivery-area" | string;
export type StockBasis = "store" | "delivery" | "none" | string;

export type RetailerBarcodeStatus =
  | "matched_by_barcode_search"
  | "matched_by_name_verified"
  | "not_found"
  | "unverifiable"
  | "not_in_plan"
  | "not_searched"
  | "error";

export interface RateLimitInfo {
  /** Daily request allowance (`X-AZL-RateLimit-Limit`). */
  limit: number | null;
  /** Requests remaining today (`X-AZL-RateLimit-Remaining`). */
  remaining: number | null;
  /** Requests remaining this month (`X-AZL-Monthly-Remaining`). */
  monthlyRemaining: number | null;
  /** Monthly request allowance (`X-AZL-Monthly-Limit`). */
  monthlyLimit: number | null;
  /** ISO timestamp when the monthly window resets (`X-AZL-Monthly-Reset`). */
  monthlyReset: string | null;
  /** Indicates a confirmed full OR partial refund. Read creditsCharged separately. */
  creditsRefunded: boolean;
  creditsReturned?: number;
  retryAfterSeconds?: number;
  /** Credits charged for this call, when reported (`X-AZL-Credits-Charged`). */
  creditsCharged: number | null;
  creditStatus?: string;
  refundPending?: boolean;
}

export type WithRateLimit<T> = T & {
  rateLimit: RateLimitInfo;
};

export interface ApiErrorBody {
  recovery?: GroceryRecovery;
  error?: {
    code?: string;
    message?: string;
    limit?: number;
    resets_at?: string;
    upgrade_url?: string;
    plan_url?: string;
    account_url?: string;
    plan_upgrade?: Record<string, string>;
    requiredPlan?: string;
  };
  upgrade_url?: string;
  plan_url?: string;
  resets_at?: string;
  limit?: number;
}

export interface Notice {
  code: string;
  message: string;
  requiredPlan?: string;
}

export interface RetailerLocation {
  label: string;
  exact?: boolean;
  pricing?: PricingBasis;
  stock?: StockBasis;
}

export interface UnitPrice {
  value: number;
  per: "100g" | "100ml";
  label: string;
}

export type PriceSourceKind = "catalogue" | "promotion" | "observation" | "sample" | "unknown";
export type RetailerSourceKind = PriceSourceKind | "mixed";
export type CacheStatus = "miss" | "cached" | "stale" | "unknown";

export type LocationStatus = "exact" | "reference" | "unsupported";
export type PriceStatus = "confirmed" | "conditional" | "incomplete";
export interface OfferTerms {
  validFrom?: string;
  validTo?: string;
  minimumQuantity?: number;
  bundlePrice?: number;
  requiresMembership?: boolean;
  conditions?: string[];
}

export interface PriceEvidence {
  /** Preserve this credit and licence information with reused prices. */
  sourceAttribution?: string;
  locationStatus?: LocationStatus;
  offerTerms?: OfferTerms;
  sourceKind?: PriceSourceKind;
  /** Day recorded by the source, independent of retrieval time. */
  observedAt?: string | null;
  /** Retrieval time, which may be much later than the observation. */
  fetchedAt?: string;
  cacheStatus?: CacheStatus;
  cacheAgeSeconds?: number | null;
  /** Actual branch or feed coverage. Takes precedence over retailer-level pricedAt. */
  priceLocation?: string;
}

export interface StoreSelection {
  postcode: string | null;
  applied: Record<string, string>;
  defaultsUsed: Record<string, string>;
}

export interface Product extends PriceEvidence {
  store: StoreSlug | (string & {});
  storeName: string;
  productId: string;
  name: string;
  price: number | null;
  priceFormatted?: string;
  memberPrice?: number | null;
  oldPrice?: number | null;
  oldPriceFormatted?: string | null;
  inStock: boolean;
  stockState?: StockState;
  availabilityNote?: string;
  promotions: string[];
  imageUrl?: string | null;
  url?: string | null;
  retailerUrl?: string;
  /** Older GB and AU responses may supply this instead of observedAt. */
  priceObservedAt?: string | null;
  barcodes?: string[];
  size?: string | null;
  unitPrice?: UnitPrice | null;
}

export type Offer = Product;

export interface CompareMatch {
  name: string;
  size: string | null;
  offers: Offer[];
  /** Lowest price among offers with confirmed stock. */
  cheapestStores: string[];
  /** Lowest price among offers not known to be out of stock (may include unknown-stock retailers). */
  lowestPriceStores: string[];
  saving?: number | null;
  matchedBy?: "barcode" | "name";
  barcodes?: string[];
}

export interface RecoveryAlternatives {
  country: CountryCode;
  currency: string;
  stores: string[];
  products: Product[];
  pricedAt: Record<string, string>;
  locationStatus: Record<string, LocationStatus>;
  /** A limited preview does not change the caller's retailer access. */
  preview?: true;
}

export interface GroceryRecovery {
  reason: "insufficient_catalogue_coverage" | "no_results" | "search_incomplete" | "search_unavailable"
    | "freshness_filtered" | "exact_location_unavailable" | "no_usable_price" | "partial_basket" | (string & {});
  message: string;
  /** Other providers only. Never add these to requested matches, totals or rankings. */
  alternatives?: RecoveryAlternatives;
}

export interface CompareResponse {
  recovery?: GroceryRecovery;
  lastKnownPrices?: Product[];
  currency?: string;
  stores?: string[];
  locationStatus?: Record<string, LocationStatus>;
  country?: CountryCode | (string & {});
  storeSelection?: StoreSelection;
  query: string;
  matches: CompareMatch[];
  unmatched: Record<string, Product[]>;
  errors: Record<string, string>;
  fetchedAt?: string;
  area?: AreaSlug | (string & {});
  region?: string;
  pricedAt?: Record<string, string>;
  locations?: Record<string, RetailerLocation>;
  notices?: Notice[];
}

export interface SearchResponse {
  recovery?: GroceryRecovery;
  lastKnownPrices?: Product[];
  currency?: string;
  locationStatus?: Record<string, LocationStatus>;
  country?: CountryCode | (string & {});
  storeSelection?: StoreSelection;
  query: string;
  stores: string[];
  products: Product[];
  errors: Record<string, string>;
  fetchedAt?: string;
  area?: AreaSlug | (string & {});
  region?: string;
  pricedAt?: Record<string, string>;
  locations?: Record<string, RetailerLocation>;
  notices?: Notice[];
}

export interface ProductResponse {
  recovery?: GroceryRecovery;
  store: StoreSlug | (string & {});
  product: Product;
  notices?: Notice[];
}

export interface BarcodeSeed {
  source: "retailer_barcode_search" | "previous_lookup";
  store?: string;
  name: string;
}

export interface RetailerBarcodeResult {
  status: RetailerBarcodeStatus;
  productId?: string;
  note?: string;
}

export interface BarcodeLookup {
  seed: BarcodeSeed | null;
  retailers: Record<string, RetailerBarcodeResult>;
}

export interface BarcodeResponse extends CompareResponse {
  barcode: string;
  format: BarcodeFormat;
  found: boolean;
  lookup: BarcodeLookup;
}

export interface RetailerStore {
  code: string;
  name: string;
  region: string;
  isDefault?: boolean;
}

export interface RetailerFeatures {
  liveStock: boolean;
  promotions: boolean;
  productImages: boolean;
  aisleInfo: boolean;
  barcodes: "yes" | "branded-only" | "no";
}

export interface CoverageSample {
  distinctProducts: number;
  oldestObservedAt: string | null;
  newestObservedAt: string | null;
  newestObservationAgeDays: number | null;
}

export interface RetailerCoverage {
  readiness: "unchecked" | "stale" | "unavailable" | "limited" | "sampled";
  checkedAt: string | null;
  probe: "milk" | "pantry" | null;
  passedProbes: ("milk" | "pantry")[];
  completeCatalogue: false;
  searchSample: CoverageSample | null;
  feedSamples: Array<CoverageSample & {
    provider: "open-prices" | "yappman";
    fetchedAt: string;
    observationWindowDays: number;
  }>;
}

export interface RetailerInfo {
  coverage?: RetailerCoverage;
  sourceKind?: RetailerSourceKind;
  id: StoreSlug | (string & {});
  pricing: "region" | "default-store";
  pricingNote: string;
  name: string;
  displayName: string;
  country: string;
  currency: string;
  stores: RetailerStore[];
  features: RetailerFeatures;
  includedInPlan?: boolean;
}

export interface StoresResponse {
  currency?: string;
  defaultLocation?: { label: string; postcode: string; region: string };
  sampleQueries?: string[];
  country: CountryCode | (string & {});
  plan: string;
  count: number;
  retailers: RetailerInfo[];
}

export interface BasketItemInput {
  query: string;
  quantity?: number;
}

export interface BasketLineOffer extends PriceEvidence {
  priceStatus?: "confirmed" | "conditional";
  memberPrice?: number | null;
  store: string;
  storeName: string;
  productId: string;
  name: string;
  unitPriceZar: number;
  lineTotalZar: number;
  inStock: boolean;
  stockState?: StockState;
  promotions: string[];
  url?: string | null;
  retailerUrl?: string;
  barcodes?: string[];
}

export interface BasketItemResolution {
  query: string;
  quantity: number;
  matchedName: string | null;
  size: string | null;
  matchedBy?: "barcode" | "name";
  barcodes?: string[];
  bestOffer: BasketLineOffer | null;
  offersByStore: Record<string, BasketLineOffer>;
}

export interface SingleStoreBasketSummary {
  priceStatus?: PriceStatus;
  store: string;
  storeName: string;
  itemsFound: number;
  itemsRequested: number;
  missingItems: string[];
  subtotalZar: number;
  deliveryFeeZar: number;
  totalZar: number;
}

export interface OptimalSplitLineItem {
  query: string;
  quantity: number;
  chosenOffer: BasketLineOffer | null;
}

export interface OptimalSplitBasketSummary {
  priceStatus?: PriceStatus;
  itemsFound: number;
  itemsRequested: number;
  storesUsed: string[];
  subtotalZar: number;
  deliveryFeesZar: number;
  totalZar: number;
  /** Legacy zero can mean no verified comparison. */
  savingsVsBestSingleStoreZar: number;
  verifiedSavingsVsBestSingleStoreZar?: number | null;
  lineItems: OptimalSplitLineItem[];
}

export interface FreshnessOptions {
  maxObservationAgeDays?: number;
  maxCacheAgeSeconds?: number;
}

export interface OptimizeBasketRequest extends FreshnessOptions {
  requireExact?: boolean;
  postcode?: string;
  storeId?: string;
  /** 1 to 15 item queries (plain strings or `{ query, quantity }` objects). */
  items: Array<string | BasketItemInput>;
  area?: AreaSlug;
  /** ISO country (32 supported): ZA (default), US, CA, FR, GB (or UK), AU, DE, NL, ES, IE, NZ, CH, SG, SE, IT, AE, BE, AT, NO, DK, FI, IL, CZ, PL, HU, RU, JP, TW, HK, TH, PH, MX. */
  country?: CountryCode | (string & {});
  include?: IncludeOption;
  includeDeliveryFees?: boolean;
  /** Optional caller-supplied catalogues keyed by item query -> store slug -> products (BYO-payload mode). */
  byStoreByItem?: Record<string, Record<string, Partial<Product>[]>>;
}

export interface OptimizeBasketResponse {
  recovery?: GroceryRecovery;
  /** Amounts including those with the legacy Zar suffix use this ISO currency. */
  currency?: string;
  locationStatus?: Record<string, LocationStatus>;
  country?: CountryCode | (string & {});
  storeSelection?: StoreSelection;
  mode: "live-compute" | "byo-payload";
  items: BasketItemResolution[];
  singleStoreOptions: SingleStoreBasketSummary[];
  optimalSplitBasket: OptimalSplitBasketSummary;
  area?: AreaSlug | (string & {});
  region?: string;
  pricedAt?: Record<string, string>;
  locations?: Record<string, RetailerLocation>;
  errors: Record<string, string>;
  fetchedAt?: string;
  notices?: Notice[];
}

export interface ComparePayloadRequest {
  /** Map of retailer slug to product arrays fetched on the caller's device. */
  byStore: Record<string, Array<Partial<Product> & { name: string }>>;
  query?: string;
  area?: AreaSlug;
  include?: IncludeOption;
}

export interface ComparePayloadResponse extends CompareResponse {
  mode?: "byo-payload";
}

export interface RequestOptions {
  signal?: AbortSignal;
  /** First-party wrappers set this per request so a shared client keeps its SDK identity. */
  clientSource?: "cli" | "mcp";
}

export type PriceHistoryOptions = RequestOptions & {
  country?: CountryCode | (string & {});
  /** Comma-separated retailer IDs. Defaults to the retailers in your plan. */
  store?: string;
  area?: AreaSlug;
  size?: string;
  priceLocation?: string;
  /** Inclusive YYYY-MM-DD range. Defaults to 90 days, up to 366. */
  from?: string;
  to?: string;
  limit?: number;
} & ({ q: string; productId?: never } | { productId: string; q?: never });

export interface PriceHistoryPoint {
  country: CountryCode;
  currency: string;
  area: string | null;
  priceLocation: string;
  store: string;
  productId: string;
  name: string;
  size: string | null;
  price: number;
  memberPrice: number | null;
  oldPrice: number | null;
  promotions: string[];
  stockState: StockState;
  sourceKind: "catalogue" | "promotion" | "observation";
  observedAt: string | null;
  fetchedAt: string;
  /** Source day, falling back to the UTC retrieval day when observedAt is null. */
  date: string;
  origin: "basket" | "adapter";
  basketItemId: string | null;
}

export interface PriceHistoryResponse {
  country: CountryCode;
  currency: string;
  stores: string[];
  from: string;
  to: string;
  truncated: boolean;
  points: PriceHistoryPoint[];
}

/** Exact product recorded by this account. The server verifies eligibility. */
export interface WatchSelection {
  store: string;
  productId: string;
  country?: CountryCode;
  area?: AreaSlug;
  size?: string;
  priceLocation?: string;
}

export interface WatchlistItem extends Required<Omit<WatchSelection, "area">> {
  id: string;
  name: string;
  area: string;
  createdAt: string;
  nextCheckAt: string;
  lastCheckedAt: string | null;
}

export interface WatchSettings {
  name: string;
  enabled: boolean;
  intervalHours: 6 | 12 | 24;
  priceDrop: boolean;
  dropPercent: number;
  promotion: boolean;
  restock: boolean;
  webhookEnabled: boolean;
}

export interface GroceryWatchlist extends WatchSettings {
  id: string;
  items: WatchlistItem[];
  createdAt: string;
  updatedAt: string;
}

export interface WatchlistsResponse {
  watchlists: GroceryWatchlist[];
  monitoringEnabled: boolean;
  webhookOrigin: string | null;
  webhookRevision: string | null;
  limits: { lists: number; itemsPerList: number; intervals: number[]; checksPerDay: number };
}

export interface WatchlistTarget {
  id: string;
  /** Use the list's updatedAt to reject stale edits. */
  expectedUpdatedAt?: string;
}

interface WatchlistChanges extends Partial<WatchSettings> {
  /** Omit to preserve the current items. An array replaces the entire list. */
  items?: WatchSelection[];
  /** Required only when opting in to delivery to the verified webhook origin. */
  webhookRevision?: string;
}

export type CreateWatchlistRequest = WatchlistChanges & { name: string };
export type UpdateWatchlistRequest = WatchlistChanges & WatchlistTarget;
export type WatchlistResponse = { watchlist: GroceryWatchlist };
export type DeleteWatchlistResponse = { deleted: true };

export interface ListStoresOptions extends RequestOptions {
  /** ISO country (32 supported): ZA (default), US, CA, FR, GB (or UK), AU, DE, NL, ES, IE, NZ, CH, SG, SE, IT, AE, BE, AT, NO, DK, FI, IL, CZ, PL, HU, RU, JP, TW, HK, TH, PH, MX. */
  country?: CountryCode | (string & {});
}

export interface CompareOptions extends RequestOptions, FreshnessOptions {
  /** Set false to omit alternatives and historical prices without changing billing. */
  recovery?: boolean;
  requireExact?: boolean;
  area?: AreaSlug;
  /** ISO country (32 supported): ZA (default), US, CA, FR, GB (or UK), AU, DE, NL, ES, IE, NZ, CH, SG, SE, IT, AE, BE, AT, NO, DK, FI, IL, CZ, PL, HU, RU, JP, TW, HK, TH, PH, MX. */
  country?: CountryCode | (string & {});
  /** Comma-separated retailer ids when a country is set (for example "za_spar" or "fr_leclerc"). */
  store?: string;
  limit?: number;
  include?: IncludeOption;
  /** Optional postcode: four digits in South Africa, local postcode for other markets. */
  postcode?: string;
  /** Optional retailer store identifier override (paid plans). */
  storeId?: string;
}

export interface SearchOptions extends RequestOptions, FreshnessOptions {
  recovery?: boolean;
  requireExact?: boolean;
  store?: SearchStoreFilter;
  area?: AreaSlug;
  /** ISO country (32 supported): ZA (default), US, CA, FR, GB (or UK), AU, DE, NL, ES, IE, NZ, CH, SG, SE, IT, AE, BE, AT, NO, DK, FI, IL, CZ, PL, HU, RU, JP, TW, HK, TH, PH, MX. */
  country?: CountryCode | (string & {});
  limit?: number;
  include?: IncludeOption;
  postcode?: string;
  storeId?: string;
}

export interface GetProductOptions extends RequestOptions, FreshnessOptions {
  requireExact?: boolean;
  area?: AreaSlug;
  postcode?: string;
  storeId?: string;
  include?: IncludeOption;
}

export interface LookupBarcodeOptions extends RequestOptions, FreshnessOptions {
  store?: string;
  area?: AreaSlug;
}

export interface GroceryClientConfig {
  /** Your AZ Labs Grocery Data API key (`sk-azl-live-...`). Get a free key at https://azlabs.ai/account. */
  apiKey: string;
  /** Override base URL (defaults to `https://azlabs.ai/api/v1/grocery`). */
  baseUrl?: string;
  /** Per-attempt request timeout in milliseconds (defaults to 45000; the server can take 20s). */
  timeoutMs?: number;
  /**
   * Maximum retries for transient 5xx/network errors (defaults to 2). Never retries 4xx.
   * When omitted, requests that spend credits are retried only if the failed attempt was not charged.
   * Setting a value opts in to retrying timeouts and other ambiguous failures, each of which may be charged.
   */
  maxRetries?: number;
  /** Initial retry backoff delay in milliseconds (defaults to 300). */
  retryDelayMs?: number;
  /** Optional custom fetch implementation (defaults to global `fetch`). */
  fetch?: typeof globalThis.fetch;
}
