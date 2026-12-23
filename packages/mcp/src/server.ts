import { readFile } from "node:fs/promises";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  auditCart,
  AzLabsError,
  AzLabsRateLimitError,
  COUNTRIES,
  COUNTRY_COUNT,
  GroceryClient,
  MAX_COMPARE_LIMIT,
  MAX_SEARCH_LIMIT,
  getMarketStarters,
  formatPriceHistory,
  formatCreditStatus,
  normalizeCountryCode,
  parseCartText,
  TOTAL_STORE_COUNT,
  type AreaSlug,
  type GroceryClientConfig,
} from "@azlabsai/groceries";
import { z } from "zod";
import {
  formatBarcodeResult,
  formatBasketResult,
  formatCartAuditResult,
  formatCompareResult,
  formatParsedCartResult,
  formatProductResult,
  formatSearchResult,
  formatStoresResult,
} from "./formatters";

export const MCP_SERVER_NAME = "@azlabsai/groceries-mcp";
export const MCP_SERVER_TITLE = "AZ Labs Groceries";
export const MCP_SERVER_VERSION = "1.1.2";
export const MCP_SERVER_ICON_URL = "https://azlabs.ai/brand/cobalt/symbol-round-512.png";
export const MCP_SERVER_WEBSITE_URL = "https://azlabs.ai/products/grocery-api";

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

const MCP_COUNTRIES = [...COUNTRIES, "UK"] as const;
const COUNTRY_ENUM = z.enum(MCP_COUNTRIES);
const FRESHNESS_INPUT = {
  maxObservationAgeDays: z.number().int().min(0).max(365).optional(),
  maxCacheAgeSeconds: z.number().int().min(0).max(86400).optional(),
};
const LOCATION_INPUT = {
  ...FRESHNESS_INPUT,
  requireExact: z.boolean().optional().describe("Only include exact locations. Check errors for excluded reference stores."),
  postcode: z.string().min(1).max(20).optional().describe("Pricing postcode where supported. Four digits in ZA."),
  storeId: z.string().min(1).max(20).optional().describe("ZA Pick n Pay branch (WC18 or WC21) or numeric DK BilkaToGo branch. Check returned location and notices."),
};
const RECOVERY_INPUT = z.boolean().optional().describe("Set false to omit alternative retailers and last-known prices. Requested results and billing stay the same.");
const COUNTRY_LIST_DESC = `${COUNTRIES.join(", ")} (UK accepted as alias for GB)`;

