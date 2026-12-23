<p>
  <a href="https://azlabs.ai/products/grocery-api">
    <img src="https://azlabs.ai/brand/cobalt/symbol-round-512.png" alt="AZ Labs" width="96" height="96" />
  </a>
</p>

# AZ Labs Groceries API: CLI, Agent Skill, TypeScript & Python SDKs, and optional MCP Server

Catalogue prices, advertised promotions and historical observations, basket optimization and barcode matching across **340 stores in 32 countries**: `ZA` (9, incl. SPAR SA), `US` (39), `CA` (33), `FR` (10), `GB`/`UK` (10), `AU` (10), `DE` (9), `NL` (8), `ES` (8), `IE` (9), `NZ` (7), `CH` (8), `SG` (7), `SE` (9), `IT` (9), `AE` (8), `BE` (9), `AT` (7), `NO` (12), `DK` (10), `FI` (12), `IL` (8), `CZ` (10), `PL` (9), `HU` (10), `RU` (4), `JP` (7), `TW` (5), `HK` (15), `TH` (9), `PH` (11), `MX` (11), across **24 currencies** (`ZAR`, `USD`, `GBP`, `CAD`, `AUD`, `EUR`, `NZD`, `CHF`, `SGD`, `SEK`, `AED`, `NOK`, `DKK`, `ILS`, `CZK`, `PLN`, `HUF`, `RUB`, `JPY`, `TWD`, `HKD`, `THB`, `PHP`, `MXN`). Use it from the **CLI + Agent Skill** (lowest token overhead), the **TypeScript** and **Python** SDKs, or an optional **MCP server**.

