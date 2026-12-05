import { readFile } from "node:fs/promises";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  ALL_STORES,
  AzLabsError,
  AzLabsRateLimitError,
  GroceryClient,
  type AreaSlug,
  type GroceryClientConfig,
  type StoreSlug,
} from "@azlabs/groceries";
import { z } from "zod";
import {
  formatBarcodeResult,
  formatBasketResult,
  formatCompareResult,
  formatProductResult,
  formatSearchResult,
  formatStoresResult,
} from "./formatters";

export const MCP_SERVER_NAME = "@azlabs/groceries-mcp";
export const MCP_SERVER_VERSION = "1.0.0";

const AREA_ENUM = z.enum([
  "western-cape",
  "gauteng",
  "kwazulu-natal",
  "eastern-cape",
  "free-state",
  "limpopo",
  "mpumalanga",
  "north-west",
  "northern-cape",
]);

const STORE_ENUM = z.enum(ALL_STORES);
const SEARCH_STORE_ENUM = z.enum([...ALL_STORES, "all"]);

export const AGENT_GUIDE_MARKDOWN = `# AZ Labs South Africa Grocery Data API — Agent Guide

Live catalogue prices across five South African grocery retailers: **Pick n Pay (\`pnp\`)**, **Checkers (\`checkers\`)**, **Shoprite (\`shoprite\`)**, **Woolworths (\`woolworths\`)**, and **Makro (\`makro\`)**.

## Tool Selection
- **\`compare_grocery_prices\`**: Default choice for "where is X cheapest?" questions. Pairs identical products by pack size and name (or barcode) and identifies \`cheapestStores\` and \`lowestPriceStores\`.
- **\`optimize_grocery_basket\`**: Best for multi-item shopping lists or recipes (1–15 items). Ranks single-store totals and computes the optimal multi-store split basket (with optional SA delivery fees).
- **\`lookup_grocery_barcode\`**: Use when the user provides a scanned EAN-8, UPC-A (12 digits), EAN-13, or GTIN-14 barcode.
- **\`search_grocery_products\`**: Search one retailer or all retailers when browsing a category or finding a \`productId\`.
- **\`get_grocery_product\`**: Fetch full details for one known \`productId\` at one store.
- **\`list_grocery_stores\`**: Inspect retailer capabilities and which stores the API key's plan covers (consumes 0 quota).

## Critical Rules for Accurate Shopper Answers
1. **Always quote prices in South African Rand (ZAR)** (e.g. \`R29.99\`) and note loyalty/member prices (\`memberPrice\`) when lower than shelf price.
2. **Always report \`pricedAt\`**: State which store, pricing zone, or delivery postcode prices came from (and note when a retailer falls back to a Cape Town reference store).
3. **Distinguish \`cheapestStores\` vs \`lowestPriceStores\`**:
   - \`cheapestStores\` only counts offers with **confirmed stock**.
   - \`lowestPriceStores\` also includes offers whose stock is unknown (Woolworths and Shoprite publish prices without stock).
   - Explicitly explain the difference whenever they do not match.
4. **Read \`lookup.retailers\` before making barcode claims**:
   - Only say a retailer does not stock a barcode if its status is \`not_found\`.
   - Makro publishes no barcodes (\`unverifiable\`) — its name candidates appear under \`unmatched\` and are never verified barcode matches.
   - Statuses \`not_searched\` and \`not_in_plan\` mean the retailer was not checked, not that the item is absent.
5. **Send shoppers to buy via \`url\`**: Include the product's \`url\` buy link when present. This API never places orders. Some retailers publish no product links, so \`url\` can be \`null\`.
6. **Live prices & freshness**: Prices are fetched live (\`fetchedAt\`) and can differ from an individual branch's physical shelf.
7. **Quota & refunds**: Requests where no retailer answered or the plan does not cover the requested retailer are automatically refunded (\`X-AZL-Credits-Refunded: 1\`). Live baskets cost 1 request per item.
8. **Provinces (\`area\`)**: \`western-cape\` (default), \`gauteng\`, \`kwazulu-natal\`, \`eastern-cape\`, \`free-state\`, \`limpopo\`, \`mpumalanga\`, \`north-west\`, \`northern-cape\`.

Get a free API key at https://azlabs.ai/dashboard — docs & pricing at https://azlabs.ai/products/grocery-api.
`;

