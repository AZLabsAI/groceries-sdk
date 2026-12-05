# AZ Labs Groceries API: CLI, Agent Skill, TypeScript & Python SDKs, and optional MCP Server

Live supermarket price data, basket optimization and barcode matching across major retailers, built to scale across markets. Currently live across **Pick n Pay, Checkers, Woolworths, Shoprite and Makro** with 9 regional area slugs. Use it from the **CLI + Agent Skill** (lowest token overhead), the **TypeScript** and **Python** SDKs, or an optional **MCP server**.

[![OpenAPI 3.1.0](https://img.shields.io/badge/OpenAPI-3.1.0-6BA539?logo=openapiinitiative&logoColor=white)](./openapi/grocery-api-v1.openapi.json)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)

- Product page: https://azlabs.ai/products/grocery-api
- GitHub: https://github.com/AZLabsAI/groceries-sdk
- GitLab: https://gitlab.com/azlabs-ai/groceries-sdk
- Live OpenAPI 3.1 spec: https://azlabs.ai/api/v1/grocery/openapi.json

> **Free API keys:** create a key (`sk-azl-live-...`) in 30 seconds at **https://azlabs.ai/dashboard**. Public retail prices are passed through at **R0.00**.

---

## Packages in This Monorepo

| Package | Path | Runtime | Purpose |
| --- | --- | --- | --- |
| **CLI `azlabs-groceries`** (in `@azlabs/groceries`) | [`packages/sdk-ts`](./packages/sdk-ts) | Node 18+ | Terminal commands for compare, search, barcode, basket, product, stores, openapi |
| **Agent Skill `azlabs-groceries`** | [`skills/azlabs-groceries`](./skills/azlabs-groceries/SKILL.md) | Any coding agent | Teaches agents the CLI, safe key handling and answer rules |
| **`@azlabs/groceries`** | [`packages/sdk-ts`](./packages/sdk-ts) | Node 18+, Edge, Workers, Browser | Zero-dependency TypeScript SDK (ESM + CJS + `.d.ts`) |
| **`azlabs-groceries`** (Python) | [`packages/sdk-py`](./packages/sdk-py) | Python 3.10+ (`httpx>=0.27`) | Sync and async typed Python SDK |
| **`@azlabs/groceries-mcp`** | [`packages/mcp`](./packages/mcp) | Node 18+ | Optional MCP server (6 tools, 2 resources) |
| **OpenAPI 3.1.0 spec** | [`openapi/grocery-api-v1.openapi.json`](./openapi/grocery-api-v1.openapi.json) | Any codegen tool | Synced from the live spec URL above |

## Current Live Coverage

**Retailers (5):**
- **Pick n Pay** (`pnp`): live shelf price, promotions, live stock, EAN barcodes
- **Checkers** (`checkers`): live shelf and Xtra Savings prices, live stock, EAN barcodes
- **Shoprite** (`shoprite`): browse-store prices, promotions, EAN barcodes (no stock published)
- **Woolworths** (`woolworths`): regional pricing zones, branded EAN barcodes (no stock published)
- **Makro** (`makro`): delivery-postcode pricing and availability across all 9 areas (no barcodes published)

**Area slugs (`area`):** `western-cape` (default), `gauteng`, `kwazulu-natal`, `eastern-cape`, `free-state`, `limpopo`, `mpumalanga`, `north-west`, `northern-cape`.

---

## 1. CLI + Agent Skill (start here)

The CLI needs no tool schemas in an agent's context, so it uses far fewer tokens than MCP. The Agent Skill tells the agent how to use it.

### Install the Agent Skill (multi-agent)

Works for **Claude Code, Cursor, OpenAI Codex, Antigravity, OpenCode, Windsurf and Pi**:

```bash
npx skills add AZLabsAI/groceries-sdk
```

The installer lets you pick which agents to install into. Manual fallback if you prefer to copy the file yourself:

| Agent | Manual location |
| --- | --- |
| Claude Code | `~/.claude/skills/azlabs-groceries/SKILL.md` (or `.claude/skills/...` per project) |
| Cursor, OpenAI Codex, Antigravity, OpenCode, Windsurf, Pi | `~/.agents/skills/azlabs-groceries/SKILL.md` (or your agent's own skills directory) |

```bash
mkdir -p ~/.agents/skills/azlabs-groceries ~/.claude/skills/azlabs-groceries
curl -fsSL https://raw.githubusercontent.com/AZLabsAI/groceries-sdk/main/skills/azlabs-groceries/SKILL.md -o ~/.agents/skills/azlabs-groceries/SKILL.md
cp ~/.agents/skills/azlabs-groceries/SKILL.md ~/.claude/skills/azlabs-groceries/SKILL.md
```

### Install the CLI

```bash
# Works today from a clone (GitHub or GitLab)
git clone https://github.com/AZLabsAI/groceries-sdk.git
cd groceries-sdk
npm install && npm run build
npm link --workspace=@azlabs/groceries     # puts `azlabs-groceries` on your PATH

# Or from npm
npm install -g @azlabs/groceries
```

Without linking, run `npm run groceries -- stores` or `node packages/sdk-ts/dist/cli.js stores` from the clone.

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
azlabs-groceries stores                                    # retailers and plan coverage (no quota cost)
azlabs-groceries compare "2L Coke" --area gauteng          # one product across retailers
azlabs-groceries search "full cream milk" --retailers pnp,checkers --limit 3
azlabs-groceries barcode 5449000009067                     # EAN-8, UPC-A, EAN-13, GTIN-14
azlabs-groceries basket "Clover Milk 2L" "2x Albany Brown Bread 700g" --delivery
azlabs-groceries product pnp 000000000000123456_EA         # one product by retailer id
azlabs-groceries openapi                                   # live spec summary, no key needed
```

Add `--json` for machine-readable output. Exit codes: `0` ok, `1` API or network error, `2` usage error.

### One-Shot Agent Setup Prompt

Paste this into any coding agent:

```text
Set up the AZ Labs Groceries CLI and Agent Skill for me.

1. Install the Agent Skill with: npx skills add AZLabsAI/groceries-sdk
   Then install the CLI: git clone https://github.com/AZLabsAI/groceries-sdk.git, run
   npm install && npm run build inside it, and npm link --workspace=@azlabs/groceries so
   that `azlabs-groceries --version` works.
2. Ask me to paste my AZLABS_API_KEY (free key from https://azlabs.ai/dashboard). Save it to a
   .env file or my shell config without echoing it back, without printing it in any command
   output, and without committing it. Run chmod 600 on the file, then verify with
   `git check-ignore .env` that .gitignore protects it (add .env to .gitignore if not).
3. Verify live: run `azlabs-groceries stores`, then `azlabs-groceries compare "2L Coke"`.
   Report what worked. Never show me the key.
```

---

## 2. TypeScript SDK (`@azlabs/groceries`)

```bash
# Standard
npm install @azlabs/groceries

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
# Standard
pip install azlabs-groceries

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
AZLABS_API_KEY=sk-azl-live-YOUR_KEY_HERE npx -y @azlabs/groceries-mcp
```

Standard npm install uses `npx -y @azlabs/groceries-mcp`. From a clone, build it and point your client at `node /path/to/groceries-sdk/packages/mcp/dist/cli.js`.

It exposes **6 tools** (`compare_grocery_prices`, `search_grocery_products`, `lookup_grocery_barcode`, `optimize_grocery_basket`, `get_grocery_product`, `list_grocery_stores`) and **2 resources** (`azlabs://grocery/openapi`, `azlabs://grocery/guide`).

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
  -- npx -y @azlabs/groceries-mcp
```

### VS Code (`.vscode/mcp.json`)

```json
{
  "inputs": [
    {
      "type": "promptString",
      "id": "azlabs-api-key",
      "description": "AZ Labs Groceries API key (https://azlabs.ai/dashboard)",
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