[![OpenAPI 3.1.0](https://img.shields.io/badge/OpenAPI-3.1.0-6BA539?logo=openapiinitiative&logoColor=white)](./openapi/grocery-api-v1.openapi.json)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)

- Product page: https://azlabs.ai/products/grocery-api
- GitHub: https://github.com/AZLabsAI/groceries-sdk
- GitLab: https://gitlab.com/azlabs-ai/groceries-sdk
- Live OpenAPI 3.1 spec: https://azlabs.ai/api/v1/grocery/openapi.json

> **Free API keys:** create a key (`sk-azl-live-...`) in 30 seconds at **https://azlabs.ai/account**. Public retail prices are passed through at **R0.00**.

---

## Install

Choose the command for your project. Use Node 18+ for npm or Python 3.10+ in a virtual environment for pip.

| What you need | Command |
| --- | --- |
| [TypeScript or JavaScript SDK](https://www.npmjs.com/package/@azlabsai/groceries) | `npm install @azlabsai/groceries@1.1.0` |
| [Python SDK](https://pypi.org/project/azlabs-groceries/) | `python -m pip install azlabs-groceries==1.0.3` |
| CLI only | `npm install -g @azlabsai/groceries` |
| [MCP server](https://www.npmjs.com/package/@azlabsai/groceries-mcp) configuration for Cursor | `npx -y @azlabsai/groceries-mcp@1.1.1 install cursor --npx` |

PyPI **1.0.3**, npm **`@azlabsai/groceries@1.1.0`** and npm **`@azlabsai/groceries-mcp@1.1.1`** include price history, price filters, recovery and partial refund details (PyPI 1.0.3 also raises the default timeout to 45 seconds and stops replaying possibly charged requests). Only the TypeScript and Python SDKs manage watchlists.

## Packages in This Monorepo

| Package | Path | Runtime | Purpose |
| --- | --- | --- | --- |
| **CLI `azlabs-groceries`** (in `@azlabsai/groceries`) | [`packages/sdk-ts`](./packages/sdk-ts) | Node 18+ | Compare, search, history, barcode, basket, parse-cart, audit-cart, product, stores, starters, openapi |
| **Agent Skill `azlabs-groceries`** | [`skills/azlabs-groceries`](./skills/azlabs-groceries/SKILL.md) | Any coding agent | Teaches agents the CLI, safe key handling and answer rules |
| **`@azlabsai/groceries`** | [`packages/sdk-ts`](./packages/sdk-ts) | Node 18+, Edge, Workers, Browser | Zero-dependency TypeScript SDK (ESM + CJS + `.d.ts`) |
| **`azlabs-groceries`** (Python) | [`packages/sdk-py`](./packages/sdk-py) | Python 3.10+ (`httpx>=0.27`) | Sync and async typed Python SDK |
| **`@azlabsai/groceries-mcp`** | [`packages/mcp`](./packages/mcp) | Node 18+ | Optional MCP server (10 tools, 2 resources) |
| **OpenAPI 3.1.0 spec** | [`openapi/grocery-api-v1.openapi.json`](./openapi/grocery-api-v1.openapi.json) | Any codegen tool | Synced from the live spec URL above |

The CLI, SDKs and MCP server identify their requests with the `X-AZLabs-Client` header. Its only values are `cli`, `sdk` and `mcp`. It contains no user or device identifier. The TypeScript SDK omits it on cross-origin browser requests to preserve existing CORS settings.

## Missing prices and returned credits

Read `rateLimit.creditsCharged` for the charge and `rateLimit.creditsReturned` (Python `rate_limit.credits_returned`, or HTTP header `X-AZL-Credits-Returned`) for the returned count. A partial refund can have both `creditsCharged` and `creditsReturned`.

Search and compare can return `recovery.reason`, `recovery.message` and `recovery.alternatives` from other retailers in the same country. A preview does not grant access to that retailer. Keep `lastKnownPrices` separate as historical evidence with unknown current stock. Preserve the original retailer, date, location and `sourceAttribution`. Neither group enters the requested results, rankings or charges. To omit both groups, use `--no-recovery`, `recovery: false` in TypeScript or MCP, `recovery=False` in Python, or `recovery=false` in HTTP.

A live search, comparison, product or barcode lookup with no usable requested price costs zero credits after settlement. A usable unpaired price can count. Live baskets reserve one credit per line and charge only priced lines. A partial refund can have both `creditsCharged` and `creditsReturned`. On HTTP 429 wait for `Retry-After`. The separate `attempt_limit_reached` limit can apply even with credits remaining.

## Reading a price

Read `sourceKind` on each offer. A `promotion` is an advertised price. An `observation` is historical, even if the request just ran. Quote `observedAt` when available. `fetchedAt` only records retrieval. Flag `cacheStatus: stale` and include `cacheAgeSeconds` when present. Use `priceLocation` before the retailer summary in `pricedAt`. Check `storeSelection.applied`, `storeSelection.defaultsUsed` and notices before calling a price local.

A retailer with `sourceKind: mixed` can return offers from different feeds. A `catalogue` offer may include a discount. Treat `sample` as an example and `unknown` as unverified, including caller-supplied prices. A cache miss gives no guarantee about the age of the original price. Basket totals can combine sources and dates.

For example, run `azlabs-groceries compare "Milk 2L" --postcode 7806 --store-id WC21`. The TypeScript SDK and MCP tools use `postcode` and `storeId`. Python and the HTTP API use `postcode` and `store_id`. Supported calls are search, compare, South African product lookup and basket optimization, plus CLI and MCP cart audits. A branch can supply a reference price even when it cannot deliver to the requested postcode.

## Price filters and cart audits

Pass multiple retailer IDs in a single `store` value, for example `pnp,checkers`. The CLI uses `--retailers pnp,checkers`. Compare accepts 1–10 products per store and search accepts 1–20. Use `currency` for all amounts including basket fields ending in `Zar`.

| CLI | TypeScript and MCP | HTTP and Python |
| --- | --- | --- |
| `--require-exact` | `requireExact` | `require_exact` |
| `--max-observation-age-days` | `maxObservationAgeDays` | `max_observation_age_days` (0–365) |
| `--max-cache-age-seconds` | `maxCacheAgeSeconds` | `max_cache_age_seconds` (0–86400) |

Search, compare, product lookup, basket optimization and cart audits accept all three. Barcode lookup accepts the two age limits. Check `locationStatus`, `offerTerms` and `errors` before quoting a price. Cart audits exclude substitutions and unconfirmed stock from totals. They compare product subtotals before delivery only for complete baskets with reconciled, explicit quantities. A null split saving means there is no comparable complete result.

## Price history and watchlists

Available in PyPI **1.0.3**, npm **`@azlabsai/groceries@1.1.0`**, npm **`@azlabsai/groceries-mcp@1.1.1`**, and the standalone CLI (`azlabs-groceries history`).

Run `azlabs-groceries history "milk" --country ZA --retailers pnp --limit 10` to read stored records. Use `--product-id` in place of the query for one retailer ID. The SDK equivalents are `getPriceHistory({ q: "milk", store: "pnp" })` and `get_price_history(q="milk", store="pnp")`. MCP exposes `get_grocery_price_history` with `query` or `productId`. Each successful history request costs one credit.

Check the origin of every record. History combines account captures with public basket editions. A missing day means there is no record for that day. Compare like sizes and locations, and narrow the filters when `truncated` is true.

The [TypeScript](./packages/sdk-ts/README.md) and [Python](./packages/sdk-py/README.md) clients can list, create, update and delete watchlists. The server checks new products against the account's authenticated catalogue searches from the past 30 days. Examples and public basket prices cannot establish eligibility. New lists default to paused. The CLI and MCP server have no watchlist tools.

## Retailer coverage

**340 stores across 32 countries** (pass `--country <code>`, default `ZA`; `UK` accepted as alias for `GB`): `ZA` (9 stores incl. **SPAR SA** `za_spar`), `US` (39), `CA` (33), `FR` (10), `GB`/`UK` (10), `AU` (10), `DE` (9), `NL` (8), `ES` (8), `IE` (9), `NZ` (7), `CH` (8), `SG` (7), `SE` (9), `IT` (9), `AE` (8), `BE` (9), `AT` (7), `NO` (12), `DK` (10), `FI` (12), `IL` (8), `CZ` (10), `PL` (9), `HU` (10), `RU` (4), `JP` (7), `TW` (5), `HK` (15), `TH` (9), `PH` (11), `MX` (11).

**Currencies (24):** `ZAR`, `USD`, `GBP`, `CAD`, `AUD`, `EUR`, `NZD`, `CHF`, `SGD`, `SEK`, `AED`, `NOK`, `DKK`, `ILS`, `CZK`, `PLN`, `HUF`, `RUB`, `JPY`, `TWD`, `HKD`, `THB`, `PHP`, `MXN`. Run `azlabs-groceries stores --country XX` for each country's retailer ids.

For offline local examples, run `azlabs-groceries starters --country DE --json`. The `chips` list contains search examples, `comparisons` contains compare examples, and `basket` contains basket examples. These are sample queries, not product availability or prices. TypeScript exposes `getMarketStarters("DE")`; Python exposes `get_market_starters("DE")`; MCP exposes `get_grocery_starters`. They cover all 32 markets and accept `UK` as `GB`.

Maintainers can regenerate the SDK snapshots from the adjacent website checkout with `npm run sync:starters` and verify them with `npm run check:starters`. Set `GROCERY_WEBSITE_ROOT` if the website checkout is elsewhere. This sync requires a Node version supporting TypeScript stripping; published clients do not depend on the website checkout.

**Plans:** South Africa Free 3 stores (`pnp`, `checkers`, `woolworths`), Starter 6 (adds `shoprite`, `makro`, `za_spar`), Pro all 9 (adds `za_takealot`, `za_dischem`, `za_clicks`) plus all 32 countries. International: Free 3 flagship stores, Starter up to 8, Pro all stores.

**South African core retailers (5):**
- **Pick n Pay** (`pnp`): catalogue price, promotions, stock, EAN barcodes
- **Checkers** (`checkers`): catalogue and Xtra Savings prices, stock, EAN barcodes
- **Shoprite** (`shoprite`): browse-store prices, promotions, EAN barcodes (no stock published)
- **Woolworths** (`woolworths`): regional pricing zones, branded EAN barcodes (no stock published)
- **Makro** (`makro`): delivery-postcode pricing and availability across all 9 areas (no barcodes published)

**Area slugs (`area`, South Africa only):** `western-cape` (default), `gauteng`, `kwazulu-natal`, `eastern-cape`, `free-state`, `limpopo`, `mpumalanga`, `north-west`, `northern-cape`.

Start with the [country tutorials](https://azlabs.ai/guides/grocery-api-integration), [MCP setup](./examples/mcp) or [n8n, Make and Zapier workflows](./examples/automations). For historical observations, see the [dated datasets](https://azlabs.ai/groceries/datasets) and [Grocery Basket Index](https://azlabs.ai/groceries/basket-index). The [source comparison](https://azlabs.ai/guides/grocery-data-sources) explains when stock and barcode data are available.

---

## 1. CLI + Agent Skill (start here)

The standalone CLI runs on Node 18+ and has no runtime dependencies. Choose the installer for your operating system.

```bash
# macOS / Linux
curl -fsSL https://azlabs.ai/install/groceries.sh | sh
```

```powershell
# Windows (PowerShell 5.1+ or 7+)
irm https://azlabs.ai/install/groceries.ps1 | iex
```

Each installer puts the standalone CLI on your `PATH` and copies the skill to:
- `~/.agents/skills/azlabs-groceries/SKILL.md` (Cursor, Codex, Antigravity, OpenCode, Windsurf, Pi, Aside)
- `~/.claude/skills/azlabs-groceries/SKILL.md` (Claude Code)

macOS/Linux: `~/.local/bin/azlabs-groceries`. Windows: `%LOCALAPPDATA%\azlabs\bin\azlabs-groceries.cmd` (added to your User `PATH`; open a new terminal). The raw files are at https://azlabs.ai/install/azlabs-groceries.mjs and https://azlabs.ai/install/SKILL.md. From a clone, `./install.sh` or `./install.ps1` do the same.

You can also install the skill alone with `npx skills add AZLabsAI/groceries-sdk`, or build from source with `npm ci && npm run build && npm link --workspace=@azlabsai/groceries`.

### Save your API key safely

The CLI reads the key in this order: `--api-key`, `GROCERY_API_KEY`, `AZLABS_GROCERY_API_KEY`, `AZLABS_API_KEY`. Prefer `AZLABS_API_KEY`.

```bash
# Bash. The key stays in your current shell and out of command history.
read -rs -p "AZLABS_API_KEY: " AZLABS_API_KEY && echo
export AZLABS_API_KEY
```

### Commands

```bash
azlabs-groceries stores --country NO                       # retailers and plan coverage (no quota cost)
azlabs-groceries compare "2L Coke" --area gauteng          # one product across retailers (South Africa)
azlabs-groceries compare "Vollmilch" --country DE          # any of 32 countries (UK alias accepted for GB)
azlabs-groceries search "bread" --country ZA --retailers za_spar   # SPAR SA
azlabs-groceries search "full cream milk" --retailers pnp,checkers --limit 3
azlabs-groceries barcode 5449000009067                     # EAN-8, UPC-A, EAN-13, GTIN-14
azlabs-groceries basket "Clover Milk 2L" "2x Albany Brown Bread 700g" --delivery
azlabs-groceries product pnp 000000000000123456_EA         # one product by retailer id
azlabs-groceries openapi                                   # live spec summary, no key needed
```

Add `--json` for machine-readable output. Exit codes: `0` ok, `1` API or network error, `2` usage error.

### One-Shot Agent Setup Prompt

Paste this into Aside, Claude Code, Cursor, Codex, Antigravity, OpenCode, Windsurf or Pi:

```text
Detect my OS and confirm Node.js 18+ is installed. Install the AZ Labs Groceries CLI and Agent Skill:
macOS/Linux: `curl -fsSL https://azlabs.ai/install/groceries.sh | sh`; Windows PowerShell: `irm https://azlabs.ai/install/groceries.ps1 | iex`.
Also run `npx skills add AZLabsAI/groceries-sdk` for my active agent harness. Coverage is 340 stores across 32 countries (ZA, US, CA, FR, GB/UK, AU, DE, NL, ES, IE, NZ, CH, SG, SE, IT, AE, BE, AT, NO, DK, FI, IL, CZ, PL, HU, RU, JP, TW, HK, TH, PH, MX) via `--country`.
Run `azlabs-groceries starters --country DE --json` to verify the install offline.
For live requests, read AZLABS_API_KEY from my environment. If missing, point me to https://azlabs.ai/account and let me set it privately.
```

---

## 2. TypeScript SDK (`@azlabsai/groceries`)

Install the published SDK for the example below.

```bash
npm install @azlabsai/groceries@1.1.0
```

```ts
import { createGroceryClient } from "@azlabsai/groceries";

const groceries = createGroceryClient({ apiKey: process.env.AZLABS_API_KEY! });

const comparison = await groceries.compare("2L Coke", { area: "gauteng", limit: 5 });
for (const match of comparison.matches) {
  console.log({
    name: match.name,
    cheapestInStock: match.cheapestStores,
    lowestPrice: match.lowestPriceStores,
    savingZar: match.saving,
  });
}

const basket = await groceries.optimizeBasket({
  items: ["Clover Full Cream Milk 2L", { query: "Albany Superior Brown Bread 700g", quantity: 2 }, "Jungle Oats 1kg"],
  area: "western-cape",
  includeDeliveryFees: true,
});
console.log("Optimal split basket (ZAR):", basket.optimalSplitBasket.totalZar);
console.log("Quota remaining today:", basket.rateLimit.remaining);
```

## 3. Python SDK (`azlabs-groceries`)

```bash
python -m pip install azlabs-groceries==1.0.3
```

```python
import os
from azlabs_groceries import GroceryClient, BasketItemInput

with GroceryClient(api_key=os.environ["AZLABS_API_KEY"]) as client:
    comparison = client.compare("2L Coke", area="western-cape")
    for match in comparison.matches:
        print(match.name, match.cheapest_stores, match.lowest_price_stores)

    barcode = client.lookup_barcode("5449000009067", area="gauteng")
    print("Found:", barcode.found, "Per retailer:", barcode.lookup.retailers)

    basket = client.optimize_basket(
        items=["2L Coke", BasketItemInput("Albany Brown Bread 700g", quantity=2)],
        area="gauteng",
        include_delivery_fees=True,
    )
    print("Optimal split total (ZAR):", basket.optimal_split_basket.total_zar)
```

Async usage is identical with `async with AsyncGroceryClient(api_key=...) as client:`.

---

## 4. Connect an assistant with MCP

Print a configuration for any of `cursor`, `claude-code`, `claude-desktop`, `codex`, `vscode` and `windsurf`.

```bash
npx -y @azlabsai/groceries-mcp@1.1.1 install cursor --npx
```

Merge the output into your client settings. See [MCP setup](./examples/mcp) for the file locations, a pinned npm launcher and example prompts. Call `get_grocery_starters` with country `DE` to test offline. For live requests set `AZLABS_API_KEY` in the server's environment.

The [MCP server](./packages/mcp) on npm exposes all ten tools (including `get_grocery_price_history`) and two resources. For a workflow with no agent, use the [n8n, Make and Zapier examples](./examples/automations).

### Lovable and Bolt

Install `@azlabsai/groceries` in your backend or Edge routes, store `AZLABS_API_KEY` as a server secret, and give the builder our [`llms.txt`](./llms.txt) or the live OpenAPI URL. Never expose the key in client bundles.

---

## API Endpoints Covered

This table covers PyPI 1.0.3, npm `@azlabsai/groceries@1.1.0`, npm `@azlabsai/groceries-mcp@1.1.1` and the repository builds.

| Endpoint | CLI | TS SDK | Python SDK | MCP Tool |
| --- | --- | --- | --- | --- |
| `GET /compare` | `compare` | `compare()` | `compare()` | `compare_grocery_prices` |
| `GET /search` | `search` | `search()` | `search()` | `search_grocery_products` |
| `GET /products` | `product` | `getProduct()` | `get_product()` | `get_grocery_product` |
| `GET /barcode/{ean}` | `barcode` | `lookupBarcode()` | `lookup_barcode()` | `lookup_grocery_barcode` |
| `GET /stores` | `stores` | `listStores()` | `list_stores()` | `list_grocery_stores` |
| `POST /optimize-basket` | `basket` | `optimizeBasket()` | `optimize_basket()` | `optimize_grocery_basket` |
| `POST /compare-payload` | n/a | `comparePayload()` | `compare_payload()` | n/a |
| `GET /price-history` | `history` | `getPriceHistory()` | `get_price_history()` | `get_grocery_price_history` |
| `GET /watchlists` | n/a | `listWatchlists()` | `list_watchlists()` | n/a |
| `POST /watchlists` | n/a | `createWatchlist()` | `create_watchlist()` | n/a |
| `PATCH /watchlists` | n/a | `updateWatchlist()` | `update_watchlist()` | n/a |
| `DELETE /watchlists` | n/a | `deleteWatchlist()` | `delete_watchlist()` | n/a |

## AI Tool Discovery

- Concise index: [`llms.txt`](./llms.txt)
- Full reference: [`llms-full.txt`](./llms-full.txt)
- Agent Skill: [`skills/azlabs-groceries/SKILL.md`](./skills/azlabs-groceries/SKILL.md)
- Live OpenAPI 3.1.0 spec: https://azlabs.ai/api/v1/grocery/openapi.json

## Local Development

```bash
npm ci
npm run check:openapi
npm run build
npm run typecheck
npm run test
npm run check:packs

cd packages/sdk-py
uv run --isolated --with-editable . --with pytest --with pytest-asyncio pytest -v
uv build
```

## Publishing releases

GitLab is the source repository. The GitHub mirror's [Publish Packages workflow](./.github/workflows/publish.yml) runs manually on `main`. Both registry options default to off. Tags only run verification. Use the reviewed commit on both remotes.

1. Check the npm scope and PyPI project permissions. Configure the GitHub environments `npm-production` and `pypi-production` with the appropriate reviewers. Set up [npm trusted publishing](https://docs.npmjs.com/trusted-publishers/) and [PyPI trusted publishing](https://docs.pypi.org/trusted-publishers/using-a-publisher/) for `AZLabsAI/groceries-sdk`, workflow `publish.yml`, and the matching environment. The workflow also accepts environment secrets `NPM_TOKEN` and `PYPI_API_TOKEN` for token-based releases.
2. Run the workflow with both checkboxes clear to build and inspect the verified archives. After approval select the registries to publish. npm releases the SDK first, then MCP. The Python job uploads the wheel and source archive.
3. Reruns compare remote checksums and skip matching files. If a published version differs, investigate and prepare a new version. Check the published files from a clean consumer project before announcing availability.

## Licensing, testing, coverage and limits

- **Commercial consumer apps:** Free, ad-supported, or subscription consumer apps (meal planners, shopping lists, budgeting, and comparison tools) are allowed on Free, Starter (`25,000/month`), and Pro (`150,000/month`) under `https://azlabs.ai/terms` Section 7 with no separate commercial licence fee and no written approval email required.
- **Intermediary role and attribution:** AZ Labs is a compute and normalisation intermediary, not a data licensor. Public retail prices pass through at zero charge. AZ Labs has no retailer agreements and cannot grant third-party retailer permissions; customers handle local compliance and upstream open-data attribution (ODbL 1.0 / CC BY-SA).
- **Testing without trials:** There are no free trials, no free Pro accounts, no custom evaluation bumps, and no ad-hoc CSV/JSON sample exports. Test live on the Free tier (`50 requests/day`, `250/month`, 3 flagship stores per country, no card) at `https://azlabs.ai/account`.
- **Caching, sync, and blending:** Short-lived session caching is allowed. Paid `/watchlists` (6, 12, or 24 hour checks) may be cached up to 24 hours with `fetchedAt`, `priceLocation`, `sourceAttribution`, and retailer links intact. There is no licence for independent daily server-side catalogue syncing, bulk harvesting, permanent price archiving, raw feed resale, or full catalogue delta/removal feeds (watchlists alert on `price_drop`, `promotion`, and `restock` for watched items only). Blending API output with user receipts or open datasets is allowed as long as provenance and links stay intact.
- **Credits, settlement, and refunds:** `/search`, `/compare`, `/barcode`, and `/compare-payload` cost 1 credit regardless of store count. `/optimize-basket` accepts up to 15 items and settles at 1 credit per matched item. Empty/unpriced lookups and errors are refunded automatically (`X-AZL-Credits-Charged`, `X-AZL-Credits-Returned`). `GET /stores?country=XX` costs 0 credits. The daily allowance resets at 00:00 UTC.
- **Freshness and price types:** Live on-demand pulls run through a 15-minute fresh / 60-minute stale-while-revalidate cache. Native-first stores skip crowdsourced Open Prices observations unless `maxObservationAgeDays` is passed. `price`/`regularPrice` is the single-pack price, `oldPrice`/`promotions` carry promos, `memberPrice` keeps loyalty offers separate without overwriting `price`, `offerTerms` structures BOGO/multi-buy deals, and `pricingScope` flags `branch`, `zip`, `zone`, `delivery_area`, or `national`. Personal logins and digital coupon clipping are not supported.
- **Stock, channels, barcodes, and ingredients:** `stockState` is explicitly `unknown` when unpublished and is never inferred from a price. `priceChannel` separates `online_storefront`, `store_advertised`, and `store_shelf`. `include=barcodes` (Pro/Enterprise) returns EAN/GTIN codes only where the retailer publishes them (check `features.barcodes` in `/stores`); `GET /barcode/{ean}` is South Africa only. Ingredient lists and allergen panels are not returned (use `diet=organic|vegan|gluten-free|dairy-free` or join Pro barcodes against Open Food Facts / USDA).
- **Assortment and bot-wall limits:** Some discounters (such as Lidl online) publish only part of their store assortment online and omit staples like fresh milk or eggs; flyer-only chains return weekly specials only. Bot-walled chains (Akamai, Cloudflare, DataDome) are never bypassed, and there are no public ETAs for unlisted chains.
- **Integration basics:** Pass query text as `?q=...`, use full prefixed international store IDs (`nl_lidl`, `de_rewe`, `us_target`), and call `GET /stores?country=XX` (0 credits) first to inspect available stores and capabilities.

## License

MIT, AZ Labs (https://azlabs.ai)
