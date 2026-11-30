# `@azlabs/groceries`

Official zero-dependency TypeScript & JavaScript SDK for the **[AZ Labs South Africa Grocery Data API](https://azlabs.ai/products/grocery-api)** — live catalogue prices, pack-size normalization, GS1 barcode lookup, and smart basket optimization across **Pick n Pay, Checkers, Woolworths, Shoprite, and Makro**.

- Zero runtime dependencies (uses standard `fetch` — works in Node 18+, Cloudflare Workers, Vercel Edge, Deno, Bun, and browsers)
- Dual ESM + CJS builds with full TypeScript declarations
- Typed errors (`AzLabsError`, `AzLabsAuthError`, `AzLabsRateLimitError`, `AzLabsValidationError`, `AzLabsNotFoundError`)
- Parsed rate-limit & credit-refund metadata on every response (`rateLimit`)
- Bounded exponential backoff retries on transient `5xx` and network errors (never retries `4xx` or `429`)

## Install

```bash
npm install @azlabs/groceries
```

Get a free API key (`sk-azl-live-...`) at [https://azlabs.ai/dashboard](https://azlabs.ai/dashboard).

## Quickstart

```ts
import { createGroceryClient, AzLabsRateLimitError } from "@azlabs/groceries";

const groceries = createGroceryClient({
  apiKey: process.env.GROCERY_API_KEY!,
});

// 1. Compare prices across retailers
const comparison = await groceries.compare("2L Coke", {
  area: "western-cape",
  limit: 5,
});

for (const match of comparison.matches) {
  console.log(match.name, {
    cheapestInStock: match.cheapestStores,
    lowestPrice: match.lowestPriceStores,
    savingZar: match.saving,
  });
}

console.log("Remaining today:", comparison.rateLimit.remaining);

// 2. Optimize a multi-item basket or recipe
const basket = await groceries.optimizeBasket({
  items: [
    "Clover Full Cream Milk 2L",
    { query: "Albany Superior Brown Bread 700g", quantity: 2 },
    "Jungle Oats 1kg",
  ],
  area: "gauteng",
  includeDeliveryFees: true,
});

console.log("Best single store:", basket.singleStoreOptions[0]);
console.log("Optimal split total (ZAR):", basket.optimalSplitBasket.totalZar);

// 3. Look up an exact barcode (EAN-8, UPC-A, EAN-13, GTIN-14)
const barcode = await groceries.lookupBarcode("5449000009067", {
  area: "western-cape",
});
console.log("Found:", barcode.found, "Per retailer:", barcode.lookup.retailers);
```

## API Methods

| Method | Endpoint | Description |
| --- | --- | --- |
| `compare(query, options?)` | `GET /compare` | Pair identical products across retailers and identify `cheapestStores` and `lowestPriceStores`. |
| `search(query, options?)` | `GET /search` | Search one store (`pnp`, `checkers`, `shoprite`, `woolworths`, `makro`) or `all`. |
| `getProduct(store, id, options?)` | `GET /products` | Look up one product by its retailer `productId`. |
| `lookupBarcode(ean, options?)` | `GET /barcode/{ean}` | Verify an EAN-8 / UPC-A / EAN-13 / GTIN-14 across retailers with `lookup.retailers` provenance. |
| `listStores(options?)` | `GET /stores` | List retailers, pricing/stock capabilities, and plan coverage (0 quota cost). |
| `optimizeBasket(request, options?)` | `POST /optimize-basket` | Rank single-store totals and optimal multi-store split for up to 15 items (live or BYO-payload). |
| `comparePayload(request, options?)` | `POST /compare-payload` | Normalize pack sizes, compute unit prices, and match caller-supplied store payloads. |

## Areas (`AreaSlug`)

`western-cape` (default), `gauteng`, `kwazulu-natal`, `eastern-cape`, `free-state`, `limpopo`, `mpumalanga`, `north-west`, `northern-cape`.

## Rate Limits & Errors

Every response includes `rateLimit`:

```ts
{
  limit: number | null;
  remaining: number | null;
  monthlyRemaining: number | null;
  monthlyLimit: number | null;
  monthlyReset: string | null;
  creditsRefunded: boolean;
  creditsCharged: number | null;
}
```

Handle errors cleanly:

```ts
try {
  await groceries.compare("2L Coke");
} catch (err) {
  if (err instanceof AzLabsRateLimitError) {
    console.error("Rate limited. Retry after seconds:", err.retryAfterSeconds);
  }
}
```

## Links

- Documentation & Pricing: [https://azlabs.ai/products/grocery-api](https://azlabs.ai/products/grocery-api)
- Free API Keys: [https://azlabs.ai/dashboard](https://azlabs.ai/dashboard)
- Monorepo & MCP Server: [https://gitlab.com/azlabs-ai/groceries-sdk](https://gitlab.com/azlabs-ai/groceries-sdk)
