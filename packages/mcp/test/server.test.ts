import http from "node:http";
import { existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { GroceryClient } from "@azlabsai/groceries";
import { createGroceriesMcpServer } from "../src/server";

const __dirname = dirname(fileURLToPath(import.meta.url));
const CLI_DIST_PATH = resolve(__dirname, "../dist/cli.js");

function mockResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      "X-AZL-RateLimit-Limit": "1000",
      "X-AZL-RateLimit-Remaining": "999",
      "X-AZL-Monthly-Remaining": "24999",
    },
  });
}

function getTextContent(result: Record<string, unknown>): string {
  const content = result.content as Array<{ type: string; text?: string }> | undefined;
  return content?.[0]?.text ?? "";
}

describe("@azlabsai/groceries-mcp server", () => {
  it("registers all 10 tools and 2 resources and executes mocked tool calls cleanly", async () => {
    const mockFetch = vi.fn<typeof fetch>(async (input) => {
      const url = new URL(String(input));
      if (url.pathname.endsWith("/price-history")) {
        return mockResponse({ country: "ZA", currency: "ZAR", stores: ["pnp"], from: "2026-01-01", to: "2026-01-31", points: [], truncated: false });
      }
      if (url.pathname.endsWith("/compare")) {
        return mockResponse({
          query: url.searchParams.get("q") ?? "",
          area: url.searchParams.get("area") ?? "western-cape",
          pricedAt: { pnp: "Pick n Pay Claremont (Cape Town)" },
          storeSelection: { postcode: "7708", applied: { pnp: "Claremont" }, defaultsUsed: { checkers: "Rondebosch" } },
          matches: [
            {
              name: "Coca-Cola 2L",
              size: "2l",
              cheapestStores: ["pnp"],
              lowestPriceStores: ["pnp"],
              saving: 4.0,
              offers: [
                {
                  store: "pnp",
                  storeName: "Pick n Pay",
                  productId: "pnp-coke-2l",
                  sourceKind: "promotion", cacheStatus: "stale", cacheAgeSeconds: 500,
                  priceLocation: "Western Cape feed",
                  name: "Coca-Cola 2L",
                  price: 25.99,
                  priceFormatted: "R25.99",
                  inStock: true,
                  stockState: "in_stock",
                  promotions: [],
                  url: "https://azlabs.ai/go/coke",
                },
              ],
            },
          ],
          unmatched: {},
          errors: {},
          fetchedAt: "2026-11-30T18:00:00.000Z",
        });
      }
      if (url.pathname.endsWith("/search")) {
        return mockResponse({
          query: url.searchParams.get("q") ?? "",
          stores: ["checkers"],
          products: [
            {
              store: "checkers",
              storeName: "Checkers",
              productId: "chk-101",
              sourceKind: "observation", observedAt: "2026-02-12", fetchedAt: "2026-12-12T00:00:00Z",
              name: "Jungle Oats 1kg",
              price: 42.99,
              inStock: true,
              promotions: [],
              url: "https://azlabs.ai/go/oats",
            },
          ],
          errors: {},
        });
      }
      if (url.pathname.includes("/barcode/")) {
        return mockResponse({
          query: "5449000009067",
          barcode: "5449000009067",
          format: "EAN-13",
          found: true,
          matches: [],
          unmatched: {},
          errors: {},
          lookup: {
            seed: { source: "retailer_barcode_search", store: "woolworths", name: "Coca-Cola 2L" },
            retailers: {
              woolworths: { status: "matched_by_barcode_search", productId: "5449000009067" },
              makro: { status: "unverifiable" },
            },
          },
        });
      }
      if (url.pathname.endsWith("/optimize-basket")) {
        return mockResponse({
          mode: "live-compute",
          area: "gauteng",
          items: [],
          singleStoreOptions: [
            {
              store: "checkers",
              storeName: "Checkers",
              itemsFound: 2,
              itemsRequested: 2,
              missingItems: [],
              subtotalZar: 70.0,
              deliveryFeeZar: 35.0,
              totalZar: 105.0,
            },
          ],
          optimalSplitBasket: {
            itemsFound: 2,
            itemsRequested: 2,
            storesUsed: ["checkers"],
            subtotalZar: 70.0,
            deliveryFeesZar: 35.0,
            totalZar: 105.0,
            savingsVsBestSingleStoreZar: 0,
            lineItems: [],
          },
          errors: {},
        });
      }
      if (url.pathname.endsWith("/products")) {
        return mockResponse({
          store: "pnp",
          product: {
            store: "pnp",
            storeName: "Pick n Pay",
            productId: "208151",
            name: "Jungle Oats 1kg",
            price: 44.99,
            inStock: true,
            promotions: [],
            url: "https://azlabs.ai/go/pnp-oats",
          },
        });
      }
      if (url.pathname.endsWith("/stores")) {
        return mockResponse({
          country: "ZA",
          plan: "pro",
          count: 5,
          retailers: [
            {
              id: "pnp",
              name: "Pick n Pay",
              displayName: "Pick n Pay South Africa",
              country: "ZA",
              currency: "ZAR",
              pricing: "default-store",
              pricingNote: "Pick n Pay Claremont",
              stores: [],
              includedInPlan: true,
              features: {
                liveStock: true,
                promotions: true,
                productImages: true,
                aisleInfo: false,
                barcodes: "yes",
              },
            },
          ],
        });
      }
      return mockResponse({ error: { code: "not_found", message: "Unknown path" } }, 404);
    });

    const groceryClient = new GroceryClient({
      apiKey: "sk-azl-live-mock",
      fetch: mockFetch,
      retryDelayMs: 0,
    });

    const mcpServer = createGroceriesMcpServer({ client: groceryClient });
    const mcpClient = new Client({ name: "test-client", version: "1.0.0" });

    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await Promise.all([mcpServer.connect(serverTransport), mcpClient.connect(clientTransport)]);

    try {
      const { tools } = await mcpClient.listTools();
      const input = (name: string) => tools.find((tool) => tool.name === name)?.inputSchema.properties;
      expect(input("compare_grocery_prices")?.limit).toMatchObject({ minimum: 1, maximum: 10 });
      expect(input("search_grocery_products")?.limit).toMatchObject({ minimum: 1, maximum: 20 });
      for (const name of ["optimize_grocery_basket", "compare_grocery_prices", "search_grocery_products", "get_grocery_product", "audit_grocery_cart"]) {
        expect(input(name)).toMatchObject({
          requireExact: { type: "boolean" }, maxObservationAgeDays: { maximum: 365 }, maxCacheAgeSeconds: { maximum: 86400 },
        });
      }
      expect(input("lookup_grocery_barcode")?.maxCacheAgeSeconds).toMatchObject({ maximum: 86400 });
      expect(tools.map((t) => t.name).sort()).toEqual([
        "audit_grocery_cart",
        "compare_grocery_prices",
        "get_grocery_price_history",
        "get_grocery_product",
        "get_grocery_starters",
        "list_grocery_stores",
        "lookup_grocery_barcode",
        "optimize_grocery_basket",
        "parse_grocery_cart",
        "search_grocery_products",
      ]);

      const { resources } = await mcpClient.listResources();
      expect(resources.map((r) => r.uri).sort()).toEqual([
        "azlabs://grocery/guide",
        "azlabs://grocery/openapi",
      ]);

      // Read both resources
      const openapiRes = await mcpClient.readResource({ uri: "azlabs://grocery/openapi" });
      const openapiText = (openapiRes.contents[0] as { text: string }).text;
      const openapiJson = JSON.parse(openapiText) as { openapi: string; paths: Record<string, unknown> };
      expect(openapiJson.openapi).toBe("3.1.0");
      expect(Object.keys(openapiJson.paths)).toContain("/compare");
      expect(Object.keys(openapiJson.paths)).toContain("/price-history");
      expect(Object.keys(openapiJson.paths)).toContain("/watchlists");
      const historyName = "get_grocery_price_history";
      expect(tools.find((t) => t.name === historyName)?.annotations?.readOnlyHint).toBe(true);
      const ambiguous = await mcpClient.callTool({ name: historyName, arguments: { query: "milk", productId: "fixture" } });
      expect(ambiguous.isError).toBe(true);
      expect(mockFetch).not.toHaveBeenCalled();
      const historyResult = await mcpClient.callTool({
        name: historyName, arguments: { query: "milk", store: "pnp", from: "2026-01-01", to: "2026-01-31" },
      });
      expect(historyResult.isError).toBeFalsy();
      expect(historyResult.structuredContent).toMatchObject({ points: [], truncated: false });
      expect(getTextContent(historyResult)).toContain("No stored prices");
      expect(String(mockFetch.mock.lastCall?.[0])).toContain("/price-history?q=milk&store=pnp&from=2026-01-01&to=2026-01-31");
      expect(mockFetch.mock.lastCall?.[1]?.method).toBe("GET");

      const guideRes = await mcpClient.readResource({ uri: "azlabs://grocery/guide" });
      const guideText = (guideRes.contents[0] as { text: string }).text;
      expect(guideText).toContain("cheapestStores");
      expect(guideText).toContain("lookup.retailers");
      expect(guideText).toContain("sourceKind");
      expect(guideText).toContain("defaultsUsed");

      // Call all 6 tools
      const compareRes = await mcpClient.callTool({
        name: "compare_grocery_prices",
        arguments: { query: "2L Coke", area: "western-cape", postcode: "7708", storeId: "WC18", recovery: false },
      });
      expect(compareRes.isError).toBeFalsy();
      expect(getTextContent(compareRes)).toContain("R25.99");
      expect(getTextContent(compareRes)).toContain("https://azlabs.ai/go/coke");
      const summary = getTextContent(compareRes).split("```json")[0];
      expect(summary).toContain("Advertised promotion · STALE cache (500s old) · Western Cape feed");
      expect(summary).toContain("checkers (reference): Rondebosch");
      expect(String(mockFetch.mock.lastCall?.[0])).toContain("store_id=WC18");
      expect(String(mockFetch.mock.lastCall?.[0])).toContain("recovery=false");

      const searchRes = await mcpClient.callTool({
        name: "search_grocery_products",
        arguments: { query: "Jungle Oats", store: "checkers", recovery: false },
      });
      expect(getTextContent(searchRes)).toContain("chk-101");
      expect(String(mockFetch.mock.lastCall?.[0])).toContain("recovery=false");
      expect(getTextContent(searchRes).split("```json")[0]).toContain("Historical observation · observed 2026-02-12 · retrieved 2026-12-12T00:00:00Z");

      const barcodeRes = await mcpClient.callTool({
        name: "lookup_grocery_barcode",
        arguments: { ean: "5449000009067" },
      });
      expect(getTextContent(barcodeRes)).toContain("matched_by_barcode_search");
      expect(getTextContent(barcodeRes)).toContain("unverifiable");

      const basketRes = await mcpClient.callTool({
        name: "optimize_grocery_basket",
        arguments: {
          items: ["2L Coke", { query: "Milk 2L", quantity: 2 }],
          postcode: "7806", storeId: "WC21",
          area: "gauteng",
          includeDeliveryFees: true,
        },
      });
      expect(getTextContent(basketRes)).toContain("R105.00");
      expect(JSON.parse(String(mockFetch.mock.lastCall?.[1]?.body))).toMatchObject({ postcode: "7806", store_id: "WC21" });

      const productRes = await mcpClient.callTool({
        name: "get_grocery_product",
        arguments: { store: "pnp", id: "208151" },
      });
      expect(getTextContent(productRes)).toContain("R44.99");

      const storesRes = await mcpClient.callTool({
        name: "list_grocery_stores",
        arguments: {},
      });
      expect(getTextContent(storesRes)).toContain("Pick n Pay");
      expect(getTextContent(storesRes)).toContain("included in plan");

      const noStoresRes = await mcpClient.callTool({
        name: "list_grocery_stores",
        arguments: { country: "NO" },
      });
      expect(noStoresRes.isError).toBeFalsy();
      expect(mockFetch.mock.calls.some(([u]) => String(u).includes("/stores?country=no"))).toBe(true);

      const ukCompareRes = await mcpClient.callTool({
        name: "compare_grocery_prices",
        arguments: { query: "milk", country: "UK", postcode: "SW1A 1AA" },
      });
      expect(ukCompareRes.isError).toBeFalsy();
      expect(mockFetch.mock.calls.some(([u]) => String(u).includes("/compare?") && String(u).includes("country=gb"))).toBe(true);
      expect(mockFetch.mock.calls.some(([u]) => new URL(String(u)).searchParams.get("postcode") === "SW1A 1AA")).toBe(true);

      const ukBasket = await mcpClient.callTool({ name: "optimize_grocery_basket", arguments: { items: ["milk"], country: "UK" } });
      expect(getTextContent(ukBasket)).toContain("£105.00");
      expect(getTextContent(ukBasket)).toContain("delivery excluded");
      expect(getTextContent(ukBasket).split("```json")[0]).not.toContain("western-cape");

      const parseCartRes = await mcpClient.callTool({
        name: "parse_grocery_cart",
        arguments: {
          rawText: `
Pick n Pay Kenilworth
Your cart (2)
[PnP Fresh Cream 500ml](https://www.pnp.co.za/pnp-fresh-cream-500ml/p/000000000000351116_EA)
Qty
R89.98
Save R10.00
Cart total R89.98
`,
        },
      });
      expect(parseCartRes.isError).toBeFalsy();
      expect(getTextContent(parseCartRes)).toContain("Fresh Cream 500ml");
      expect(getTextContent(parseCartRes)).toContain("2x (inferred)");

      const auditCartRes = await mcpClient.callTool({
        name: "audit_grocery_cart",
        arguments: {
          rawText: `
Pick n Pay Kenilworth
Your cart (2)
[PnP Fresh Cream 500ml](https://www.pnp.co.za/pnp-fresh-cream-500ml/p/000000000000351116_EA)
Qty
R89.98
Cart total R89.98
`,
          includeDelivery: true,
        },
      });
      expect(auditCartRes.isError).toBeFalsy();
      expect(getTextContent(auditCartRes)).toContain("Grocery Cart Price Audit");
      expect(getTextContent(auditCartRes)).toContain("R89.98");
      expect(getTextContent(auditCartRes)).toContain("incomplete, no comparison");
      expect(getTextContent(auditCartRes)).not.toContain("R105.00");

      const ukAudit = await mcpClient.callTool({
        name: "audit_grocery_cart",
        arguments: { rawText: "Your cart (1)\nMilk 2L\n£2.50\nCart total £2.50", country: "GB" },
      });
      expect(ukAudit.isError).toBeFalsy();
      expect(getTextContent(ukAudit)).toContain("£2.50");
      expect(getTextContent(ukAudit)).not.toContain("£105.00");
      for (const [, init] of mockFetch.mock.calls) {
        expect(new Headers(init?.headers).get("X-AZLabs-Client")).toBe("mcp");
        expect(String(init?.body)).not.toContain("clientSource");
      }
      // An injected client may also be used directly by the host application.
      await groceryClient.listStores();
      expect(new Headers(mockFetch.mock.lastCall?.[1]?.headers).get("X-AZLabs-Client")).toBe("sdk");
    } finally {
      await mcpClient.close();
      await mcpServer.close();
    }
  });

  it("allows parse_grocery_cart without API key while still gating live API tools", async () => {
    const prevKey = process.env.GROCERY_API_KEY;
    const prevAlias = process.env.AZLABS_GROCERY_API_KEY;
    const prevShort = process.env.AZLABS_API_KEY;
    delete process.env.GROCERY_API_KEY;
    delete process.env.AZLABS_GROCERY_API_KEY;
    delete process.env.AZLABS_API_KEY;

    const mcpServer = createGroceriesMcpServer();
    const mcpClient = new Client({ name: "no-key-client", version: "1.0.0" });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await Promise.all([mcpServer.connect(serverTransport), mcpClient.connect(clientTransport)]);

    try {
      const parseRes = await mcpClient.callTool({
        name: "parse_grocery_cart",
        arguments: { rawText: "Your cart (1)\nMilk 2L\nR34.99\nCart total R34.99" },
      });
      expect(parseRes.isError).toBeFalsy();
      expect(getTextContent(parseRes)).toContain("Milk 2L");

      const starterRes = await mcpClient.callTool({ name: "get_grocery_starters", arguments: { country: "UK" } });
      expect(starterRes.isError).toBeFalsy();
      expect(JSON.parse(getTextContent(starterRes)).country).toBe("GB");

      const res = await mcpClient.callTool({
        name: "list_grocery_stores",
        arguments: {},
      });
      expect(res.isError).toBe(true);
      expect(getTextContent(res)).toContain("GROCERY_API_KEY");
    } finally {
      if (prevKey !== undefined) process.env.GROCERY_API_KEY = prevKey;
      if (prevAlias !== undefined) process.env.AZLABS_GROCERY_API_KEY = prevAlias;
      if (prevShort !== undefined) process.env.AZLABS_API_KEY = prevShort;
      await mcpClient.close();
      await mcpServer.close();
    }
  });

  it("passes end-to-end stdio smoke test via built CLI binary with AZLABS_API_KEY alias", async () => {
    expect(existsSync(CLI_DIST_PATH)).toBe(true);

    let receivedAuth = "";
    let receivedClient: string | string[] | undefined;
    const mockApi = http.createServer((req, res) => {
      receivedAuth = req.headers.authorization ?? "";
      receivedClient = req.headers["x-azlabs-client"];
      res.writeHead(200, {
        "Content-Type": "application/json",
        "X-AZL-RateLimit-Limit": "100",
        "X-AZL-RateLimit-Remaining": "99",
      });
      if (req.url?.startsWith("/stores")) {
        res.end(
          JSON.stringify({
            country: "ZA",
            plan: "free",
            count: 5,
            retailers: [
              {
                id: "pnp",
                name: "Pick n Pay",
                displayName: "Pick n Pay South Africa",
                country: "ZA",
                currency: "ZAR",
                pricing: "default-store",
                pricingNote: "Claremont",
                stores: [],
                includedInPlan: true,
                features: {
                  liveStock: true,
                  promotions: true,
                  productImages: true,
                  aisleInfo: false,
                  barcodes: "yes",
                },
              },
            ],
          }),
        );
        return;
      }
      res.end(JSON.stringify({ error: { code: "not_found", message: "Not found" } }));
    });

    await new Promise<void>((resolveListen) => mockApi.listen(0, "127.0.0.1", resolveListen));
    const address = mockApi.address();
    const port = typeof address === "object" && address ? address.port : 0;

    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [CLI_DIST_PATH],
      env: {
        ...process.env,
        GROCERY_API_KEY: "",
        AZLABS_GROCERY_API_KEY: "",
        AZLABS_API_KEY: "sk-azl-live-stdio-alias",
        GROCERY_API_BASE_URL: `http://127.0.0.1:${port}`,
      },
    });

    const client = new Client({ name: "stdio-smoke-client", version: "1.0.0" });

    try {
      await client.connect(transport);
      const { tools } = await client.listTools();
      expect(tools).toHaveLength(10);

      const stores = await client.callTool({ name: "list_grocery_stores", arguments: {} });
      expect(stores.isError).toBeFalsy();
      expect(getTextContent(stores)).toContain("Pick n Pay");
      expect(receivedAuth).toBe("Bearer sk-azl-live-stdio-alias");
      expect(receivedClient).toBe("mcp");
    } finally {
      await client.close();
      await new Promise<void>((resolveClose) => mockApi.close(() => resolveClose()));
    }
  });
});
