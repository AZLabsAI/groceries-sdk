import {
  DEFAULT_BASE_URL,
  DEFAULT_MAX_RETRIES,
  DEFAULT_RETRY_DELAY_MS,
  DEFAULT_TIMEOUT_MS,
  MAX_BASKET_ITEMS,
  MAX_COMPARE_LIMIT,
  MAX_SEARCH_LIMIT,
  MAX_RETRY_DELAY_MS,
  normalizeCountryCode,
  type StoreSlug,
} from "./constants";
import {
  AzLabsAuthError,
  AzLabsError,
  AzLabsNotFoundError,
  AzLabsRateLimitError,
  AzLabsValidationError,
} from "./errors";
import type {
  ApiErrorBody,
  BarcodeResponse,
  CompareOptions,
  ComparePayloadRequest,
  ComparePayloadResponse,
  CompareResponse,
  CreateWatchlistRequest,
  DeleteWatchlistResponse,
  FreshnessOptions,
  GetProductOptions,
  GroceryClientConfig,
  LookupBarcodeOptions,
  OptimizeBasketRequest,
  OptimizeBasketResponse,
  PriceHistoryOptions,
  PriceHistoryResponse,
  ProductResponse,
  RateLimitInfo,
  ListStoresOptions,
  RequestOptions,
  SearchOptions,
  SearchResponse,
  StoresResponse,
  UpdateWatchlistRequest,
  WatchlistResponse,
  WatchlistsResponse,
  WatchlistTarget,
  WithRateLimit,
} from "./types";

function parseHeaderInt(headers: Headers, name: string): number | null {
  const raw = headers.get(name);
  if (raw === null || raw.trim() === "") return null;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) ? parsed : null;
}

export function parseRateLimitHeaders(headers: Headers): RateLimitInfo {
  const limit = parseHeaderInt(headers, "x-azl-ratelimit-limit");
  const remaining =
    parseHeaderInt(headers, "x-azl-ratelimit-remaining") ??
    parseHeaderInt(headers, "x-azl-quota-remaining");
  const monthlyRemaining = parseHeaderInt(headers, "x-azl-monthly-remaining");
  const monthlyLimit = parseHeaderInt(headers, "x-azl-monthly-limit");
  const monthlyReset = headers.get("x-azl-monthly-reset");
  const refundedRaw = headers.get("x-azl-credits-refunded");
  const creditsRefunded =
    refundedRaw !== null &&
    (refundedRaw.trim() === "1" || refundedRaw.trim().toLowerCase() === "true");
  const creditsCharged = parseHeaderInt(headers, "x-azl-credits-charged");

  return {
    limit,
    remaining,
    monthlyRemaining,
    monthlyLimit,
    monthlyReset: monthlyReset && monthlyReset.trim() ? monthlyReset.trim() : null,
    creditsRefunded,
    creditsCharged,
    creditsReturned: parseHeaderInt(headers, "x-azl-credits-returned") ?? undefined,
    retryAfterSeconds: parseRetryAfterSeconds(headers) ?? undefined,
    creditStatus: headers.get("x-azl-credit-status") ?? undefined,
    refundPending: headers.has("x-azl-refund-pending") ? headers.get("x-azl-refund-pending") === "1" : undefined,
  };
}

function parseRetryAfterSeconds(headers: Headers): number | null {
  const raw = headers.get("retry-after");
  if (!raw) return null;
  const trimmed = raw.trim();
  if (/^\d+$/.test(trimmed)) {
    return Number.parseInt(trimmed, 10);
  }
  const timestamp = Date.parse(trimmed);
  if (!Number.isNaN(timestamp)) {
    return Math.max(0, Math.ceil((timestamp - Date.now()) / 1000));
  }
  return null;
}