export interface CreateGroceriesMcpServerOptions {
  /** Pre-configured GroceryClient instance (useful for testing or custom fetch). */
  client?: GroceryClient;
  /** API key used when `client` is not supplied. Falls back to GROCERY_API_KEY / AZLABS_GROCERY_API_KEY / AZLABS_API_KEY. */
  apiKey?: string;
  /** Base URL override. Falls back to GROCERY_API_BASE_URL / AZLABS_GROCERY_API_BASE_URL. */
  baseUrl?: string;
  /** Optional custom fetch implementation passed to GroceryClient. */
  fetch?: GroceryClientConfig["fetch"];
  /** Optional custom OpenAPI JSON loader. */
  loadOpenApiSpec?: () => Promise<string>;
}

async function defaultLoadOpenApiSpec(): Promise<string> {
  const specUrl = new URL("../openapi/grocery-api-v1.openapi.json", import.meta.url);
  return readFile(specUrl, "utf8");
}

function resolveApiKey(explicit?: string): string | undefined {
  const candidates = [
    explicit,
    process.env.GROCERY_API_KEY,
    process.env.AZLABS_GROCERY_API_KEY,
    process.env.AZLABS_API_KEY,
  ];
  for (const value of candidates) {
    if (value && value.trim()) return value.trim();
  }
  return undefined;
}

function resolveBaseUrl(explicit?: string): string | undefined {
  const candidates = [
    explicit,
    process.env.GROCERY_API_BASE_URL,
    process.env.AZLABS_GROCERY_API_BASE_URL,
  ];
  for (const value of candidates) {
    if (value && value.trim()) return value.trim();
  }
  return undefined;
}

function formatToolError(err: unknown): {
  isError: true;
  content: Array<{ type: "text"; text: string }>;
} {
  if (err instanceof AzLabsRateLimitError) {
    const retryText =
      err.retryAfterSeconds !== null ? ` Retry after ${err.retryAfterSeconds}s.` : "";
    const upgradeText = err.upgradeUrl ? ` Upgrade plans: ${err.upgradeUrl}` : "";
    return {
      isError: true,
      content: [
        {
          type: "text",
          text: `Rate limit reached (${err.code}): ${err.message}${retryText}${upgradeText}`,
        },
      ],
    };
  }
  if (err instanceof AzLabsError) {
    const refunded = err.rateLimit?.creditsRefunded ? " (Request credits were refunded.)" : "";
    return {
      isError: true,
      content: [
        {
          type: "text",
          text: `AZ Labs Grocery API error (${err.status} ${err.code}): ${err.message}${refunded}`,
        },
      ],
    };
  }
  const message = err instanceof Error ? err.message : String(err);
  return {
    isError: true,
    content: [{ type: "text", text: `Unexpected error: ${message}` }],
  };
}

