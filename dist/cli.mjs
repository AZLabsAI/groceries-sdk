#!/usr/bin/env node

// src/constants.ts
var DEFAULT_BASE_URL = "https://azlabs.ai/api/v1/grocery";
var DEFAULT_TIMEOUT_MS = 15e3;
var DEFAULT_MAX_RETRIES = 2;
var DEFAULT_RETRY_DELAY_MS = 300;
var MAX_RETRY_DELAY_MS = 8e3;
var MAX_BASKET_ITEMS = 15;
var ALL_STORES = ["pnp", "checkers", "shoprite", "woolworths", "makro"];
var COUNTRIES = ["ZA", "US", "CA", "FR", "GB", "AU"];
var ZA_EXTRA_STORES = ["za_spar", "za_takealot", "za_dischem", "za_faithfultonature", "za_wellnesswarehouse"];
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

// src/errors.ts
var AzLabsError = class extends Error {
  status;
  code;
  rateLimit;
  details;
  constructor(message, options) {
    super(message, options.cause !== void 0 ? { cause: options.cause } : void 0);
    this.name = "AzLabsError";
    this.status = options.status;
    this.code = options.code;
    this.rateLimit = options.rateLimit;
    this.details = options.details;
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
    creditsCharged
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
    this.maxRetries = typeof config.maxRetries === "number" && config.maxRetries >= 0 ? Math.floor(config.maxRetries) : DEFAULT_MAX_RETRIES;
    this.retryDelayMs = typeof config.retryDelayMs === "number" && config.retryDelayMs >= 0 ? config.retryDelayMs : DEFAULT_RETRY_DELAY_MS;
    this.fetchImpl = fetchFn;
  }
  /**
   * Compare current prices for a product across covered South African retailers (`GET /compare`).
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
      country: options.country?.toLowerCase(),
      store: options.store,
      limit: options.limit,
      include: options.include,
      postcode: options.postcode,
      store_id: options.storeId
    });
    return this.request("GET", `/compare${qs}`, void 0, options.signal);
  }
  /**
   * Search products at one retailer or all covered retailers (`GET /search`).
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
      country: options.country?.toLowerCase(),
      limit: options.limit,
      include: options.include,
      postcode: options.postcode,
      store_id: options.storeId
    });
    return this.request("GET", `/search${qs}`, void 0, options.signal);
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
      include: options.include
    });
    return this.request("GET", `/products${qs}`, void 0, options.signal);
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
    const qs = buildQuery({ area: options.area });
    return this.request(
      "GET",
      `/barcode/${encodeURIComponent(trimmed)}${qs}`,
      void 0,
      options.signal
    );
  }
  /**
   * List supported retailers (South Africa by default, or any of 6 countries via `country`), pricing/stock capabilities, and plan coverage (`GET /stores`).
   * Does not consume quota.
   */
  async listStores(options = {}) {
    const qs = buildQuery({ country: options.country?.toLowerCase() });
    return this.request("GET", `/stores${qs}`, void 0, options.signal);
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
    return this.request(
      "POST",
      "/optimize-basket",
      request,
      options.signal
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
      options.signal
    );
  }
  async request(method, path, body, callerSignal) {
    const url = `${this.baseUrl}${path}`;
    const headers = {
      Authorization: `Bearer ${this.apiKey}`,
      Accept: "application/json"
    };
    let serializedBody;
    if (body !== void 0) {
      headers["Content-Type"] = "application/json";
      serializedBody = JSON.stringify(body);
    }
    let lastError;
    for (let attempt = 0; attempt <= this.maxRetries; attempt += 1) {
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
        clearTimeout(timeoutId);
        callerSignal?.removeEventListener("abort", onCallerAbort);
        const rateLimit = parseRateLimitHeaders(response.headers);
        this.lastRateLimit = rateLimit;
        const payload = await parseResponseBody(response);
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
        if (response.status >= 500 && attempt < this.maxRetries) {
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
        if (attempt < this.maxRetries) {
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
        retryAfterSeconds: parseRetryAfterSeconds(response.headers),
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

// src/cli.ts
var CLI_NAME = "azlabs-groceries";
var CLI_VERSION = "1.0.0";
var DASHBOARD_URL = "https://azlabs.ai/account";
var COMMANDS = ["compare", "search", "barcode", "basket", "product", "stores", "openapi"];
var UsageError = class extends Error {
  constructor(message) {
    super(message);
    this.name = "UsageError";
  }
};
var VALUE_FLAGS = {
  "--area": "area",
  "--country": "country",
  "--retailers": "retailers",
  "--limit": "limit",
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
AZ Labs Groceries CLI: live supermarket prices, basket optimization and barcode matching across 109 stores in 6 countries (ZA incl. SPAR SA, US, CA, FR, GB, AU).

Usage:
  ${CLI_NAME} <command> [arguments] [options]

Commands:
  compare <query>                  Compare one product across retailers
  search <query>                   Search products at one or all retailers
  barcode <ean>                    Look up an EAN-8, UPC-A, EAN-13 or GTIN-14 barcode
  basket <item1> [item2 ...]       Optimize a basket (max ${MAX_BASKET_ITEMS} items, "2x Milk 2L" sets quantity)
  product <retailer> <id>          Fetch one product by its retailer product id
  stores                           List retailers and plan coverage (no quota cost)
  openapi                          Show the live OpenAPI 3.1 spec summary (no API key needed)

Options:
  --country <code>                 Country: ${COUNTRIES.join(", ")} (default: ZA; ZA includes SPAR as za_spar)
  --area <slug>                    South Africa only. Province (default: western-cape). One of:
                                   ${AREA_SLUGS.join(", ")}
  --retailers <a,b,...>            Limit to retailers (ZA ids; other countries: see "stores --country XX"): ${ALL_STORES.join(", ")}, ${ZA_EXTRA_STORES.join(", ")}
                                   (compare, search)
  --limit <n>                      Max results per retailer (compare, search)
  --delivery                       Include delivery fees (basket)
  --json                           Print raw JSON instead of formatted text
  --api-key <key>                  API key (default: $GROCERY_API_KEY, $AZLABS_GROCERY_API_KEY or $AZLABS_API_KEY)
  --base-url <url>                 Override API base URL (default: ${DEFAULT_BASE_URL})
  -h, --help                       Show this help
  -v, --version                    Show version

Notes:
  --area is accepted by "product" and "stores" for consistency but the API does not use it there.
  "search" with several --retailers makes one request per retailer.

Examples:
  export AZLABS_API_KEY=sk-azl-live-...
  ${CLI_NAME} compare "2L Coke" --area gauteng
  ${CLI_NAME} compare "milk 1L" --country FR
  ${CLI_NAME} search "bread" --country ZA --retailers za_spar
  ${CLI_NAME} search "full cream milk" --retailers pnp,checkers --limit 3
  ${CLI_NAME} barcode 5449000009067
  ${CLI_NAME} basket "Clover Milk 2L" "2x Albany Brown Bread 700g" --delivery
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
  const code = value.trim().toUpperCase();
  if (!COUNTRIES.includes(code)) {
    throw new UsageError(`Invalid --country "${value}". Valid countries: ${COUNTRIES.join(", ")}.`);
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
function zar(value) {
  return typeof value === "number" && Number.isFinite(value) ? `R${value.toFixed(2)}` : "n/a";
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
function productLine(p, indent = "  ") {
  const bits = [`${indent}${pad(p.storeName || p.store, 12)} ${pad(zar(p.price), 9)} ${stockLabel(p)}`];
  if (typeof p.memberPrice === "number") bits.push(`member ${zar(p.memberPrice)}`);
  if (p.unitPrice?.label) bits.push(p.unitPrice.label);
  if (p.promotions?.length) bits.push(`promo: ${p.promotions.join("; ")}`);
  return bits.join("  ");
}
function rateLimitLine(rl) {
  if (!rl) return null;
  const parts = [];
  if (rl.remaining !== null) parts.push(`${rl.remaining}${rl.limit !== null ? `/${rl.limit}` : ""} left today`);
  if (rl.monthlyRemaining !== null) {
    parts.push(`${rl.monthlyRemaining}${rl.monthlyLimit !== null ? `/${rl.monthlyLimit}` : ""} left this month`);
  }
  if (rl.creditsRefunded) parts.push("credits refunded");
  return parts.length ? `Quota: ${parts.join(", ")}` : null;
}
function footer(res) {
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
  if (res.area || quota) lines.push("");
  if (res.area) lines.push(`Area: ${res.area}`);
  if (quota) lines.push(quota);
  return lines;
}
function formatMatches(matches) {
  const lines = [];
  if (matches.length === 0) {
    lines.push("No matching products found at more than one retailer.");
    return lines;
  }
  for (const m of matches) {
    lines.push(`${m.name}${m.size ? ` (${m.size})` : ""}`);
    const cheapest = new Set(m.cheapestStores);
    for (const offer of m.offers) {
      lines.push(productLine(offer, cheapest.has(offer.store) ? "* " : "  "));
    }
    if (m.cheapestStores.length) lines.push(`  Cheapest in stock: ${m.cheapestStores.join(", ")}`);
    if (m.lowestPriceStores.length) lines.push(`  Lowest price: ${m.lowestPriceStores.join(", ")}`);
    if (typeof m.saving === "number") lines.push(`  Saving: ${zar(m.saving)}`);
    lines.push("");
  }
  lines.pop();
  return lines;
}
function formatCompare(res) {
  const lines = [`Compare: ${res.query}`, "", ...formatMatches(res.matches)];
  const unmatched = Object.entries(res.unmatched ?? {}).filter(([, items]) => items.length > 0);
  if (unmatched.length) {
    lines.push("", "Only at one retailer:");
    for (const [, items] of unmatched) {
      for (const p of items.slice(0, 3)) lines.push(`${productLine(p)}  ${p.name}`);
    }
  }
  lines.push(...footer(res));
  return `${lines.join("\n")}
`;
}
function formatSearch(res) {
  const lines = [`Search: ${res.query} (${res.stores.join(", ") || "no retailers"})`, ""];
  if (res.products.length === 0) lines.push("No products found.");
  for (const p of res.products) {
    lines.push(`${productLine(p, "")}  ${p.name}${p.size ? ` (${p.size})` : ""}  [${p.productId}]`);
  }
  lines.push(...footer(res));
  return `${lines.join("\n")}
`;
}
function formatBarcode(res) {
  const lines = [`Barcode: ${res.barcode} (${res.format})  found: ${res.found ? "yes" : "no"}`, ""];
  if (res.found) lines.push(...formatMatches(res.matches), "");
  lines.push("Per retailer:");
  for (const [store, r] of Object.entries(res.lookup?.retailers ?? {})) {
    lines.push(`  ${pad(store, 12)} ${r.status}${r.productId ? `  [${r.productId}]` : ""}${r.note ? `  ${r.note}` : ""}`);
  }
  lines.push(...footer(res));
  return `${lines.join("\n")}
`;
}
function basketOfferLine(o) {
  return `${pad(o.storeName || o.store, 12)} ${pad(zar(o.lineTotalZar), 9)} (${zar(o.unitPriceZar)} each)  ${o.name}`;
}
function formatBasket(res) {
  const lines = ["Basket", ""];
  for (const item of res.items) {
    lines.push(`${item.quantity}x ${item.query}${item.matchedName ? ` -> ${item.matchedName}` : " -> no match"}`);
    if (item.bestOffer) lines.push(`    best: ${basketOfferLine(item.bestOffer)}`);
  }
  lines.push("", "Single-store totals:");
  for (const s of res.singleStoreOptions) {
    const missing = s.missingItems.length ? `  missing: ${s.missingItems.join(", ")}` : "";
    lines.push(
      `  ${pad(s.storeName || s.store, 12)} ${pad(zar(s.totalZar), 10)} ${s.itemsFound}/${s.itemsRequested} items${s.deliveryFeeZar ? `  incl. delivery ${zar(s.deliveryFeeZar)}` : ""}${missing}`
    );
  }
  const split = res.optimalSplitBasket;
  lines.push("", `Optimal split: ${zar(split.totalZar)} across ${split.storesUsed.join(", ") || "no stores"}`);
  lines.push(`  items ${split.itemsFound}/${split.itemsRequested}, subtotal ${zar(split.subtotalZar)}, delivery ${zar(split.deliveryFeesZar)}`);
  lines.push(`  saving vs best single store: ${zar(split.savingsVsBestSingleStoreZar)}`);
  for (const li of split.lineItems) {
    lines.push(li.chosenOffer ? `    ${li.quantity}x ${basketOfferLine(li.chosenOffer)}` : `    ${li.quantity}x ${li.query}  not found`);
  }
  lines.push(...footer(res));
  return `${lines.join("\n")}
`;
}
function formatProduct(res) {
  const p = res.product;
  const lines = [
    p.name,
    `  Retailer:  ${p.storeName || p.store}`,
    `  Product id: ${p.productId}`,
    `  Price:     ${zar(p.price)}${typeof p.memberPrice === "number" ? ` (member ${zar(p.memberPrice)})` : ""}`,
    `  Stock:     ${stockLabel(p)}`
  ];
  if (p.size) lines.push(`  Size:      ${p.size}`);
  if (p.unitPrice?.label) lines.push(`  Unit price: ${p.unitPrice.label}`);
  if (p.promotions?.length) lines.push(`  Promos:    ${p.promotions.join("; ")}`);
  if (p.barcodes?.length) lines.push(`  Barcodes:  ${p.barcodes.join(", ")}`);
  const link = p.url ?? p.retailerUrl;
  if (link) lines.push(`  Link:      ${link}`);
  lines.push(...footer(res));
  return `${lines.join("\n")}
`;
}
function formatStores(res) {
  const lines = [`Retailers (${res.country}, plan: ${res.plan})`, ""];
  for (const r of res.retailers) {
    const f = r.features;
    const flags = [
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
    env: process.env
  };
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
      io.stderr(json({ error: { code: err.code, message: err.message, status: err.status } }));
      return 1;
    }
    const lines = [`Error${err.code ? ` [${err.code}]` : ""}: ${err.message}`];
    if (err instanceof AzLabsAuthError) {
      lines.push(`Check your API key at ${DASHBOARD_URL}`);
      if (err.requiredPlan) lines.push(`Required plan: ${err.requiredPlan}`);
    }
    if (err instanceof AzLabsRateLimitError) {
      if (err.retryAfterSeconds !== null && err.retryAfterSeconds !== void 0) {
        lines.push(`Retry after ${err.retryAfterSeconds}s`);
      }
      if (err.upgradeUrl) lines.push(`Upgrade: ${err.upgradeUrl}`);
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
    res = await fetchFn(url, { headers: { Accept: "application/json" } });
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
    const country = parseCountry(args.country);
    const emit = (value, formatted) => io.stdout(args.json ? json(value) : formatted());
    if (command === "openapi") {
      const { url, text, doc } = await fetchOpenApi(baseUrl, io);
      io.stdout(args.json ? `${JSON.stringify(JSON.parse(text), null, 2)}
` : formatOpenApi(doc, url));
      return 0;
    }
    const retailers = parseRetailers(args.retailers, country);
    const limit = parseLimit(args.limit);
    let query = "";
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
      case "compare": {
        const needsServerFilter = Boolean(country) || Boolean(retailers?.some((slug) => slug.startsWith("za_")));
        let res = await client.compare(query, {
          area,
          limit,
          ...country ? { country } : {},
          ...needsServerFilter && retailers ? { store: retailers.join(",") } : {}
        });
        if (retailers && !needsServerFilter) res = filterCompareByRetailers(res, retailers);
        emit(res, () => formatCompare(res));
        return 0;
      }
      case "search": {
        let res;
        if (retailers && retailers.length > 1) {
          const parts = await Promise.all(retailers.map((store) => client.search(query, { store, area, limit, ...country ? { country } : {} })));
          const first = parts[0];
          res = {
            ...first,
            stores: parts.flatMap((p) => p.stores),
            products: parts.flatMap((p) => p.products),
            errors: Object.assign({}, ...parts.map((p) => p.errors)),
            notices: parts.flatMap((p) => p.notices ?? []),
            rateLimit: parts[parts.length - 1].rateLimit
          };
        } else {
          res = await client.search(query, { store: retailers?.[0] ?? "all", area, limit, ...country ? { country } : {} });
        }
        emit(res, () => formatSearch(res));
        return 0;
      }
      case "barcode": {
        const res = await client.lookupBarcode(query, { area });
        emit(res, () => formatBarcode(res));
        return 0;
      }
      case "basket": {
        const res = await client.optimizeBasket({
          items: args.positionals.map(parseBasketItem),
          ...area ? { area } : {},
          ...country ? { country: country.toLowerCase() } : {},
          ...args.delivery ? { includeDeliveryFees: true } : {}
        });
        emit(res, () => formatBasket(res));
        return 0;
      }
      case "product": {
        const res = await client.getProduct(args.positionals[0], args.positionals.slice(1).join(" "));
        emit(res, () => formatProduct(res));
        return 0;
      }
      case "stores": {
        const res = await client.listStores(country ? { country } : {});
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