function computeBackoffMs(baseDelayMs: number, attempt: number): number {
  if (baseDelayMs <= 0) return 0;
  const exponential = Math.min(baseDelayMs * 2 ** attempt, MAX_RETRY_DELAY_MS);
  const jitter = Math.random() * exponential * 0.25;
  return Math.round(exponential + jitter);
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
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

// Node error codes raised before a connection exists, so the request never reached the server.
const UNSENT_ERROR_CODES = new Set(["ECONNREFUSED", "ENOTFOUND", "EAI_AGAIN", "UND_ERR_CONNECT_TIMEOUT"]);

function wasNeverSent(error: unknown): boolean {
  const cause = (error as { cause?: { code?: string; errors?: { code?: string }[] } } | null)?.cause;
  // Dual-stack connection failures arrive as an AggregateError with one entry per address.
  const failures = cause?.errors?.length ? cause.errors : [cause];
  return failures.every((failure) => UNSENT_ERROR_CODES.has(failure?.code ?? ""));
}

function normalizeCountryParam(country: string | undefined): string | undefined {
  if (country === undefined) return undefined;
  const trimmed = country.trim();
  if (!trimmed) return undefined;
  const normalized = normalizeCountryCode(trimmed);
  return (normalized ?? trimmed).toLowerCase();
}

function checkedInt(key: string, value: number | undefined, min: number, max: number) {
  if (value !== undefined && (!Number.isInteger(value) || value < min || value > max)) {
    throw new AzLabsValidationError(`${key} must be an integer from ${min} to ${max}.`, { code: `invalid_${key}` });
  }
  return value;
}

function priceFilters(options: FreshnessOptions & { requireExact?: boolean }) {
  return {
    require_exact: options.requireExact,
    max_observation_age_days: checkedInt("max_observation_age_days", options.maxObservationAgeDays, 0, 365),
    max_cache_age_seconds: checkedInt("max_cache_age_seconds", options.maxCacheAgeSeconds, 0, 86400),
  };
}

function targetCountry(options: CompareOptions | SearchOptions) {
  const explicit = normalizeCountryParam(options.country);
  return explicit ?? (options.store?.includes(",") || options.store?.startsWith("za_") ? "za" : undefined);
}

function buildQuery(params: Record<string, string | number | boolean | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") {
      search.set(key, String(value));
    }
  }
  const qs = search.toString();
  return qs ? `?${qs}` : "";
}

async function parseResponseBody(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return { raw: text };
  }
}

export class GroceryClient {
  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly maxRetries: number;
  private readonly retryDelayMs: number;
  private readonly explicitRetries: boolean;
  private readonly fetchImpl: typeof globalThis.fetch;

  /** Rate-limit metadata parsed from the most recent HTTP response. */
  public lastRateLimit: RateLimitInfo | null = null;

  constructor(config: GroceryClientConfig) {
    if (!config || typeof config.apiKey !== "string" || config.apiKey.trim().length === 0) {
      throw new AzLabsValidationError(
        "A non-empty apiKey is required. Create a free key at https://azlabs.ai/account.",
        { code: "missing_api_key" },
      );
    }

    const fetchFn = config.fetch ?? globalThis.fetch;
    if (typeof fetchFn !== "function") {
      throw new AzLabsValidationError(
        "No global fetch implementation found. Provide a custom `fetch` option or use Node.js 18+.",
        { code: "missing_fetch" },
      );
    }

    this.apiKey = config.apiKey.trim();
    this.baseUrl = (config.baseUrl ?? DEFAULT_BASE_URL).replace(/\/+$/, "");
    this.timeoutMs =
      typeof config.timeoutMs === "number" && config.timeoutMs > 0
        ? config.timeoutMs
        : DEFAULT_TIMEOUT_MS;
    this.explicitRetries = typeof config.maxRetries === "number" && config.maxRetries >= 0;
    this.maxRetries = this.explicitRetries ? Math.floor(config.maxRetries!) : DEFAULT_MAX_RETRIES;
    this.retryDelayMs =
      typeof config.retryDelayMs === "number" && config.retryDelayMs >= 0
        ? config.retryDelayMs
        : DEFAULT_RETRY_DELAY_MS;
    this.fetchImpl = fetchFn;
  }