export const AGENT_GUIDE_MARKDOWN = `# AZ Labs Grocery Data API: Agent Guide

Catalogue prices, advertised promotions and historical observations across **${TOTAL_STORE_COUNT} stores in ${COUNTRY_COUNT} countries**: ZA (9, incl. Pick n Pay, Checkers, Shoprite, Woolworths, Makro, SPAR SA), US (39), GB/UK (8), CA (33), AU (10), FR (10), DE (9), NL (8), ES (8), IE (9), NZ (7), CH (8), SG (7), SE (9), IT (9), AE (8), BE (9), AT (7), NO (12), DK (10), FI (12), IL (8), CZ (10), PL (9), HU (10), RU (4), JP (7), TW (5), HK (15), TH (9), PH (11), MX (11).

Supported currencies (24): \`ZAR\`, \`USD\`, \`GBP\`, \`CAD\`, \`AUD\`, \`EUR\`, \`NZD\`, \`CHF\`, \`SGD\`, \`SEK\`, \`AED\`, \`NOK\`, \`DKK\`, \`ILS\`, \`CZK\`, \`PLN\`, \`HUF\`, \`RUB\`, \`JPY\`, \`TWD\`, \`HKD\`, \`THB\`, \`PHP\`, \`MXN\`.

## Tool Selection
- **\`get_grocery_price_history\`**: Read dated prices from this account and public basket editions. Filter by retailer, product ID, size and location before comparing dates. Gaps mean no record. Public basket points do not establish an account capture or watchlist eligibility. One API credit per successful request.
- **\`get_grocery_starters\`**: Get offline sample search, comparison and basket queries for a country. These are examples, not prices or availability.
- **\`parse_grocery_cart\`**: Parse raw pasted supermarket cart webpage text (Pick n Pay, Checkers, Woolworths, SPAR, Makro, Shoprite, or international stores) into clean items, metadata, and reconciled quantities with zero API quota or key required.
- **\`audit_grocery_cart\`**: Parse pasted supermarket cart text AND compare all items side-by-side against available offers across retailers (compare only complete, confirmed product subtotals before delivery. Never count inferred quantities, substitutes or member-only prices as confirmed savings).
- **\`compare_grocery_prices\`**: Default choice for "where is X cheapest?" questions across any of the ${COUNTRY_COUNT} countries (\`country\`, default \`ZA\`). Pairs identical products by pack size and name (or barcode) and identifies \`cheapestStores\` and \`lowestPriceStores\`.
- **\`optimize_grocery_basket\`**: Best for multi-item shopping lists or recipes (1–15 items). Ranks single-store totals and computes the optimal multi-store split basket (with optional SA delivery fees).
- **\`lookup_grocery_barcode\`**: Use when the user provides a scanned EAN-8, UPC-A (12 digits), EAN-13, or GTIN-14 barcode (South Africa).
- **\`search_grocery_products\`**: Search one retailer or all retailers in any of the ${COUNTRY_COUNT} countries when browsing a category or finding a \`productId\`.
- **\`get_grocery_product\`**: Fetch full details for one known \`productId\` at one store.
- **\`list_grocery_stores\`**: Inspect retailer capabilities and which stores the API key's plan covers for any \`country\` (consumes 0 quota).

## Critical Rules for Accurate Shopper Answers
1. **Always quote prices in the country's local currency** (e.g. \`R29.99\` for ZA, \`$4.99\` for US, \`£2.50\` for GB, \`€2.49\` for EUR markets, \`kr 29.90\` for NO/SE/DK, \`₪12.90\` for IL) and note loyalty/member prices (\`memberPrice\`) when lower than shelf price.
2. Report the offer's \`priceLocation\`, falling back to the retailer's \`pricedAt\`. Check \`storeSelection.applied\`, \`storeSelection.defaultsUsed\` and notices. A requested postcode does not prove locality or delivery eligibility.
3. **Distinguish \`cheapestStores\` vs \`lowestPriceStores\`**:
   - \`cheapestStores\` only counts offers with **confirmed stock**.
   - \`lowestPriceStores\` also includes offers whose stock is unknown (for example Woolworths and Shoprite in ZA publish prices without stock).
   - Explicitly explain the difference whenever they do not match.
4. **Read \`lookup.retailers\` before making barcode claims**:
   - Only say a retailer does not stock a barcode if its status is \`not_found\`.
   - Makro publishes no barcodes (\`unverifiable\`); its name candidates appear under \`unmatched\` and are never verified barcode matches.
   - Statuses \`not_searched\` and \`not_in_plan\` mean the retailer was not checked, not that the item is absent.
5. **Send shoppers to buy via \`url\`**: Include the product's \`url\` buy link when present. This API never places orders. Some retailers publish no product links, so \`url\` can be \`null\`.
6. Read \`sourceKind\` on each offer. Label advertised promotions, historical observations, saved examples and unknown sources explicitly. Quote \`observedAt\` when available. \`fetchedAt\` is the retrieval time only. Warn about stale results using \`cacheStatus\` and \`cacheAgeSeconds\`. A fresh request can return an old price. Treat mixed-source basket totals as estimates.
7. **Quota & refunds**: Empty live price lookups cost zero after settlement. A usable unmatched listing can still be charged. Live baskets reserve one credit per line and charge only priced lines. Check creditsCharged and creditsReturned separately. On HTTP 429 wait for Retry-After. An attempt limit is separate from plan credits.
   Keep recovery.alternatives separate and label previews. Preserve sourceAttribution. Last-known prices are historical only, with unknown current stock. Neither belongs in the requested rankings. A missing price does not prove absence.
8. **Countries (\`country\`)**: ${COUNTRY_LIST_DESC} (default \`ZA\`).
9. **South Africa provinces (\`area\`, ZA only)**: \`western-cape\` (default), \`gauteng\`, \`kwazulu-natal\`, \`eastern-cape\`, \`free-state\`, \`limpopo\`, \`mpumalanga\`, \`north-west\`, \`northern-cape\`.

Get a free API key at https://azlabs.ai/account; docs & pricing at https://azlabs.ai/products/grocery-api.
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
    const upgradeText = err.upgradeUrl && err.code !== "attempt_limit_reached" ? ` Upgrade plans: ${err.upgradeUrl}` : "";
    return {
      isError: true,
      content: [
        {
          type: "text",
          text: [`Rate limit reached (${err.code}): ${err.message}${retryText}${upgradeText}`, ...formatCreditStatus(err.rateLimit)].join("\n"),
        },
      ],
    };
  }
  if (err instanceof AzLabsError) {
    const explanation = err.recovery && err.recovery.message !== err.message ? [err.recovery.message] : [];
    return {
      isError: true,
      content: [
        {
          type: "text",
          text: [`AZ Labs Grocery API error (${err.status} ${err.code}): ${err.message}`, ...explanation, ...formatCreditStatus(err.rateLimit)].join("\n"),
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
      title: MCP_SERVER_TITLE,
      version: MCP_SERVER_VERSION,
      description: `Compare live supermarket prices, track price history, optimize baskets, and audit carts across ${TOTAL_STORE_COUNT} stores in ${COUNTRY_COUNT} countries.`,
      websiteUrl: MCP_SERVER_WEBSITE_URL,
      icons: [
        {
          src: MCP_SERVER_ICON_URL,
          mimeType: "image/png",
          sizes: ["512x512"],
        },
      ],
    },
    {
      capabilities: {
        tools: {},
        resources: {},
      },
    },
  );

  let cachedClient: GroceryClient | undefined = options.client;

  server.registerTool(
    "get_grocery_starters",
    {
      title: "Get Grocery Sample Queries",
      description: "Get offline sample search, compare and basket queries for a country. No API key or quota required; examples do not assert prices or availability.",
      inputSchema: { country: COUNTRY_ENUM.optional().describe(`Country (${COUNTRY_LIST_DESC}; default ZA).`) },
    },
    async ({ country }) => {
      const code = normalizeCountryCode(country ?? "ZA") ?? "ZA";
      return { content: [{ type: "text", text: JSON.stringify({ country: code, ...getMarketStarters(code) }, null, 2) }] };
    },
  );

  function getClient(): GroceryClient {
    if (cachedClient) return cachedClient;
    const apiKey = resolveApiKey(options.apiKey);
    if (!apiKey) {
      throw new Error(
        "Missing API key. Set AZLABS_API_KEY (or GROCERY_API_KEY) in your MCP server environment. Get a free key at https://azlabs.ai/account.",
      );
    }
    cachedClient = new GroceryClient({
      apiKey,
      baseUrl: resolveBaseUrl(options.baseUrl),
      fetch: options.fetch,
    });
    return cachedClient;
  }

  server.registerTool(
    "get_grocery_price_history",
    {
      title: "Read Grocery Price History",
      description: "Read stored account prices and public basket editions. Supply either query or productId. Dates are inclusive, default 90 days, maximum 366. One API credit per successful request. Missing dates have no record.",
      inputSchema: {
        query: z.string().trim().min(2).max(100).optional().describe("Literal product name fragment."),
        productId: z.string().trim().min(1).max(256).optional().describe("Exact retailer product ID."),
        country: COUNTRY_ENUM.optional(),
        store: z.string().min(1).optional().describe("Comma-separated retailer IDs."),
        area: AREA_ENUM.optional().describe("South Africa only."),
        size: z.string().min(1).max(100).optional(),
        priceLocation: z.string().min(1).max(256).optional(),
        from: z.string().date().optional(),
        to: z.string().date().optional(),
        limit: z.number().int().min(1).max(500).optional(),
      },
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    },
    async ({ query, productId, ...filters }) => {
      if (Boolean(query) === Boolean(productId)) {
        return { isError: true, content: [{ type: "text", text: "Supply either query or productId." }] };
      }
      try {
        const result = await getClient().getPriceHistory({
          ...filters, clientSource: "mcp", ...(query ? { q: query } : { productId: productId! }),
        });
        return { content: [{ type: "text", text: formatPriceHistory(result) }], structuredContent: { ...result } };
      } catch (err) {
        return formatToolError(err);
      }
    },
  );

  // Tool 1: compare_grocery_prices
  server.registerTool(
    "compare_grocery_prices",
    {
      title: "Compare Grocery Prices (32 Countries, 340 Stores)",
      description: `Compare grocery prices for a grocery product across ${TOTAL_STORE_COUNT} stores in ${COUNTRY_COUNT} countries (${COUNTRY_LIST_DESC}; default ZA). Pairs identical products by pack size and name (or barcode) and identifies cheapestStores (confirmed in-stock) vs lowestPriceStores.`,
      inputSchema: {
        query: z
          .string()
          .min(1)
          .max(80)
          .describe('Plain-language product query including pack size, e.g. "2L Coke", "Vollmilch", or "Jungle Oats 1kg".'),
        country: COUNTRY_ENUM.optional().describe(
          `ISO country code (${COUNTRY_LIST_DESC}; default ZA). Use list_grocery_stores with country to inspect retailer ids.`,
        ),
        store: z
          .string()
          .min(1)
          .optional()
          .describe('Optional comma-separated retailer ids (for example "za_spar", "fr_leclerc", "de_rewe", "no_meny").'),
        area: AREA_ENUM.optional().describe(
          "South African province slug (ZA only; defaults to western-cape). Retailers resolve to the nearest supported store/zone and report it in pricedAt.",
        ),
        limit: z
          .number()
          .int()
          .min(1)
          .max(MAX_COMPARE_LIMIT)
          .optional()
          .describe("Maximum products to evaluate per retailer (1–10, default 5)."),
        recovery: RECOVERY_INPUT,
        includeBarcodes: z
          .boolean()
          .optional()
          .describe("Include EAN/GTIN barcodes and barcode-based match metadata (Pro and Enterprise tiers)."),
        ...LOCATION_INPUT,
      },
      annotations: {
        readOnlyHint: true,
        openWorldHint: true,
      },
    },
    async ({ query, country, store, area, limit, includeBarcodes, ...location }) => {
      try {
        const result = await getClient().compare(query, {
          clientSource: "mcp",
          country: country ? (normalizeCountryCode(country) ?? country) : undefined,
          store,
          area: area as AreaSlug | undefined,
          limit,
          include: includeBarcodes ? "barcodes" : undefined,
          ...location,
        });
        return { content: [{ type: "text", text: formatCompareResult(result, normalizeCountryCode(country ?? "ZA") ?? "ZA") }] };
      } catch (err) {
        return formatToolError(err);
      }
    },
  );

  // Tool 2: search_grocery_products
  server.registerTool(
    "search_grocery_products",
    {
      title: "Search Grocery Products (32 Countries, 340 Stores)",
      description: `Search product listings at one retailer or all covered retailers across ${TOTAL_STORE_COUNT} stores in ${COUNTRY_COUNT} countries (${COUNTRY_LIST_DESC}; default ZA).`,
      inputSchema: {
        query: z
          .string()
          .min(1)
          .max(80)
          .describe('Search query, e.g. "full cream milk 2L" or "bakers tennis biscuits".'),
        country: COUNTRY_ENUM.optional().describe(
          `ISO country code (${COUNTRY_LIST_DESC}; default ZA).`,
        ),
        store: z
          .string()
          .min(1)
          .optional()
          .describe('Filter to one or more comma-separated retailer ids (e.g. "pnp", "checkers", "za_spar", "de_rewe", "no_meny") or "all" (default). Call list_grocery_stores for a country\'s retailer ids.'),
        area: AREA_ENUM.optional().describe("South African province slug (ZA only; defaults to western-cape)."),
        limit: z.number().int().min(1).max(MAX_SEARCH_LIMIT).optional().describe("Products per retailer (1–20, default 5)."),
        recovery: RECOVERY_INPUT,
        includeBarcodes: z
          .boolean()
          .optional()
          .describe("Include EAN/GTIN barcodes when allowed by the account plan."),
        ...LOCATION_INPUT,
      },
      annotations: {
        readOnlyHint: true,
        openWorldHint: true,
      },
    },
    async ({ query, country, store, area, limit, includeBarcodes, ...location }) => {
      try {
        const result = await getClient().search(query, {
          clientSource: "mcp",
          country: country ? (normalizeCountryCode(country) ?? country) : undefined,
          store,
          area: area as AreaSlug | undefined,
          limit,
          include: includeBarcodes ? "barcodes" : undefined,
          ...location,
        });
        return { content: [{ type: "text", text: formatSearchResult(result, normalizeCountryCode(country ?? "ZA") ?? "ZA") }] };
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
        ...FRESHNESS_INPUT,
        store: z.string().min(1).optional().describe("Comma-separated South African retailer IDs."),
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
    async ({ ean, area, ...freshness }) => {
      try {
        const result = await getClient().lookupBarcode(ean, {
          ...freshness,
          clientSource: "mcp",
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
      description: `Optimize a shopping list or recipe (1–15 items) across retailers in any of ${COUNTRY_COUNT} countries (${COUNTRY_LIST_DESC}; default ZA). Live baskets reserve one credit per line and charge only priced lines. Partial totals exclude unpriced lines.`,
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
        country: COUNTRY_ENUM.optional().describe(
          `ISO country code (${COUNTRY_LIST_DESC}; default ZA).`,
        ),
        area: AREA_ENUM.optional().describe("South African province slug (ZA only; defaults to western-cape)."),
        ...LOCATION_INPUT,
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
    async ({ items, country, area, includeDeliveryFees, includeBarcodes, ...location }) => {
      try {
        const result = await getClient().optimizeBasket({
          items,
          ...location,
          country: country ? (normalizeCountryCode(country) ?? country) : undefined,
          area: area as AreaSlug | undefined,
          includeDeliveryFees,
          include: includeBarcodes ? "barcodes" : undefined,
        }, { clientSource: "mcp" });
        return { content: [{ type: "text", text: formatBasketResult(result, normalizeCountryCode(country ?? "ZA") ?? "ZA") }] };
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
        "Look up a South African product using the retailer slug and the productId returned by search_grocery_products or compare_grocery_prices.",
      inputSchema: {
        store: z
          .string()
          .min(1)
          .describe('Retailer slug (e.g. "pnp", "checkers", "shoprite", "woolworths", "makro").'),
        id: z.string().min(1).describe("The retailer-specific productId from a search or compare result."),
        area: AREA_ENUM.optional(),
        ...LOCATION_INPUT,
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
    async ({ store, id, includeBarcodes, area, ...location }) => {
      try {
        const result = await getClient().getProduct(store, id, {
          clientSource: "mcp",
          area,
          ...location,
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
      title: "List Supported Grocery Retailers (32 Countries, 340 Stores)",
      description: `List all supported grocery retailers in a country (${TOTAL_STORE_COUNT} stores across ${COUNTRY_COUNT} countries: ${COUNTRY_LIST_DESC}; default ZA), their pricing/stock/barcode capabilities, and which retailers the current API key plan covers. Consumes zero quota.`,
      inputSchema: {
        country: COUNTRY_ENUM.optional().describe(
          `ISO country code (${COUNTRY_LIST_DESC}; default ZA).`,
        ),
      },
      annotations: {
        readOnlyHint: true,
        idempotentHint: true,
        openWorldHint: true,
      },
    },
    async ({ country }) => {
      try {
        const result = await getClient().listStores({
          clientSource: "mcp",
          country: country ? (normalizeCountryCode(country) ?? country) : undefined,
        });
        return { content: [{ type: "text", text: formatStoresResult(result) }] };
      } catch (err) {
        return formatToolError(err);
      }
    },
  );

  // Tool 7: parse_grocery_cart
  server.registerTool(
    "parse_grocery_cart",
    {
      title: "Parse Pasted Supermarket Cart Webpage Text",
      description:
        "Deterministically parse raw pasted webpage text from Pick n Pay, Checkers, Woolworths, SPAR, Makro, Shoprite, or international grocery carts. Strips navigation chrome and upsell carousels, extracts branch/area/savings/loyalty metadata, normalizes cross-store search queries, and reconciles hidden HTML <input> quantities. Consumes zero API quota and requires no API key.",
      inputSchema: {
        rawText: z
          .string()
          .min(1)
          .describe("Raw copied webpage text (markdown links or plain text) from a supermarket cart page."),
      },
      annotations: {
        readOnlyHint: true,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async ({ rawText }) => {
      try {
        const parsed = parseCartText(rawText);
        return { content: [{ type: "text", text: formatParsedCartResult(parsed) }] };
      } catch (err) {
        return formatToolError(err);
      }
    },
  );

  // Tool 8: audit_grocery_cart
  server.registerTool(
    "audit_grocery_cart",
    {
      title: "Audit Pasted Grocery Cart Against Store Offers",
      description:
        "Parse raw pasted supermarket cart webpage text and compare every line item against available offers across competing retailers, showing comparable product subtotals before delivery. Partial and conditional baskets have no total savings comparison.",
      inputSchema: {
        rawText: z
          .string()
          .min(1)
          .describe("Raw copied webpage text (markdown links or plain text) from a supermarket cart page."),
        country: COUNTRY_ENUM.optional().describe(
          `Optional ISO country code override (${COUNTRY_LIST_DESC}). Auto-detected from cart text when omitted.`,
        ),
        area: AREA_ENUM.optional().describe(
          "Optional South African province slug override (defaults to detected branch area or western-cape).",
        ),
        retailers: z
          .union([z.array(z.string().min(1)), z.string().min(1)])
          .optional()
          .describe(
            'Optional retailer slugs to compare against (array or comma-separated string, e.g. ["pnp","checkers","woolworths"]).',
          ),
        ...LOCATION_INPUT,
        includeDelivery: z
          .boolean()
          .optional()
          .describe("Whether to include standard SA retailer delivery fees in single-store and split totals."),
      },
      annotations: {
        readOnlyHint: true,
        openWorldHint: true,
      },
    },
    async ({ rawText, country, area, retailers, includeDelivery, ...location }) => {
      try {
        const retailerList = Array.isArray(retailers)
          ? retailers
          : typeof retailers === "string"
            ? retailers
                .split(",")
                .map((s) => s.trim())
                .filter(Boolean)
            : undefined;
        const result = await auditCart(getClient(), rawText, {
          clientSource: "mcp",
          ...location,
          country: country ? (normalizeCountryCode(country) ?? country) : undefined,
          area: area as AreaSlug | undefined,
          retailers: retailerList,
          includeDeliveryFees: includeDelivery,
        });
        return { content: [{ type: "text", text: formatCartAuditResult(result) }] };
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
      description: `Full OpenAPI 3.1.0 JSON schema for the AZ Labs Grocery Data API (${TOTAL_STORE_COUNT} stores across ${COUNTRY_COUNT} countries).`,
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
      title: "AZ Labs Grocery Comparison Agent Guide",
      description: `Best practices for AI agents comparing grocery prices across ${TOTAL_STORE_COUNT} stores in ${COUNTRY_COUNT} countries, interpreting stock/barcode states, and citing pricedAt & buy links.`,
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
