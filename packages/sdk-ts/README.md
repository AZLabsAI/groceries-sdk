<p>
  <a href="https://azlabs.ai/products/grocery-api">
    <img src="https://azlabs.ai/brand/cobalt/symbol-round-512.png" alt="AZ Labs" width="96" height="96" />
  </a>
</p>

# `@azlabsai/groceries`

[Country tutorials](https://azlabs.ai/guides/grocery-api-integration) · [MCP setup](https://github.com/AZLabsAI/groceries-sdk/tree/main/examples/mcp) · [n8n, Make and Zapier](https://github.com/AZLabsAI/groceries-sdk/tree/main/examples/automations)

Official **CLI** and zero-dependency TypeScript & JavaScript SDK for the **[AZ Labs Groceries API](https://azlabs.ai/products/grocery-api)**: supermarket prices, basket optimization and barcode matching across **340 stores in 32 countries** (`ZA`, `US`, `CA`, `FR`, `GB`/`UK`, `AU`, `DE`, `NL`, `ES`, `IE`, `NZ`, `CH`, `SG`, `SE`, `IT`, `AE`, `BE`, `AT`, `NO`, `DK`, `FI`, `IL`, `CZ`, `PL`, `HU`, `RU`, `JP`, `TW`, `HK`, `TH`, `PH`, `MX`) and **24 currencies** (`ZAR`, `USD`, `GBP`, `CAD`, `AUD`, `EUR`, `NZD`, `CHF`, `SGD`, `SEK`, `AED`, `NOK`, `DKK`, `ILS`, `CZK`, `PLN`, `HUF`, `RUB`, `JPY`, `TWD`, `HKD`, `THB`, `PHP`, `MXN`).

- `azlabs-groceries` CLI (Node 18+) and an Agent Skill, see [the repo README](https://github.com/AZLabsAI/groceries-sdk#1-cli--agent-skill-start-here)
- Zero runtime dependencies (uses standard `fetch`, works in Node 18+, Cloudflare Workers, Vercel Edge, Deno, Bun, and browsers)
- Dual ESM + CJS builds with full TypeScript declarations
- Typed errors (`AzLabsError`, `AzLabsAuthError`, `AzLabsRateLimitError`, `AzLabsValidationError`, `AzLabsNotFoundError`)
- Parsed rate-limit & credit-refund metadata on every response (`rateLimit`)
- Bounded exponential backoff retries that avoid charging twice (never retries `4xx` or `429`); see [Timeouts and retries](#timeouts-and-retries)

## Install

Install the [npm package](https://www.npmjs.com/package/@azlabsai/groceries) locally for your project or globally for the CLI.

```bash
npm install @azlabsai/groceries@1.1.0      # SDK
npm install -g @azlabsai/groceries         # also puts the `azlabs-groceries` CLI on your PATH
```

Version 1.1.0 includes history, watchlists, price filters, typed recovery and returned credit counts. To build from source instead, use Node 22+:

```bash
git clone https://github.com/AZLabsAI/groceries-sdk.git
cd groceries-sdk
npm ci && npm run build
npm pack ./packages/sdk-ts
```

Get a free API key (`sk-azl-live-...`) at [https://azlabs.ai/account](https://azlabs.ai/account).

## CLI

```bash
azlabs-groceries starters --country DE --json  # offline, no key required
# For live commands set AZLABS_API_KEY in your private environment.
azlabs-groceries stores --country NO
azlabs-groceries compare "2L Coke" --area gauteng
azlabs-groceries compare "Vollmilch" --country DE
azlabs-groceries search "full cream milk" --retailers pnp,checkers --limit 3
azlabs-groceries audit-cart --file cart.txt --json
azlabs-groceries barcode 5449000009067
azlabs-groceries basket "Clover Milk 2L" "2x Albany Brown Bread 700g" --delivery
azlabs-groceries product pnp 000000000000123456_EA
azlabs-groceries openapi
```

Add `--json` for raw JSON. Exit codes: `0` ok, `1` API or network error, `2` usage error. The CLI lives in a separate bundle (`dist/cli.js`); the library entry (`dist/index.*`) never includes it, so it stays safe for browsers, Edge and Workers.

Install the matching Agent Skill with `npx skills add AZLabsAI/groceries-sdk`.

These additional commands are shown from a source build at the repository root. They also work with the standalone CLI from the [installers](https://github.com/AZLabsAI/groceries-sdk#1-cli--agent-skill-start-here).

```bash
node packages/sdk-ts/dist/cli.js history "milk" --retailers pnp --limit 10
node packages/sdk-ts/dist/cli.js compare "Milk 2L" --postcode 7806 --require-exact --max-cache-age-seconds 300
```

## Quickstart

```ts
import { createGroceryClient, AzLabsRateLimitError } from "@azlabsai/groceries";

const groceries = createGroceryClient({
  apiKey: process.env.AZLABS_API_KEY!,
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

All of these methods ship in npm 1.1.0.

| Method | Endpoint | Description |
| --- | --- | --- |
| `compare(query, options?)` | `GET /compare` | Pair identical products across retailers and identify `cheapestStores` and `lowestPriceStores`. |
| `search(query, options?)` | `GET /search` | Search one store (e.g. `pnp`, `checkers`, `za_spar`, `de_rewe`, `no_meny`) or `all` in any of 32 countries. |
| `getProduct(store, id, options?)` | `GET /products` | Look up one product by its retailer `productId`. |
| `lookupBarcode(ean, options?)` | `GET /barcode/{ean}` | Verify an EAN-8 / UPC-A / EAN-13 / GTIN-14 across retailers with `lookup.retailers` provenance. |
| `listStores(options?)` | `GET /stores` | List retailers, pricing/stock capabilities, and plan coverage (0 quota cost). |
| `optimizeBasket(request, options?)` | `POST /optimize-basket` | Rank single-store totals and optimal multi-store split for up to 15 items (live or BYO-payload). |
| `comparePayload(request, options?)` | `POST /compare-payload` | Normalize pack sizes, compute unit prices, and match caller-supplied store payloads. |
| `getPriceHistory(filters)` | `GET /price-history` | Read dated records for either `q` or `productId` (one credit). |
| `listWatchlists()` | `GET /watchlists` | Read lists, monitoring status, limits and verified webhook origin. |
| `createWatchlist(input)` | `POST /watchlists` | Create a named list, paused by default. |
| `updateWatchlist(input)` | `PATCH /watchlists` | Send `id` and the fields to change. |
| `deleteWatchlist(input)` | `DELETE /watchlists` | Remove the list, its products and associated alerts. |

### Stored prices and monitoring

`await groceries.getPriceHistory({ q: "milk", store: "pnp", limit: 10 })` reads up to ten records. Filter by `country`, `area`, `size`, `priceLocation`, `from` and `to`. The inclusive window defaults to 90 days and allows 366. If `truncated` is true, narrow the filters. A public basket record (`origin: "basket"`) does not establish an account search.

For a watchlist, supply `name` and optionally `items` containing the exact `store` and `productId` from an authenticated catalogue search in the last 30 days. The server verifies every new selection. Inspect `monitoringEnabled`, `limits` and the list's `enabled` flag before expecting checks. Watchlist checks have a separate allowance.

Pass the latest `updatedAt` as `expectedUpdatedAt` on edits and deletions. Omit `items` to preserve products. An array replaces the entire list and removes alerts for dropped products. To enable webhook delivery, confirm the current `webhookOrigin` before passing its `webhookRevision` with `webhookEnabled: true`. Updates also require `expectedUpdatedAt` for this change. The SDK never retries watchlist mutations automatically.

## Countries (32 countries, 340 stores)

Use `getMarketStarters("DE")` or `azlabs-groceries starters --country DE --json` to get offline search (`chips`), compare (`comparisons`), and basket examples in the market's currency. Examples do not assert prices or availability. `UK` is accepted for `GB`.

`ZA` (9), `US` (39), `CA` (33), `FR` (10), `GB`/`UK` (10), `AU` (10), `DE` (9), `NL` (8), `ES` (8), `IE` (9), `NZ` (7), `CH` (8), `SG` (7), `SE` (9), `IT` (9), `AE` (8), `BE` (9), `AT` (7), `NO` (12), `DK` (10), `FI` (12), `IL` (8), `CZ` (10), `PL` (9), `HU` (10), `RU` (4), `JP` (7), `TW` (5), `HK` (15), `TH` (9), `PH` (11), `MX` (11).

Currencies: `ZAR`, `USD`, `GBP`, `CAD`, `AUD`, `EUR`, `NZD`, `CHF`, `SGD`, `SEK`, `AED`, `NOK`, `DKK`, `ILS`, `CZK`, `PLN`, `HUF`, `RUB`, `JPY`, `TWD`, `HKD`, `THB`, `PHP`, `MXN`.

## Areas (`AreaSlug`, South Africa only)

`western-cape` (default), `gauteng`, `kwazulu-natal`, `eastern-cape`, `free-state`, `limpopo`, `mpumalanga`, `north-west`, `northern-cape`.

## Where a price came from

Keep search and compare `recovery.alternatives.products` under their own retailer names. The optional `preview` flag limits the result to a sample and gives no additional store access. Treat `lastKnownPrices` as historical only. Keep each listing's `sourceAttribution`, original date and location. Use `{ recovery: false }` or CLI `--no-recovery` to omit these extra results. The reason and charge stay the same.

Empty live price lookups cost zero credits after settlement. Live baskets reserve one credit per line and charge only priced lines. A refund can be partial. Check both counts and the settlement status. HTTP 429 with `attempt_limit_reached` means wait for `retryAfterSeconds` even if the plan has credits left.

Use one comma-separated `store` for a group of retailers. Compare accepts 1–10 results per retailer and search accepts 1–20. Search, compare, product lookup, basket optimization and cart audits accept `requireExact`, `maxObservationAgeDays` (0–365) and `maxCacheAgeSeconds` (0–86400). Barcode lookup accepts both age limits. Check `locationStatus` and `errors` for stores excluded by your filters.

Use the response `currency` even for basket amounts ending in `Zar`. Inspect `offerTerms` for minimum quantities, validity dates and membership conditions. Cart audits use confirmed shelf prices for the same product and pack. Comparisons exclude delivery and require complete, reconciled baskets with explicit quantities. A null `verifiedSavingsVsBestSingleStoreZar` means there was no complete confirmed comparison. The legacy numeric field returns zero in this case.

Use `formatPriceEvidence(offer)` to display the source, observation date, retrieval time, cache information and location. Read `sourceKind` on each offer. A `promotion` is an advertised price. An `observation` is historical, even if the request just ran. Quote `observedAt` when available. `fetchedAt` only records retrieval. Flag `cacheStatus: stale` and include `cacheAgeSeconds` when present. Use `priceLocation` before the retailer summary in `pricedAt`. Check `storeSelection.applied`, `storeSelection.defaultsUsed` and notices before calling a price local.

Pass `{ postcode: "7806", storeId: "WC21" }` to search, compare, product lookup or basket optimization where supported. The CLI accepts `--postcode 7806 --store-id WC21`.

## Timeouts and retries

The default timeout is 45 seconds per attempt. The server can take 20 seconds on a search or compare, and a request you stop waiting for can still be charged.

When you leave `maxRetries` unset, a request that spends credits is retried (up to twice) only when the failed attempt was not charged: the connection was never established, or a `5xx` response reports `X-AZL-Credits-Charged: 0`. Timeouts, dropped connections, pending refunds and `5xx` responses without that header are returned to you. Store and watchlist reads are free and are still retried. Watchlist writes are never retried.

Your own settings are used as given. Setting `maxRetries` retries every timeout, network error and `5xx` up to that number, and **each attempt may be charged**. Use `maxRetries: 0` to disable retries. A `timeoutMs` below 20000 can abandon requests that are still charged.

**Changelog (unreleased, source build):** the default timeout rose from 15 to 45 seconds, and default retries no longer replay requests that may have been charged. Published releases up to 1.1.0 keep the old behavior; pass `timeoutMs: 45000, maxRetries: 0` with them.

## Rate Limits & Errors

Every response includes `rateLimit`. `creditsRefunded` can indicate a partial refund, so check `creditsCharged` for the amount charged. The optional fields below give the returned count and settlement status.

```ts
{
  limit: number | null;
  remaining: number | null;
  monthlyRemaining: number | null;
  monthlyLimit: number | null;
  monthlyReset: string | null;
  creditsRefunded: boolean;
  creditsCharged: number | null;
  creditsReturned?: number;
  retryAfterSeconds?: number;
  creditStatus?: string;
  refundPending?: boolean;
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
- Free API Keys: [https://azlabs.ai/account](https://azlabs.ai/account)
- GitHub: [https://github.com/AZLabsAI/groceries-sdk](https://github.com/AZLabsAI/groceries-sdk)
- GitLab: [https://gitlab.com/azlabs-ai/groceries-sdk](https://gitlab.com/azlabs-ai/groceries-sdk)