  /**
   * Compare available prices for a product across covered retailers in any of 32 countries (`GET /compare`).
   */
  async compare(
    query: string,
    options: CompareOptions = {},
  ): Promise<WithRateLimit<CompareResponse>> {
    const trimmed = query.trim();
    if (!trimmed) {
      throw new AzLabsValidationError('Parameter "query" must be a non-empty string.', {
        code: "missing_query",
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
      store_id: options.storeId,
    });
    return this.request<CompareResponse>("GET", `/compare${qs}`, undefined, options);
  }

  /**
   * Search products at one retailer or all covered retailers across 32 countries (`GET /search`).
   */
  async search(
    query: string,
    options: SearchOptions = {},
  ): Promise<WithRateLimit<SearchResponse>> {
    const trimmed = query.trim();
    if (!trimmed) {
      throw new AzLabsValidationError('Parameter "query" must be a non-empty string.', {
        code: "missing_query",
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
      store_id: options.storeId,
    });
    return this.request<SearchResponse>("GET", `/search${qs}`, undefined, options);
  }

  /**
   * Look up a single product by its retailer-specific `productId` (`GET /products`).
   */
  async getProduct(
    store: StoreSlug | (string & {}),
    id: string,
    options: GetProductOptions = {},
  ): Promise<WithRateLimit<ProductResponse>> {
    const trimmedStore = String(store).trim().toLowerCase();
    const trimmedId = id.trim();
    if (!trimmedStore) {
      throw new AzLabsValidationError('Parameter "store" is required.', {
        code: "invalid_store",
      });
    }
    if (!trimmedId) {
      throw new AzLabsValidationError('Parameter "id" is required.', {
        code: "missing_parameter",
      });
    }
    const qs = buildQuery({
      store: trimmedStore,
      id: trimmedId,
      ...priceFilters(options),
      area: options.area,
      postcode: options.postcode,
      store_id: options.storeId,
      include: options.include,
    });
    return this.request<ProductResponse>("GET", `/products${qs}`, undefined, options);
  }

  /**
   * Look up an EAN-8, UPC-A, EAN-13, or GTIN-14 barcode across retailers (`GET /barcode/{ean}`).
   */
  async lookupBarcode(
    ean: string,
    options: LookupBarcodeOptions = {},
  ): Promise<WithRateLimit<BarcodeResponse>> {
    const trimmed = ean.trim();
    if (!trimmed) {
      throw new AzLabsValidationError('Parameter "ean" must be a non-empty barcode string.', {
        code: "invalid_barcode",
      });
    }
    const qs = buildQuery({ area: options.area, store: options.store, ...priceFilters(options) });
    return this.request<BarcodeResponse>(
      "GET",
      `/barcode/${encodeURIComponent(trimmed)}${qs}`,
      undefined,
      options,
    );
  }

  /**
   * List supported retailers (South Africa by default, or any of 32 countries / 330 stores via `country`), pricing/stock capabilities, and plan coverage (`GET /stores`).
   * Does not consume quota.
   */
  async listStores(options: ListStoresOptions = {}): Promise<WithRateLimit<StoresResponse>> {
    const qs = buildQuery({ country: normalizeCountryParam(options.country) });
    return this.request<StoresResponse>("GET", `/stores${qs}`, undefined, options);
  }

  /**
   * Optimize a multi-item grocery basket or recipe across retailers (`POST /optimize-basket`).
   */
  async optimizeBasket(
    request: OptimizeBasketRequest,
    options: RequestOptions = {},
  ): Promise<WithRateLimit<OptimizeBasketResponse>> {
    if (!request || !Array.isArray(request.items) || request.items.length === 0) {
      throw new AzLabsValidationError(
        'Field "items" must be a non-empty array of 1 to 15 queries.',
        { code: "missing_items" },
      );
    }
    if (request.items.length > MAX_BASKET_ITEMS) {
      throw new AzLabsValidationError(
        `A basket request may include at most ${MAX_BASKET_ITEMS} items.`,
        { code: "too_many_items" },
      );
    }
    const { storeId, requireExact, maxObservationAgeDays, maxCacheAgeSeconds, ...basket } = request;
    const payload = {
      ...basket,
      ...priceFilters({ requireExact, maxObservationAgeDays, maxCacheAgeSeconds }),
      country: normalizeCountryParam(request.country),
      ...(storeId !== undefined ? { store_id: storeId } : {}),
    };
    return this.request<OptimizeBasketResponse>(
      "POST",
      "/optimize-basket",
      payload,
      options,
    );
  }

  /**
   * Normalize and match a caller-supplied multi-store product payload (`POST /compare-payload`).
   */
  async comparePayload(
    request: ComparePayloadRequest,
    options: RequestOptions = {},
  ): Promise<WithRateLimit<ComparePayloadResponse>> {
    if (
      !request ||
      !request.byStore ||
      typeof request.byStore !== "object" ||
      Object.keys(request.byStore).length === 0
    ) {
      throw new AzLabsValidationError(
        'Field "byStore" must be an object containing at least one store product array.',
        { code: "missing_by_store" },
      );
    }
    return this.request<ComparePayloadResponse>(
      "POST",
      "/compare-payload",
      request,
      options,
    );
  }

  /** Dated records from authenticated searches and public basket editions. */
  async getPriceHistory(options: PriceHistoryOptions): Promise<WithRateLimit<PriceHistoryResponse>> {
    const q = options.q?.trim();
    const productId = options.productId?.trim();
    if (Boolean(q) === Boolean(productId) || (q && (q.length < 2 || q.length > 100)) ||
        (productId && productId.length > 256)) {
      throw new AzLabsValidationError("Specify either q (2–100 characters) or an exact productId (up to 256 characters).", {
        code: "invalid_history_filter",
      });
    }
    const qs = buildQuery({
      q, productId, country: normalizeCountryCode(options.country) ?? options.country,
      store: options.store, area: options.area, priceLocation: options.priceLocation,
      size: options.size, from: options.from, to: options.to, limit: options.limit,
    });
    return this.request<PriceHistoryResponse>("GET", `/price-history${qs}`, undefined, options);
  }

  async listWatchlists(options: RequestOptions = {}): Promise<WithRateLimit<WatchlistsResponse>> {
    return this.request<WatchlistsResponse>("GET", "/watchlists", undefined, options);
  }

  async createWatchlist(input: CreateWatchlistRequest, options: RequestOptions = {}): Promise<WithRateLimit<WatchlistResponse>> {
    return this.request<WatchlistResponse>("POST", "/watchlists", input, options);
  }

  /** Omitted fields are preserved. Replacing items removes alerts for dropped products. */
  async updateWatchlist(input: UpdateWatchlistRequest, options: RequestOptions = {}): Promise<WithRateLimit<WatchlistResponse>> {
    return this.request<WatchlistResponse>("PATCH", "/watchlists", input, options);
  }

  /** Delete the selected list, its products and associated alerts. */
  async deleteWatchlist(input: WatchlistTarget, options: RequestOptions = {}): Promise<WithRateLimit<DeleteWatchlistResponse>> {
    return this.request<DeleteWatchlistResponse>("DELETE", "/watchlists", input, options);
  }

  private async request<T extends object>(
    method: "GET" | "POST" | "PATCH" | "DELETE",
    path: string,
    body: unknown,
    { signal: callerSignal, clientSource }: RequestOptions,
  ): Promise<WithRateLimit<T>> {
    const url = `${this.baseUrl}${path}`;
    const headers: Record<string, string> = {
      Authorization: `Bearer ${this.apiKey}`,
      Accept: "application/json",
    };
    // Keep cross-origin browser and web worker preflight requirements unchanged.
    const location = globalThis.location;
    if (!location || new URL(url, location.href).origin === location.origin) {
      headers["X-AZLabs-Client"] =
        clientSource === "cli" || clientSource === "mcp" ? clientSource : "sdk";
    }
    let serializedBody: string | undefined;
    if (body !== undefined) {
      headers["Content-Type"] = "application/json";
      serializedBody = JSON.stringify(body);
    }

    let lastError: unknown;

    // A failed response can follow a committed write. Never replay a watchlist mutation.
    const retries = path === "/watchlists" && method !== "GET" ? 0 : this.maxRetries;
    // Everything except store and watchlist reads spends credits. Unless the caller set
    // maxRetries, replay those only when the failed attempt demonstrably cost nothing.
    const mayReplayCharge =
      this.explicitRetries || path === "/watchlists" || path === "/stores" || path.startsWith("/stores?");
    for (let attempt = 0; attempt <= retries; attempt += 1) {
      if (callerSignal?.aborted) {
        throw new AzLabsError("Request was aborted by caller.", {
          status: 0,
          code: "aborted",
          cause: callerSignal.reason,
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
          signal: controller.signal,
        });

        const rateLimit = parseRateLimitHeaders(response.headers);
        this.lastRateLimit = rateLimit;

        // Headers can arrive long before the body. A custom fetch may return a
        // stream that does not subscribe to the fetch signal itself.
        const payload = await Promise.race([
          parseResponseBody(response),
          new Promise<never>((_, reject) => {
            const signal = controller.signal;
            if (signal.aborted) reject(signal.reason);
            else signal.addEventListener("abort", () => reject(signal.reason), { once: true });
          }),
        ]);
        clearTimeout(timeoutId);
        callerSignal?.removeEventListener("abort", onCallerAbort);

        if (response.ok) {
          if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
            throw new AzLabsError("Unexpected non-object JSON response from AZ Labs API.", {
              status: response.status,
              code: "invalid_response",
              rateLimit,
            });
          }
          return Object.assign({}, payload as T, { rateLimit });
        }

        const errorObj = this.buildHttpError(response, payload, rateLimit);

        // Retry only transient 5xx responses; never retry 4xx (400/401/403/404/429).
        // A missing or non-zero charge header (gateway timeout, pending refund) is not proof of no charge.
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
            cause: err,
          });
        }

        const wrapped = new AzLabsError(
          timedOut
            ? `AZ Labs Grocery API request timed out after ${this.timeoutMs}ms.`
            : err instanceof Error
              ? `Network error calling AZ Labs Grocery API: ${err.message}`
              : "Network error calling AZ Labs Grocery API.",
          {
            status: 0,
            code: timedOut ? "timeout" : "network_error",
            cause: err,
          },
        );

        lastError = wrapped;
        if (attempt < retries && (mayReplayCharge || (!timedOut && wasNeverSent(err)))) {
          await sleep(computeBackoffMs(this.retryDelayMs, attempt), callerSignal);
          continue;
        }
        throw wrapped;
      }
    }

    throw lastError instanceof Error
      ? lastError
      : new AzLabsError("Request failed after retries.", {
          status: 0,
          code: "request_failed",
        });
  }

  private buildHttpError(
    response: Response,
    payload: unknown,
    rateLimit: RateLimitInfo,
  ): AzLabsError {
    const body = (payload && typeof payload === "object" ? payload : {}) as ApiErrorBody;
    const code = body.error?.code ?? `http_${response.status}`;
    const message =
      body.error?.message ??
      `AZ Labs Grocery API returned HTTP ${response.status}${response.statusText ? ` ${response.statusText}` : ""}.`;
    const details = body as Record<string, unknown>;

    if (response.status === 400) {
      return new AzLabsValidationError(message, {
        status: 400,
        code,
        rateLimit,
        details,
      });
    }

    if (response.status === 401 || response.status === 403) {
      return new AzLabsAuthError(message, {
        status: response.status,
        code,
        rateLimit,
        details,
        requiredPlan: body.error?.requiredPlan,
      });
    }

    if (response.status === 404) {
      return new AzLabsNotFoundError(message, {
        status: 404,
        code,
        rateLimit,
        details,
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
        planUrl: body.error?.plan_url ?? body.plan_url,
      });
    }

    return new AzLabsError(message, {
      status: response.status,
      code,
      rateLimit,
      details,
    });
  }
}

export function createGroceryClient(config: GroceryClientConfig): GroceryClient {
  return new GroceryClient(config);
}
