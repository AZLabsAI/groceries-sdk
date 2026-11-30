# South Africa Grocery Prices API — Official TypeScript SDK, Python SDK & MCP Server

Official SDKs, **Model Context Protocol (MCP)** server, and **OpenAPI 3.1.0** specification for the **[AZ Labs Grocery Data API](https://azlabs.ai/products/grocery-api)** — live South African grocery prices, pack-size normalization, GS1 barcode verification, and smart basket optimization across **Pick n Pay, Checkers, Woolworths, Shoprite, and Makro**.

[![OpenAPI 3.1.0](https://img.shields.io/badge/OpenAPI-3.1.0-6BA539?logo=openapiinitiative&logoColor=white)](./openapi/grocery-api-v1.openapi.json)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)

> **Free API Keys:** Create a free key (`sk-azl-live-...`) in 30 seconds at **[https://azlabs.ai/dashboard](https://azlabs.ai/dashboard)**. Public retail prices are passed through at **R0.00**.

---

## Packages in This Monorepo

| Package | Registry / Path | Runtime | Purpose |
| --- | --- | --- | --- |
| **`@azlabs/groceries`** | [`packages/sdk-ts`](./packages/sdk-ts) | Node 18+, Edge, Workers, Browser | Zero-dependency TypeScript & JavaScript SDK (ESM + CJS + `.d.ts`) |
| **`@azlabs/groceries-mcp`** | [`packages/mcp`](./packages/mcp) | Node 18+ (`npx -y @azlabs/groceries-mcp`) | Official MCP server for Cursor, Claude Desktop, Claude Code, Windsurf, VS Code |
| **`azlabs-groceries`** | [`packages/sdk-py`](./packages/sdk-py) | Python 3.10+ (`httpx>=0.27`) | Sync & Async typed Python SDK (`GroceryClient`, `AsyncGroceryClient`) |
| **OpenAPI 3.1.0 Spec** | [`openapi/grocery-api-v1.openapi.json`](./openapi/grocery-api-v1.openapi.json) | Any codegen / AI tool | Authoritative schema synced from `https://azlabs.ai/api/v1/grocery/openapi.json` |

---

## Covered South African Retailers & Provinces

**Retailers (5):**
- **Pick n Pay** (`pnp`) — live shelf price, promotions, live stock, EAN barcodes
- **Checkers Sixty60** (`checkers`) — live shelf & Xtra Savings prices, live stock, EAN barcodes
- **Shoprite** (`shoprite`) — browse-store prices, promotions, EAN barcodes (no stock published)
- **Woolworths** (`woolworths`) — regional pricing zones (Western Cape / Gauteng / KZN), branded EAN barcodes (no stock published)
- **Makro** (`makro`) — delivery-postcode pricing & availability across all 9 provinces (no barcodes published)

**Province Slugs (`area`):**
`western-cape` (default), `gauteng`, `kwazulu-natal`, `eastern-cape`, `free-state`, `limpopo`, `mpumalanga`, `north-west`, `northern-cape`.

---

## 1. Quickstart: TypeScript / JavaScript (`@azlabs/groceries`)

```bash
npm install @azlabs/groceries
```

```ts
import { createGroceryClient } from "@azlabs/groceries";

const groceries = createGroceryClient({
  apiKey: process.env.GROCERY_API_KEY!,
});

// Compare identical products across South African supermarkets
const comparison = await groceries.compare("2L Coke", {
  area: "gauteng",
  limit: 5,
});

for (const match of comparison.matches) {
  console.log({
    name: match.name,
    cheapestInStock: match.cheapestStores,
    lowestPrice: match.lowestPriceStores,
    savingZar: match.saving,
  });
}

// Optimize a multi-item basket or recipe
const basket = await groceries.optimizeBasket({
  items: [
    "Clover Full Cream Milk 2L",
    { query: "Albany Superior Brown Bread 700g", quantity: 2 },
    "Jungle Oats 1kg",
  ],
  area: "western-cape",
  includeDeliveryFees: true,
});

console.log("Best single store:", basket.singleStoreOptions[0]);
console.log("Optimal split basket (ZAR):", basket.optimalSplitBasket.totalZar);
console.log("Quota remaining today:", basket.rateLimit.remaining);
```

---

## 2. Quickstart: Python (`azlabs-groceries`)

```bash
pip install azlabs-groceries
```

```python
import os
from azlabs_groceries import GroceryClient, BasketItemInput

with GroceryClient(api_key=os.environ["GROCERY_API_KEY"]) as client:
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

## 3. Quickstart: MCP Server for AI Agents (`@azlabs/groceries-mcp`)

Run directly over stdio with `GROCERY_API_KEY` (or `AZLABS_GROCERY_API_KEY`):

```bash
GROCERY_API_KEY=sk-azl-live-YOUR_KEY_HERE npx -y @azlabs/groceries-mcp
```

Exposes **6 MCP tools** (`compare_grocery_prices`, `search_grocery_products`, `lookup_grocery_barcode`, `optimize_grocery_basket`, `get_grocery_product`, `list_grocery_stores`) and **2 MCP resources** (`azlabs://grocery/openapi`, `azlabs://grocery/guide`).

### Cursor (`.cursor/mcp.json` or `~/.cursor/mcp.json`)

```json
{
  "mcpServers": {
    "azlabs-groceries": {
      "command": "npx",
      "args": ["-y", "@azlabs/groceries-mcp"],
      "env": {
        "GROCERY_API_KEY": "sk-azl-live-YOUR_KEY_HERE"
      }
    }
  }
}
```

### Claude Desktop (`claude_desktop_config.json`)

```json
{
  "mcpServers": {
    "azlabs-groceries": {
      "command": "npx",
      "args": ["-y", "@azlabs/groceries-mcp"],
      "env": {
        "GROCERY_API_KEY": "sk-azl-live-YOUR_KEY_HERE"
      }
    }
  }
}
```

### Claude Code

```bash
claude mcp add azlabs-groceries \
  -e GROCERY_API_KEY=sk-azl-live-YOUR_KEY_HERE \
  -- npx -y @azlabs/groceries-mcp
```

### Windsurf (`~/.codeium/windsurf/mcp_config.json`)

```json
{
  "mcpServers": {
    "azlabs-groceries": {
      "command": "npx",
      "args": ["-y", "@azlabs/groceries-mcp"],
      "env": {
        "GROCERY_API_KEY": "sk-azl-live-YOUR_KEY_HERE"
      }
    }
  }
}
```

### VS Code Copilot (`.vscode/mcp.json`)

```json
{
  "inputs": [
    {
      "type": "promptString",
      "id": "grocery-api-key",
      "description": "AZ Labs Grocery API Key (https://azlabs.ai/dashboard)",
      "password": true
    }
  ],
  "servers": {
    "azlabs-groceries": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "@azlabs/groceries-mcp"],
      "env": {
        "GROCERY_API_KEY": "${input:grocery-api-key}"
      }
    }
  }
}
```

### Lovable & Bolt

Install `@azlabs/groceries` in your backend/Edge routes, store `GROCERY_API_KEY` as a server secret, and give the builder our [`llms.txt`](./llms.txt) or live OpenAPI 3.1.0 URL (`https://azlabs.ai/api/v1/grocery/openapi.json`).

---

## API Endpoints Covered

| Endpoint | TS SDK | Python SDK | MCP Tool |
| --- | --- | --- | --- |
| `GET /compare` | `compare()` | `compare()` | `compare_grocery_prices` |
| `GET /search` | `search()` | `search()` | `search_grocery_products` |
| `GET /products` | `getProduct()` | `get_product()` | `get_grocery_product` |
| `GET /barcode/{ean}` | `lookupBarcode()` | `lookup_barcode()` | `lookup_grocery_barcode` |
| `GET /stores` | `listStores()` | `list_stores()` | `list_grocery_stores` |
| `POST /optimize-basket` | `optimizeBasket()` | `optimize_basket()` | `optimize_grocery_basket` |
| `POST /compare-payload` | `comparePayload()` | `compare_payload()` | — |

---

## AI Tool Discovery (`llms.txt`)

- Concise index: [`llms.txt`](./llms.txt)
- Full reference: [`llms-full.txt`](./llms-full.txt)
- Live OpenAPI 3.1.0 spec: [https://azlabs.ai/api/v1/grocery/openapi.json](https://azlabs.ai/api/v1/grocery/openapi.json)

---

## Local Development

```bash
# Sync & validate OpenAPI spec against production
npm run sync:openapi

# Install JS/TS workspace dependencies, build & test
npm install
npm run build
npm run typecheck
npm run test

# Test & build Python SDK
cd packages/sdk-py
uv run --isolated --with-editable . --with pytest --with pytest-asyncio pytest -v
uv build
```

## Publishing Releases

Tagging `vX.Y.Z` triggers [`.github/workflows/publish.yml`](./.github/workflows/publish.yml) to publish:
1. `@azlabs/groceries` and `@azlabs/groceries-mcp` to npm (requires `NPM_TOKEN` repository secret)
2. `azlabs-groceries` to PyPI (via OIDC Trusted Publishing or `PYPI_API_TOKEN` repository secret)

## License

MIT © [AZ Labs](https://azlabs.ai)