export function createGroceriesMcpServer(
  options: CreateGroceriesMcpServerOptions = {},
): McpServer {
  const server = new McpServer(
    {
      name: MCP_SERVER_NAME,
      version: MCP_SERVER_VERSION,
    },
    {
      capabilities: {
        tools: {},
        resources: {},
      },
    },
  );

  let cachedClient: GroceryClient | undefined = options.client;

  function getClient(): GroceryClient {
    if (cachedClient) return cachedClient;
    const apiKey = resolveApiKey(options.apiKey);
    if (!apiKey) {
      throw new Error(
        "Missing API key. Set AZLABS_API_KEY (or GROCERY_API_KEY) in your MCP server environment. Get a free key at https://azlabs.ai/dashboard.",
      );
    }
    cachedClient = new GroceryClient({
      apiKey,
      baseUrl: resolveBaseUrl(options.baseUrl),
      fetch: options.fetch,
    });
    return cachedClient;
  }

  // Tool 1: compare_grocery_prices
  server.registerTool(
    "compare_grocery_prices",
    {
      title: "Compare South Africa Grocery Prices",
      description:
        "Compare live prices for a grocery product across Pick n Pay, Checkers, Shoprite, Woolworths, and Makro. Pairs identical products by pack size and name (or barcode) and identifies cheapestStores (confirmed in-stock) vs lowestPriceStores.",
      inputSchema: {
        query: z
          .string()
          .min(1)
          .max(80)
          .describe('Plain-language product query including pack size, e.g. "2L Coke" or "Jungle Oats 1kg".'),
        area: AREA_ENUM.optional().describe(
          "South African province slug (defaults to western-cape). Retailers resolve to the nearest supported store/zone and report it in pricedAt.",
        ),
        limit: z
          .number()
          .int()
          .min(1)
          .max(20)
          .optional()
          .describe("Maximum products to evaluate per retailer (1–20, default 5)."),
        includeBarcodes: z
          .boolean()
          .optional()
          .describe("Include EAN/GTIN barcodes and barcode-based match metadata (Pro and Enterprise tiers)."),
        postcode: z
          .string()
          .regex(/^\d{4}$/, "Postcode must be a 4-digit South African postcode")
          .optional()
          .describe("Optional 4-digit South African postcode for localized Makro/Woolworths pricing (paid plans)."),
      },
      annotations: {
        readOnlyHint: true,
        openWorldHint: true,
      },
    },
    async ({ query, area, limit, includeBarcodes, postcode }) => {
      try {
        const result = await getClient().compare(query, {
          area: area as AreaSlug | undefined,
          limit,
          include: includeBarcodes ? "barcodes" : undefined,
          postcode,
        });
        return { content: [{ type: "text", text: formatCompareResult(result) }] };
      } catch (err) {
        return formatToolError(err);
      }
    },
  );

  // Tool 2: search_grocery_products
  server.registerTool(
    "search_grocery_products",
    {
      title: "Search South Africa Grocery Products",
      description:
        "Search live product listings at a single South African retailer (pnp, checkers, shoprite, woolworths, makro) or across all covered retailers.",
      inputSchema: {
        query: z
          .string()
          .min(1)
          .max(80)
          .describe('Search query, e.g. "full cream milk 2L" or "bakers tennis biscuits".'),
        store: SEARCH_STORE_ENUM.optional().describe(
          'Filter to one retailer ("pnp", "checkers", "shoprite", "woolworths", "makro") or "all" (default).',
        ),
        area: AREA_ENUM.optional().describe("South African province slug (defaults to western-cape)."),
        limit: z.number().int().min(1).max(20).optional().describe("Products per retailer (1–20, default 5)."),
        includeBarcodes: z
          .boolean()
          .optional()
          .describe("Include EAN/GTIN barcodes when allowed by the account plan."),
        postcode: z
          .string()
          .regex(/^\d{4}$/, "Postcode must be a 4-digit South African postcode")
          .optional()
          .describe("Optional 4-digit South African postcode override (paid plans)."),
      },
      annotations: {
        readOnlyHint: true,
        openWorldHint: true,
      },
    },
    async ({ query, store, area, limit, includeBarcodes, postcode }) => {
      try {
        const result = await getClient().search(query, {
          store,
          area: area as AreaSlug | undefined,
          limit,
          include: includeBarcodes ? "barcodes" : undefined,
          postcode,
        });
        return { content: [{ type: "text", text: formatSearchResult(result) }] };
      } catch (err) {
        return formatToolError(err);
      }
    },
  );

  // Tool 3: lookup_grocery_barcode
  server.registerTool(
    "lookup_grocery_barcode",
    {
      title: "Look Up South Africa Grocery Barcode (EAN/UPC/GTIN)",
      description:
        "Find an exact product across South African retailers using its EAN-8, UPC-A (12-digit), EAN-13, or GTIN-14 barcode. Always inspect lookup.retailers before claiming a store does not stock the product.",
      inputSchema: {
        ean: z
          .string()
          .regex(/^[0-9]{8}$|^[0-9]{12,14}$/, "Must be an 8, 12, 13, or 14 digit barcode")
          .describe('Digits-only barcode (EAN-8, UPC-A, EAN-13, or GTIN-14), e.g. "5449000009067".'),
        area: AREA_ENUM.optional().describe("South African province slug (defaults to western-cape)."),
      },
      annotations: {
        readOnlyHint: true,
        openWorldHint: true,
      },
    },
    async ({ ean, area }) => {
      try {
        const result = await getClient().lookupBarcode(ean, {
          area: area as AreaSlug | undefined,
        });
        return { content: [{ type: "text", text: formatBarcodeResult(result) }] };
      } catch (err) {
        return formatToolError(err);
      }
    },
  );

  // Tool 4: optimize_grocery_basket
  server.registerTool(
    "optimize_grocery_basket",
    {
      title: "Optimize Multi-Item Grocery Basket",
      description:
        "Optimize a shopping list or recipe (1–15 items) across South African retailers. Ranks single-store totals and calculates the optimal multi-store split basket with savings in ZAR. Note: a live basket uses 1 request credit per item.",
      inputSchema: {
        items: z
          .array(
            z.union([
              z.string().min(1).max(80),
              z.object({
                query: z.string().min(1).max(80).describe("Product query string."),
                quantity: z
                  .number()
                  .int()
                  .min(1)
                  .max(50)
                  .optional()
                  .describe("Item quantity (1–50, default 1)."),
              }),
            ]),
          )
          .min(1)
          .max(15)
          .describe("1 to 15 grocery items (strings or { query, quantity } objects)."),
        area: AREA_ENUM.optional().describe("South African province slug (defaults to western-cape)."),
        includeDeliveryFees: z
          .boolean()
          .optional()
          .describe("Whether to include standard SA retailer delivery fees in single-store and split totals."),
        includeBarcodes: z
          .boolean()
          .optional()
          .describe("Include GS1 barcode matching metadata (Pro and Enterprise tiers)."),
      },
      annotations: {
        readOnlyHint: true,
        openWorldHint: true,
      },
    },
    async ({ items, area, includeDeliveryFees, includeBarcodes }) => {
      try {
        const result = await getClient().optimizeBasket({
          items,
          area: area as AreaSlug | undefined,
          includeDeliveryFees,
          include: includeBarcodes ? "barcodes" : undefined,
        });
        return { content: [{ type: "text", text: formatBasketResult(result) }] };
      } catch (err) {
        return formatToolError(err);
      }
    },
  );

  // Tool 5: get_grocery_product
  server.registerTool(
    "get_grocery_product",
    {
      title: "Get Single Grocery Product by Retailer ID",
      description:
        "Look up a single product using the retailer slug and the productId returned by search_grocery_products or compare_grocery_prices.",
      inputSchema: {
        store: STORE_ENUM.describe("Retailer slug: pnp, checkers, shoprite, woolworths, or makro."),
        id: z.string().min(1).describe("The retailer-specific productId from a search or compare result."),
        includeBarcodes: z
          .boolean()
          .optional()
          .describe("Include EAN/GTIN barcodes when supported by the account plan."),
      },
      annotations: {
        readOnlyHint: true,
        openWorldHint: true,
      },
    },
    async ({ store, id, includeBarcodes }) => {
      try {
        const result = await getClient().getProduct(store as StoreSlug, id, {
          include: includeBarcodes ? "barcodes" : undefined,
        });
        return { content: [{ type: "text", text: formatProductResult(result) }] };
      } catch (err) {
        return formatToolError(err);
      }
    },
  );

  // Tool 6: list_grocery_stores
  server.registerTool(
    "list_grocery_stores",
    {
      title: "List Supported South African Grocery Retailers",
      description:
        "List all supported South African grocery retailers, their pricing/stock/barcode capabilities, and which retailers the current API key plan covers. Consumes zero quota.",
      inputSchema: {},
      annotations: {
        readOnlyHint: true,
        idempotentHint: true,
        openWorldHint: true,
      },
    },
    async () => {
      try {
        const result = await getClient().listStores();
        return { content: [{ type: "text", text: formatStoresResult(result) }] };
      } catch (err) {
        return formatToolError(err);
      }
    },
  );

  // Resource 1: azlabs://grocery/openapi
  const loadOpenApi = options.loadOpenApiSpec ?? defaultLoadOpenApiSpec;
  server.registerResource(
    "grocery-openapi",
    "azlabs://grocery/openapi",
    {
      title: "AZ Labs Grocery Data API OpenAPI 3.1.0 Specification",
      description: "Full OpenAPI 3.1.0 JSON schema for the AZ Labs South Africa Grocery Data API.",
      mimeType: "application/json",
    },
    async (uri) => {
      const text = await loadOpenApi();
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: "application/json",
            text,
          },
        ],
      };
    },
  );

  // Resource 2: azlabs://grocery/guide
  server.registerResource(
    "grocery-agent-guide",
    "azlabs://grocery/guide",
    {
      title: "AZ Labs South Africa Grocery Comparison Agent Guide",
      description:
        "Best practices for AI agents comparing South African grocery prices, interpreting stock/barcode states, and citing pricedAt & ZAR buy links.",
      mimeType: "text/markdown",
    },
    async (uri) => ({
      contents: [
        {
          uri: uri.href,
          mimeType: "text/markdown",
          text: AGENT_GUIDE_MARKDOWN,
        },
      ],
    }),
  );

  return server;
}
