# AZ Labs Groceries API: CLI, Agent Skill, TypeScript & Python SDKs, and optional MCP Server

Live supermarket price data, basket optimization and barcode matching across **251 stores in 22 countries**: `ZA` (9, incl. SPAR SA), `US` (36), `CA` (33), `FR` (11), `GB`/`UK` (10), `AU` (9), `DE` (8), `NL` (8), `ES` (9), `IE` (9), `NZ` (7), `CH` (8), `SG` (9), `SE` (9), `IT` (10), `AE` (8), `BE` (9), `AT` (7), `NO` (12), `DK` (10), `FI` (12), and `IL` (8), across **14 currencies** (`ZAR`, `USD`, `GBP`, `CAD`, `AUD`, `EUR`, `NZD`, `CHF`, `SGD`, `SEK`, `AED`, `NOK`, `DKK`, `ILS`). Use it from the **CLI + Agent Skill** (lowest token overhead), the **TypeScript** and **Python** SDKs, or an optional **MCP server**.

[![OpenAPI 3.1.0](https://img.shields.io/badge/OpenAPI-3.1.0-6BA539?logo=openapiinitiative&logoColor=white)](./openapi/grocery-api-v1.openapi.json)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)

- Product page: https://azlabs.ai/products/grocery-api
- GitHub: https://github.com/AZLabsAI/groceries-sdk
- GitLab: https://gitlab.com/azlabs-ai/groceries-sdk
- Live OpenAPI 3.1 spec: https://azlabs.ai/api/v1/grocery/openapi.json

> **Free API keys:** create a key (`sk-azl-live-...`) in 30 seconds at **https://azlabs.ai/account**. Public retail prices are passed through at **R0.00**.

---

## Packages in This Monorepo

| Package | Path | Runtime | Purpose |
| --- | --- | --- | --- |
| **CLI `azlabs-groceries`** (in `@azlabs/groceries`) | [`packages/sdk-ts`](./packages/sdk-ts) | Node 18+ | Terminal commands for compare, search, barcode, basket, product, stores, openapi |
| **Agent Skill `azlabs-groceries`** | [`skills/azlabs-groceries`](./skills/azlabs-groceries/SKILL.md) | Any coding agent | Teaches agents the CLI, safe key handling and answer rules |
| **`@azlabs/groceries`** | [`packages/sdk-ts`](./packages/sdk-ts) | Node 18+, Edge, Workers, Browser | Zero-dependency TypeScript SDK (ESM + CJS + `.d.ts`) |
| **`azlabs-groceries`** (Python) | [`packages/sdk-py`](./packages/sdk-py) | Python 3.10+ (`httpx>=0.27`) | Sync and async typed Python SDK |
| **`@azlabs/groceries-mcp`** | [`packages/mcp`](./packages/mcp) | Node 18+ | Optional MCP server (8 tools, 2 resources) |
| **OpenAPI 3.1.0 spec** | [`openapi/grocery-api-v1.openapi.json`](./openapi/grocery-api-v1.openapi.json) | Any codegen tool | Synced from the live spec URL above |

The CLI, SDKs and MCP server identify their requests with the `X-AZLabs-Client` header. Its only values are `cli`, `sdk` and `mcp`. It contains no user or device identifier. The TypeScript SDK omits it on cross-origin browser requests to preserve existing CORS settings.

## Current Live Coverage

**251 stores across 22 countries** (pass `--country <code>`, default `ZA`; `UK` accepted as alias for `GB`): `ZA` (9 stores incl. **SPAR SA** `za_spar`), `US` (36), `CA` (33), `FR` (11), `GB`/`UK` (10), `AU` (9), `DE` (8), `NL` (8), `ES` (9), `IE` (9), `NZ` (7), `CH` (8), `SG` (9), `SE` (9), `IT` (10), `AE` (8), `BE` (9), `AT` (7), `NO` (12), `DK` (10), `FI` (12), `IL` (8).

**Currencies (14):** `ZAR`, `USD`, `GBP`, `CAD`, `AUD`, `EUR`, `NZD`, `CHF`, `SGD`, `SEK`, `AED`, `NOK`, `DKK`, `ILS`. Run `azlabs-groceries stores --country XX` for each country's retailer ids.

For offline local examples, run `azlabs-groceries starters --country DE --json`. The `chips` list contains search examples, `comparisons` contains compare examples, and `basket` contains basket examples. These are sample queries, not product availability or prices. TypeScript exposes `getMarketStarters("DE")`; Python exposes `get_market_starters("DE")`; MCP exposes `get_grocery_starters`. They cover all 22 markets and accept `UK` as `GB`.

Maintainers can regenerate the SDK snapshots from the adjacent website checkout with `npm run sync:starters` and verify them with `npm run check:starters`. Set `GROCERY_WEBSITE_ROOT` if the website checkout is elsewhere. This sync requires a Node version supporting TypeScript stripping; published clients do not depend on the website checkout.

**Plans:** South Africa Free 3 stores (`pnp`, `checkers`, `woolworths`), Starter 6 (adds `shoprite`, `makro`, `za_spar`), Pro all 9 (adds `za_takealot`, `za_dischem`, `za_clicks`) plus all 22 countries. International: Free 3 flagship stores, Starter up to 8, Pro all stores.

**South African core retailers (5):**
- **Pick n Pay** (`pnp`): live shelf price, promotions, live stock, EAN barcodes
- **Checkers** (`checkers`): live shelf and Xtra Savings prices, live stock, EAN barcodes
- **Shoprite** (`shoprite`): browse-store prices, promotions, EAN barcodes (no stock published)
- **Woolworths** (`woolworths`): regional pricing zones, branded EAN barcodes (no stock published)
- **Makro** (`makro`): delivery-postcode pricing and availability across all 9 areas (no barcodes published)

**Area slugs (`area`, South Africa only):** `western-cape` (default), `gauteng`, `kwazulu-natal`, `eastern-cape`, `free-state`, `limpopo`, `mpumalanga`, `north-west`, `northern-cape`.

> **Publish status:** `@azlabs/groceries`, `@azlabs/groceries-mcp` and PyPI `azlabs-groceries` are **not published yet**. Use the installers below (or build from source) until they are.

---

## 1. CLI + Agent Skill (start here, 2-second install)

The CLI needs no tool schemas in an agent's context, so it uses far fewer tokens than MCP. Requires Node 18+, zero dependencies, no `git clone` or `npm install`. Works natively on Windows, Linux and macOS:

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

You can also install the skill alone with `npx skills add AZLabsAI/groceries-sdk`, or build from source with `npm install && npm run build && npm link --workspace=@azlabs/groceries`.

### Save your API key safely

The CLI reads the key in this order: `--api-key`, `GROCERY_API_KEY`, `AZLABS_GROCERY_API_KEY`, `AZLABS_API_KEY`. Prefer `AZLABS_API_KEY`.

```bash
read -rs -p "AZLABS_API_KEY: " KEY && echo
printf 'AZLABS_API_KEY=%s\n' "$KEY" >> .env
unset KEY
chmod 600 .env
git check-ignore -q .env || echo ".env" >> .gitignore
set -a; . ./.env; set +a
```

### Commands

```bash
azlabs-groceries stores --country NO                       # retailers and plan coverage (no quota cost)
azlabs-groceries compare "2L Coke" --area gauteng          # one product across retailers (South Africa)
azlabs-groceries compare "Vollmilch" --country DE          # any of 22 countries (UK alias accepted for GB)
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
Also run `npx skills add AZLabsAI/groceries-sdk` for my active agent harness. Coverage is 251 stores across 22 countries (ZA, US, CA, FR, GB/UK, AU, DE, NL, ES, IE, NZ, CH, SG, SE, IT, AE, BE, AT, NO, DK, FI, IL) via `--country`.
Get my AZLABS_API_KEY from https://azlabs.ai/account (or ask me to paste it) and store it as a user environment variable without echoing, logging or committing it.
Run `azlabs-groceries compare "2L Coke" --country ZA` to verify live prices and show me the result.
```

---

## 2. TypeScript SDK (`@azlabs/groceries`)

```bash
# Standard (npm package not published yet; use the source build below)
# npm install @azlabs/groceries

# Immediate, straight from the repository
git clone https://github.com/AZLabsAI/groceries-sdk.git && cd groceries-sdk
npm install && npm run build --workspace=@azlabs/groceries
```

```ts
import { createGroceryClient } from "@azlabs/groceries";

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
# Standard (PyPI package not published yet; use the git install below)
# pip install azlabs-groceries

# Immediate, straight from the repository
pip install "git+https://github.com/AZLabsAI/groceries-sdk.git#subdirectory=packages/sdk-py"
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

## 4. Prefer MCP? (`@azlabs/groceries-mcp`, optional)

If your tool works best with MCP, run the server over stdio. It reads `AZLABS_API_KEY` (aliases: `GROCERY_API_KEY`, `AZLABS_GROCERY_API_KEY`).

```bash
AZLABS_API_KEY=sk-azl-live-YOUR_KEY_HERE node packages/mcp/dist/cli.js
```

Once published, `npx -y @azlabs/groceries-mcp` will work. Today, from a clone, build it and point your client at `node /path/to/groceries-sdk/packages/mcp/dist/cli.js`.

It exposes **8 tools** (`compare_grocery_prices`, `search_grocery_products`, `lookup_grocery_barcode`, `optimize_grocery_basket`, `get_grocery_product`, `list_grocery_stores`, `parse_grocery_cart`, `audit_grocery_cart`) and **2 resources** (`azlabs://grocery/openapi`, `azlabs://grocery/guide`).

### Claude Desktop (`claude_desktop_config.json`), Cursor (`.cursor/mcp.json`), Antigravity, Windsurf (`~/.codeium/windsurf/mcp_config.json`)

All four use the same `mcpServers` shape in their own config file:

```json
{
  "mcpServers": {
    "azlabs-groceries": {
      "command": "npx",
      "args": ["-y", "@azlabs/groceries-mcp"],
      "env": {
        "AZLABS_API_KEY": "sk-azl-live-YOUR_KEY_HERE"
      }
    }
  }
}
```

For Antigravity, add the same block through its MCP settings (Manage MCP Servers, then View raw config).

### Claude Code

```bash
claude mcp add azlabs-groceries \
  -e AZLABS_API_KEY=sk-azl-live-YOUR_KEY_HERE \
  -- node /ABSOLUTE/PATH/TO/groceries-sdk/packages/mcp/dist/cli.js
```

### VS Code (`.vscode/mcp.json`)

```json
{
  "inputs": [
    {
      "type": "promptString",
      "id": "azlabs-api-key",
      "description": "AZ Labs Groceries API key (https://azlabs.ai/account)",
      "password": true
    }
  ],
  "servers": {
    "azlabs-groceries": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "@azlabs/groceries-mcp"],
      "env": {
        "AZLABS_API_KEY": "${input:azlabs-api-key}"
      }
    }
  }
}
```

### Lovable and Bolt

Install `@azlabs/groceries` in your backend or Edge routes, store `AZLABS_API_KEY` as a server secret, and give the builder our [`llms.txt`](./llms.txt) or the live OpenAPI URL. Never expose the key in client bundles.

---

## API Endpoints Covered

| Endpoint | CLI | TS SDK | Python SDK | MCP Tool |
| --- | --- | --- | --- | --- |
| `GET /compare` | `compare` | `compare()` | `compare()` | `compare_grocery_prices` |
| `GET /search` | `search` | `search()` | `search()` | `search_grocery_products` |
| `GET /products` | `product` | `getProduct()` | `get_product()` | `get_grocery_product` |
| `GET /barcode/{ean}` | `barcode` | `lookupBarcode()` | `lookup_barcode()` | `lookup_grocery_barcode` |
| `GET /stores` | `stores` | `listStores()` | `list_stores()` | `list_grocery_stores` |
| `POST /optimize-basket` | `basket` | `optimizeBasket()` | `optimize_basket()` | `optimize_grocery_basket` |
| `POST /compare-payload` | n/a | `comparePayload()` | `compare_payload()` | n/a |

## AI Tool Discovery

- Concise index: [`llms.txt`](./llms.txt)
- Full reference: [`llms-full.txt`](./llms-full.txt)
- Agent Skill: [`skills/azlabs-groceries/SKILL.md`](./skills/azlabs-groceries/SKILL.md)
- Live OpenAPI 3.1.0 spec: https://azlabs.ai/api/v1/grocery/openapi.json

## Local Development

```bash
npm run sync:openapi     # sync and validate the OpenAPI spec against production
npm install
npm run check:openapi
npm run build
npm run typecheck
npm run test

cd packages/sdk-py
uv run --isolated --with-editable . --with pytest --with pytest-asyncio pytest -v
uv build
```

## Publishing Releases

Tagging `vX.Y.Z` triggers the publish workflow to release:
1. `@azlabs/groceries` (SDK and CLI) and `@azlabs/groceries-mcp` to npm (requires an `NPM_TOKEN` secret)
2. `azlabs-groceries` to PyPI (OIDC Trusted Publishing or a `PYPI_API_TOKEN` secret)

## License

MIT, AZ Labs (https://azlabs.ai)
