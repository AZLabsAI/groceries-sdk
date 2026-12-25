<p>
  <a href="https://azlabs.ai/products/grocery-api">
    <img src="https://azlabs.ai/brand/cobalt/symbol-round-512.png" alt="AZ Labs" width="96" height="96" />
  </a>
</p>

# `@azlabsai/groceries-mcp`

Optional **Model Context Protocol (MCP)** server for the **[AZ Labs Groceries API](https://azlabs.ai/products/grocery-api)**: catalogue prices, advertised promotions, historical observations, barcode matching and basket optimization across **330 stores in 32 countries** (`ZA`, `US`, `CA`, `FR`, `GB`/`UK`, `AU`, `DE`, `NL`, `ES`, `IE`, `NZ`, `CH`, `SG`, `SE`, `IT`, `AE`, `BE`, `AT`, `NO`, `DK`, `FI`, `IL`, `CZ`, `PL`, `HU`, `RU`, `JP`, `TW`, `HK`, `TH`, `PH`, `MX`) and **24 currencies** (`ZAR`, `USD`, `GBP`, `CAD`, `AUD`, `EUR`, `NZD`, `CHF`, `SGD`, `SEK`, `AED`, `NOK`, `DKK`, `ILS`, `CZK`, `PLN`, `HUF`, `RUB`, `JPY`, `TWD`, `HKD`, `THB`, `PHP`, `MXN`).

## Connect with npm

Use Node 18+ to print a client configuration for the [published server](https://www.npmjs.com/package/@azlabsai/groceries-mcp). Merge the output into your settings and restart the client. Replace `cursor` with `claude-code`, `claude-desktop`, `codex`, `vscode` or `windsurf` as needed.

```bash
npx -y @azlabsai/groceries-mcp@1.1.2 install cursor --npx
```

To use the CLI instead, install it with `npm install -g @azlabsai/groceries` and add the skill with `npx skills add AZLabsAI/groceries-sdk`. See the [repo README](https://github.com/AZLabsAI/groceries-sdk#readme).

Get a free API key (`sk-azl-live-...`) at [https://azlabs.ai/account](https://azlabs.ai/account).

## Reading prices

Version 1.1.0 includes price filters, recovery, history and partial refund details. Search and compare support `recovery: false` to omit other retailers and last-known prices. Keep previews separate, preserve `sourceAttribution` and treat historical stock as unknown. A listing under `recovery.alternatives` belongs to its own retailer. It cannot establish a match at a requested store.

Empty live price lookups cost zero credits after settlement. A basket charges only priced lines, so check both charged and returned counts. HTTP 429 can indicate a short-term attempt limit. Respect the displayed retry delay.

Read `sourceKind` on each offer. A `promotion` is an advertised price. An `observation` is historical, even if the request just ran. Quote `observedAt` when available. `fetchedAt` only records retrieval. Flag `cacheStatus: stale` and include `cacheAgeSeconds` when present. Use `priceLocation` before the retailer summary in `pricedAt`. Check `storeSelection.applied`, `storeSelection.defaultsUsed` and notices before calling a price local.

The compare, search, product, basket and cart audit tools accept `postcode` and `storeId` where supported. For example, request `"postcode": "7806", "storeId": "WC21"` for Pick n Pay Constantia.

## Tools & Resources

### Ten tools

For historical prices, pass either `query` or `productId` with optional `country`, `store`, `area`, `size`, `priceLocation`, `from`, `to` and `limit`. Missing days have no record. Keep public basket editions separate from account captures. History is read-only and costs one credit per successful call. This server has no watchlist tools.

| Tool | Description |
| --- | --- |
| `get_grocery_price_history`  | Read dated prices from account captures and public basket editions. |
| `compare_grocery_prices` | Compare prices across covered retailers in any of 32 countries (`cheapestStores` vs `lowestPriceStores`, savings, `pricedAt`, buy links). |
| `search_grocery_products` | Search products at one store (e.g. `pnp`, `checkers`, `za_spar`, `de_rewe`, `no_meny`) or `all` across 32 countries. |
| `lookup_grocery_barcode` | Verify an EAN-8, UPC-A, EAN-13, or GTIN-14 barcode across South African retailers with full `lookup.retailers` provenance. |
| `optimize_grocery_basket` | Optimize 1–15 shopping list or recipe items with single-store totals and optimal multi-store split savings in any of 32 countries. |
| `get_grocery_product` | Look up one product by its retailer `productId`. |
| `list_grocery_stores` | Inspect supported retailers, pricing/stock/barcode capabilities, and plan coverage for any country (0 quota cost). |
| `get_grocery_starters` | Offline sample search, compare and basket queries for any of the 32 markets (no key or quota); examples are not prices or availability. |
| `parse_grocery_cart` | Deterministically parse raw pasted supermarket cart webpage text with zero API key or quota cost. |
| `audit_grocery_cart` | Parse pasted cart webpage text and compare all items side-by-side against available offers. |

### 2 MCP Resources

- `azlabs://grocery/openapi`, Full OpenAPI 3.1.0 specification (`application/json`).
- `azlabs://grocery/guide`, Agent instructions for accurate grocery comparisons (`text/markdown`).

## Environment Variables

- `AZLABS_API_KEY` (required for live API calls; aliases `GROCERY_API_KEY` and `AZLABS_GROCERY_API_KEY` are also supported, checked in that order: `GROCERY_API_KEY`, `AZLABS_GROCERY_API_KEY`, `AZLABS_API_KEY`)
- `GROCERY_API_BASE_URL` (optional; defaults to `https://azlabs.ai/api/v1/grocery`)

---

## Connect a client to a source build

Build the server from the [source repository](https://github.com/AZLabsAI/groceries-sdk) with Node 22 or newer. The first command below prints a local configuration with absolute paths. Merge its output into the client's configuration and restart the client.

```bash
git clone https://github.com/AZLabsAI/groceries-sdk.git
cd groceries-sdk
npm ci && npm run build
node packages/mcp/dist/cli.js install cursor
```

Replace `cursor` with `claude-code`, `claude-desktop`, `codex`, `vscode` or `windsurf`. Run `node packages/mcp/dist/cli.js` with no arguments to start a stdio server.

Compare accepts 1–10 products per retailer and search accepts 1–20. Use a comma-separated `store` for both. Search, compare, product lookup, basket optimization and cart audits accept `requireExact`, `maxObservationAgeDays` (0–365) and `maxCacheAgeSeconds` (0–86400). Barcode lookup accepts both age limits. Check `locationStatus`, `offerTerms`, `priceStatus` and `errors` before quoting prices. Cart audits compare complete product subtotals before delivery and exclude substitutes, unconfirmed stock and member-only prices.

Ask your client to call `get_grocery_starters` with `country: "DE"` to check the connection without an API key or live request. The output contains sample queries in EUR. For live data, use the client's private environment or credential prompt. Never commit an API key. See the [client paths and prompts](https://github.com/AZLabsAI/groceries-sdk/tree/main/examples/mcp).

### Lovable & Bolt

For browser-hosted AI builders (**Lovable**, **Bolt.new**, v0, Replit) that generate full-stack TypeScript apps:

1. Add `@azlabsai/groceries` to your project (`npm install @azlabsai/groceries@1.1.0`) and set `AZLABS_API_KEY` as a backend secret/environment variable.
2. Point the builder at the live OpenAPI 3.1.0 spec (`https://azlabs.ai/api/v1/grocery/openapi.json`) or `llms.txt` (`https://gitlab.com/azlabs-ai/groceries-sdk/-/raw/main/llms.txt`) so it scaffolds typed server routes calling `createGroceryClient({ apiKey: process.env.AZLABS_API_KEY! })`.
3. Never expose `AZLABS_API_KEY` in client-side browser bundles, proxy calls through a server route or Edge Function.

## Example Prompts

- *"Where is 2L Coke cheapest in Gauteng right now? Include buy links and say which store the prices are for."*
- *"Optimize this Western Cape grocery list including delivery fees: 2x Albany Brown Bread 700g, Clover Full Cream Milk 2L, Jungle Oats 1kg, Nescafe Classic 200g."*
- *"Check barcode 5449000009067 across retailers and tell me how each retailer was verified."*

## Links

- Documentation & Pricing: [https://azlabs.ai/products/grocery-api](https://azlabs.ai/products/grocery-api)
- Free API Keys: [https://azlabs.ai/account](https://azlabs.ai/account)
- GitHub: [https://github.com/AZLabsAI/groceries-sdk](https://github.com/AZLabsAI/groceries-sdk)
- GitLab: [https://gitlab.com/azlabs-ai/groceries-sdk](https://gitlab.com/azlabs-ai/groceries-sdk)
- Live OpenAPI spec: [https://azlabs.ai/api/v1/grocery/openapi.json](https://azlabs.ai/api/v1/grocery/openapi.json)
