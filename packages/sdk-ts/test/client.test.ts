import { describe, expect, it, vi } from "vitest";
import {
  AzLabsAuthError,
  AzLabsError,
  AzLabsNotFoundError,
  AzLabsRateLimitError,
  AzLabsValidationError,
  COUNTRIES,
  COUNTRY_STORE_COUNTS,
  DEFAULT_BASE_URL,
  GroceryClient,
  TOTAL_STORE_COUNT,
  createGroceryClient,
  normalizeCountryCode,
  parseRateLimitHeaders,
} from "../src";

function jsonResponse(
  body: unknown,
  init: { status?: number; headers?: Record<string, string> } = {},
): Response {
  return new Response(JSON.stringify(body), {
    status: init.status ?? 200,
    headers: {
      "Content-Type": "application/json",
      "X-AZL-RateLimit-Limit": "1000",
      "X-AZL-RateLimit-Remaining": "995",
      "X-AZL-Monthly-Limit": "25000",
      "X-AZL-Monthly-Remaining": "24500",
      "X-AZL-Monthly-Reset": "2026-12-31T23:59:59.000Z",
      ...(init.headers ?? {}),
    },
  });
}

describe("@azlabsai/groceries GroceryClient", () => {
  it("validates apiKey on construction", () => {
    expect(() => createGroceryClient({ apiKey: "" })).toThrow(AzLabsValidationError);
    expect(() => new GroceryClient({ apiKey: "   " })).toThrow(AzLabsValidationError);
  });

  it("skips the client header only for cross-origin browser requests", async () => {
    vi.stubGlobal("location", new URL("https://app.example.test/dashboard"));
    try {
      const fetch = vi.fn<typeof globalThis.fetch>(async () => jsonResponse({}));
      await createGroceryClient({ apiKey: "test", fetch }).listStores();
      await createGroceryClient({ apiKey: "test", fetch, baseUrl: "/api/grocery" }).listStores();
      expect(fetch.mock.calls.map(([, init]) => new Headers(init?.headers).get("X-AZLabs-Client")))
        .toEqual([null, "sdk"]);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("keeps arbitrary caller data out of the client header", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () => jsonResponse({}));
    const client = createGroceryClient({ apiKey: "test", fetch });
    // Untyped JavaScript callers can pass unexpected values.
    await client.listStores({ clientSource: "unexpected" as "cli" });
    expect(new Headers(fetch.mock.calls[0]?.[1]?.headers).get("X-AZLabs-Client")).toBe("sdk");
  });

  it("parses rate-limit and refund headers accurately", () => {
    const headers = new Headers({
      "X-AZL-RateLimit-Limit": "500",
      "X-AZL-RateLimit-Remaining": "499",
      "X-AZL-Monthly-Limit": "10000",
      "X-AZL-Monthly-Remaining": "9990",
      "X-AZL-Monthly-Reset": "2026-12-31T00:00:00Z",
      "X-AZL-Credits-Refunded": "1",
      "X-AZL-Credits-Charged": "0",
    });

    expect(parseRateLimitHeaders(headers)).toEqual({
      limit: 500,
      remaining: 499,
      monthlyLimit: 10000,
      monthlyRemaining: 9990,
      monthlyReset: "2026-12-31T00:00:00Z",
      creditsRefunded: true,
      creditsCharged: 0,
    });
  });

  it("calls GET /compare with query parameters, auth header, and rateLimit metadata", async () => {
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse({
        query: "2L Coke",
        matches: [
          {
            name: "Coca-Cola Original Taste 2L",
            size: "2l",
            offers: [
              {
                store: "checkers",
                storeName: "Checkers",
                productId: "chk-1",
                name: "Coca-Cola Original Taste 2L",
                price: 24.99,
                priceFormatted: "R24.99",
                inStock: true,
                stockState: "in_stock",
                promotions: [],
                url: "https://azlabs.ai/go/abc",
              },
            ],
            cheapestStores: ["checkers"],
            lowestPriceStores: ["checkers"],
            saving: 5.0,
          },
        ],
        unmatched: {},
        errors: {},
        area: "gauteng",
        pricedAt: { checkers: "Checkers Sixty60 Rondebosch (Cape Town)" },
        fetchedAt: "2026-11-30T18:00:00.000Z",
      }),
    );

    const client = createGroceryClient({
      apiKey: "sk-azl-live-test-key",
      fetch: mockFetch,
    });

    const result = await client.compare("2L Coke", {
      area: "gauteng",
      limit: 3,
      include: "barcodes",
      postcode: "2196",
    });

    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [url, init] = mockFetch.mock.calls[0]!;
    expect(url).toBe(
      `${DEFAULT_BASE_URL}/compare?q=2L+Coke&area=gauteng&limit=3&include=barcodes&postcode=2196`,
    );
    expect(init?.method).toBe("GET");
    expect((init?.headers as Record<string, string>).Authorization).toBe(
      "Bearer sk-azl-live-test-key",
    );

    expect(result.query).toBe("2L Coke");
    expect(result.matches).toHaveLength(1);
    expect(result.rateLimit).toEqual({
      limit: 1000,
      remaining: 995,
      monthlyLimit: 25000,
      monthlyRemaining: 24500,
      monthlyReset: "2026-12-31T23:59:59.000Z",
      creditsRefunded: false,
      creditsCharged: null,
    });
    expect(client.lastRateLimit).toEqual(result.rateLimit);
  });

  it("calls GET /search with store filter", async () => {
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse({
        query: "Jungle Oats 1kg",
        stores: ["pnp"],
        products: [
          {
            store: "pnp",
            storeName: "Pick n Pay",
            productId: "208151",
            name: "Jungle Oats 1kg",
            price: 44.99,
            priceFormatted: "R44.99",
            inStock: true,
            promotions: [],
          },
        ],
        errors: {},
      }),
    );

    const client = createGroceryClient({ apiKey: "sk-test", fetch: mockFetch });
    const result = await client.search("Jungle Oats 1kg", {
      store: "pnp",
      area: "western-cape",
      limit: 5,
    });

    const [url] = mockFetch.mock.calls[0]!;
    expect(url).toBe(
      `${DEFAULT_BASE_URL}/search?q=Jungle+Oats+1kg&store=pnp&area=western-cape&limit=5`,
    );
    expect(result.products[0]?.productId).toBe("208151");
  });

  it("calls GET /products and handles 404 as AzLabsNotFoundError", async () => {
    const mockFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        jsonResponse({
          store: "pnp",
          product: {
            store: "pnp",
            storeName: "Pick n Pay",
            productId: "208151",
            name: "Jungle Oats 1kg",
            price: 44.99,
            inStock: true,
            promotions: [],
          },
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse(
          { error: { code: "not_found", message: "Product not listed" } },
          { status: 404 },
        ),
      );

    const client = createGroceryClient({ apiKey: "sk-test", fetch: mockFetch });
    const found = await client.getProduct("pnp", "208151", { include: "barcodes" });
    expect(found.product.name).toBe("Jungle Oats 1kg");
    expect(mockFetch.mock.calls[0]![0]).toBe(
      `${DEFAULT_BASE_URL}/products?store=pnp&id=208151&include=barcodes`,
    );

    await expect(client.getProduct("pnp", "missing")).rejects.toBeInstanceOf(AzLabsNotFoundError);
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it("calls GET /barcode/{ean} and preserves lookup.retailers", async () => {
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse({
        query: "5449000009067",
        barcode: "5449000009067",
        format: "EAN-13",
        found: true,
        matches: [],
        unmatched: {},
        errors: {},
        lookup: {
          seed: {
            source: "retailer_barcode_search",
            store: "woolworths",
            name: "Coca-Cola Original 2L",
          },
          retailers: {
            woolworths: { status: "matched_by_barcode_search", productId: "5449000009067" },
            makro: { status: "unverifiable", note: "Makro publishes no barcodes" },
          },
        },
      }),
    );

    const client = createGroceryClient({ apiKey: "sk-test", fetch: mockFetch });
    const res = await client.lookupBarcode("5449000009067", { area: "kwazulu-natal" });
    expect(mockFetch.mock.calls[0]![0]).toBe(
      `${DEFAULT_BASE_URL}/barcode/5449000009067?area=kwazulu-natal`,
    );
    expect(res.found).toBe(true);
    expect(res.lookup.retailers.makro?.status).toBe("unverifiable");
  });

  it("calls GET /stores", async () => {
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse({
        country: "ZA",
        plan: "pro",
        count: 5,
        retailers: [{ id: "pnp", name: "Pick n Pay", includedInPlan: true }],
      }),
    );

    const client = createGroceryClient({ apiKey: "sk-test", fetch: mockFetch });
    const res = await client.listStores();
    expect(mockFetch.mock.calls[0]![0]).toBe(`${DEFAULT_BASE_URL}/stores`);
    expect(res.count).toBe(5);
    expect(res.plan).toBe("pro");
  });

  it("calls POST /optimize-basket and validates item count", async () => {
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse(
        {
          mode: "live-compute",
          items: [],
          singleStoreOptions: [],
          optimalSplitBasket: {
            itemsFound: 2,
            itemsRequested: 2,
            storesUsed: ["checkers", "pnp"],
            subtotalZar: 89.98,
            deliveryFeesZar: 70,
            totalZar: 159.98,
            savingsVsBestSingleStoreZar: 12.5,
            lineItems: [],
          },
          errors: {},
        },
        { headers: { "X-AZL-Credits-Charged": "2" } },
      ),
    );

    const client = createGroceryClient({ apiKey: "sk-test", fetch: mockFetch });
    const res = await client.optimizeBasket({
      items: ["2L Coke", { query: "Albany Brown Bread 700g", quantity: 2 }],
      area: "gauteng",
      includeDeliveryFees: true,
    });

    const [url, init] = mockFetch.mock.calls[0]!;
    expect(url).toBe(`${DEFAULT_BASE_URL}/optimize-basket`);
    expect(init?.method).toBe("POST");
    expect(JSON.parse(init?.body as string)).toEqual({
      items: ["2L Coke", { query: "Albany Brown Bread 700g", quantity: 2 }],
      area: "gauteng",
      includeDeliveryFees: true,
    });
    expect(res.rateLimit.creditsCharged).toBe(2);

    await expect(client.optimizeBasket({ items: [] })).rejects.toBeInstanceOf(
      AzLabsValidationError,
    );
    await expect(
      client.optimizeBasket({ items: Array.from({ length: 16 }, (_, i) => `item-${i}`) }),
    ).rejects.toBeInstanceOf(AzLabsValidationError);
  });

  it("calls POST /compare-payload", async () => {
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse({
        mode: "byo-payload",
        query: "milk",
        matches: [],
        unmatched: {},
        errors: {},
      }),
    );

    const client = createGroceryClient({ apiKey: "sk-test", fetch: mockFetch });
    const res = await client.comparePayload({
      query: "milk",
      byStore: {
        pnp: [{ name: "Clover Full Cream Milk 2L", price: 38.99 }],
        checkers: [{ name: "Clover Full Cream Milk 2L", price: 36.99 }],
      },
    });

    expect(mockFetch.mock.calls[0]![0]).toBe(`${DEFAULT_BASE_URL}/compare-payload`);
    expect(res.mode).toBe("byo-payload");

    await expect(client.comparePayload({ byStore: {} })).rejects.toBeInstanceOf(
      AzLabsValidationError,
    );
  });

  it("maps 400/401/403/429 to typed errors and NEVER retries them", async () => {
    const cases: Array<{
      status: number;
      body: unknown;
      headers?: Record<string, string>;
      expectedClass: new (...args: never[]) => AzLabsError;
    }> = [
      {
        status: 400,
        body: { error: { code: "invalid_region", message: "Bad area" } },
        expectedClass: AzLabsValidationError,
      },
      {
        status: 401,
        body: { error: { code: "invalid_api_key", message: "Bad key" } },
        expectedClass: AzLabsAuthError,
      },
      {
        status: 403,
        body: { error: { code: "store_requires_plan", message: "Upgrade required" } },
        headers: { "X-AZL-Credits-Refunded": "1" },
        expectedClass: AzLabsAuthError,
      },
      {
        status: 429,
        body: {
          error: {
            code: "daily_limit_reached",
            message: "Quota exhausted",
            resets_at: "2026-12-01T00:00:00Z",
            upgrade_url: "https://azlabs.ai/products/grocery-api#pricing",
          },
        },
        headers: { "Retry-After": "120" },
        expectedClass: AzLabsRateLimitError,
      },
    ];

    for (const c of cases) {
      const mockFetch = vi
        .fn<typeof fetch>()
        .mockResolvedValue(jsonResponse(c.body, { status: c.status, headers: c.headers }));
      const client = createGroceryClient({
        apiKey: "sk-test",
        fetch: mockFetch,
        maxRetries: 3,
        retryDelayMs: 0,
      });

      let caught: unknown;
      try {
        await client.compare("bread");
      } catch (err) {
        caught = err;
      }

      expect(caught).toBeInstanceOf(c.expectedClass);
      expect(mockFetch).toHaveBeenCalledTimes(1);

      if (caught instanceof AzLabsRateLimitError) {
        expect(caught.retryAfterSeconds).toBe(120);
        expect(caught.resetsAt).toBe("2026-12-01T00:00:00Z");
      }
      if (c.status === 403 && caught instanceof AzLabsAuthError) {
        expect(caught.rateLimit?.creditsRefunded).toBe(true);
      }
    }
  });

  it("keeps timeouts and caller cancellation active during body reads", async () => {
    for (const cancel of [true, false]) {
      const controller = new AbortController();
      const fetch = vi.fn(async () => new Response(new ReadableStream({
        start() { if (cancel) setTimeout(() => controller.abort(), 0); },
      })));
      const client = createGroceryClient({ apiKey: "fixture", fetch, timeoutMs: 50, maxRetries: 0 });
      await expect(client.compare("milk", { signal: controller.signal })).rejects.toMatchObject({
        code: cancel ? "aborted" : "timeout",
      });
      expect(fetch).toHaveBeenCalledTimes(1);
    }
  });

  it("retries transient 5xx and network errors up to maxRetries", async () => {
    const mockFetch = vi
      .fn<typeof fetch>()
      .mockRejectedValueOnce(new TypeError("socket hang up"))
      .mockResolvedValueOnce(
        jsonResponse({ error: { code: "upstream_error", message: "Temporary 503" } }, { status: 503 }),
      )
      .mockResolvedValueOnce(
        jsonResponse({ query: "milk", matches: [], unmatched: {}, errors: {} }),
      );

    const client = createGroceryClient({
      apiKey: "sk-test",
      fetch: mockFetch,
      maxRetries: 2,
      retryDelayMs: 0,
    });

    const result = await client.compare("milk");
    expect(result.query).toBe("milk");
    expect(mockFetch).toHaveBeenCalledTimes(3);
    for (const [, init] of mockFetch.mock.calls) {
      expect(new Headers(init?.headers).get("X-AZLabs-Client")).toBe("sdk");
    }
  });

  it("throws after exhausting retries on persistent 500 errors", async () => {
    const mockFetch = vi
      .fn<typeof fetch>()
      .mockImplementation(async () =>
        jsonResponse({ error: { code: "internal", message: "Server down" } }, { status: 500 }),
      );

    const client = createGroceryClient({
      apiKey: "sk-test",
      fetch: mockFetch,
      maxRetries: 2,
      retryDelayMs: 0,
    });

    await expect(client.compare("milk")).rejects.toMatchObject({
      name: "AzLabsError",
      status: 500,
      code: "internal",
    });
    expect(mockFetch).toHaveBeenCalledTimes(3);
  });

  it("aborts immediately without retrying when caller signal is aborted", async () => {
    const controller = new AbortController();
    controller.abort(new Error("user cancelled"));
    const mockFetch = vi.fn<typeof fetch>();

    const client = createGroceryClient({
      apiKey: "sk-test",
      fetch: mockFetch,
      maxRetries: 2,
      retryDelayMs: 0,
    });

    await expect(client.compare("bread", { signal: controller.signal })).rejects.toMatchObject({
      name: "AzLabsError",
      code: "aborted",
    });
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("exposes all 32 countries, 340 total stores, and normalizes UK alias to gb", async () => {
    expect(COUNTRIES).toHaveLength(32);
    const total = Object.values(COUNTRY_STORE_COUNTS).reduce((sum, n) => sum + n, 0);
    expect(total).toBe(340);
    expect(TOTAL_STORE_COUNT).toBe(340);
    expect(normalizeCountryCode("uk")).toBe("GB");
    expect(normalizeCountryCode("NO")).toBe("NO");
    expect(normalizeCountryCode("il")).toBe("IL");
    expect(normalizeCountryCode("zz")).toBeNull();

    const mockFetch = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse({ country: "GB", plan: "pro", count: 10, retailers: [] }),
    );
    const client = createGroceryClient({ apiKey: "sk-test", fetch: mockFetch });
    await client.listStores({ country: "UK" });
    expect(mockFetch.mock.calls[0]![0]).toBe(`${DEFAULT_BASE_URL}/stores?country=gb`);
  });
});
