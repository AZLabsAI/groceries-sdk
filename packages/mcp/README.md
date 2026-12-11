# `@azlabs/groceries-mcp`

Optional **Model Context Protocol (MCP)** server for the **[AZ Labs Groceries API](https://azlabs.ai/products/grocery-api)**: live supermarket prices, promotions, barcode matching and basket optimization across **251 stores in 22 countries** (`ZA`, `US`, `CA`, `FR`, `GB`/`UK`, `AU`, `DE`, `NL`, `ES`, `IE`, `NZ`, `CH`, `SG`, `SE`, `IT`, `AE`, `BE`, `AT`, `NO`, `DK`, `FI`, `IL`) and **14 currencies** (`ZAR`, `USD`, `GBP`, `CAD`, `AUD`, `EUR`, `NZD`, `CHF`, `SGD`, `SEK`, `AED`, `NOK`, `DKK`, `ILS`).

> Want the lowest token overhead? Use the **CLI + Agent Skill** first (`npx skills add AZLabsAI/groceries-sdk`, then `azlabs-groceries compare "2L Coke"`). Use this MCP server when your tool works best with MCP. See the [repo README](https://github.com/AZLabsAI/groceries-sdk#readme).

Get a free API key (`sk-azl-live-...`) at [https://azlabs.ai/account](https://azlabs.ai/account).

## Tools & Resources

### 8 MCP Tools

| Tool | Description |
| --- | --- |
| `compare_grocery_prices` | Compare live prices across covered retailers in any of 22 countries (`cheapestStores` vs `lowestPriceStores`, savings, `pricedAt`, buy links). |
| `search_grocery_products` | Search products at one store (e.g. `pnp`, `checkers`, `za_spar`, `de_rewe`, `no_meny`) or `all` across 22 countries. |
| `lookup_grocery_barcode` | Verify an EAN-8, UPC-A, EAN-13, or GTIN-14 barcode across South African retailers with full `lookup.retailers` provenance. |
| `optimize_grocery_basket` | Optimize 1–15 shopping list or recipe items with single-store totals and optimal multi-store split savings in any of 22 countries. |
| `get_grocery_product` | Look up one product by its retailer `productId`. |
| `list_grocery_stores` | Inspect supported retailers, pricing/stock/barcode capabilities, and plan coverage for any country (0 quota cost). |
| `get_grocery_starters` | Offline sample search, compare and basket queries for any of the 22 markets (no key or quota); examples are not prices or availability. |
| `parse_grocery_cart` | Deterministically parse raw pasted supermarket cart webpage text with zero API key or quota cost. |
| `audit_grocery_cart` | Parse pasted cart webpage text and compare all items side-by-side against live store prices. |

### 2 MCP Resources

- `azlabs://grocery/openapi`, Full OpenAPI 3.1.0 specification (`application/json`).
- `azlabs://grocery/guide`, Agent instructions for accurate grocery comparisons (`text/markdown`).

## Environment Variables

- `AZLABS_API_KEY` (required for live API calls; aliases `GROCERY_API_KEY` and `AZLABS_GROCERY_API_KEY` are also supported, checked in that order: `GROCERY_API_KEY`, `AZLABS_GROCERY_API_KEY`, `AZLABS_API_KEY`)
- `GROCERY_API_BASE_URL` (optional; defaults to `https://azlabs.ai/api/v1/grocery`)

---

## Setup Snippets

### Cursor

Add to `.cursor/mcp.json` (project) or `~/.cursor/mcp.json` (global):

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

### Claude Desktop

Add to `~/Library/Application Support/Claude/claude_desktop_config.json` (macOS) or `%APPDATA%\Claude\claude_desktop_config.json` (Windows):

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

### Claude Code

Run in your terminal:

```bash
claude mcp add azlabs-groceries \
  -e AZLABS_API_KEY=sk-azl-live-YOUR_KEY_HERE \
  -- npx -y @azlabs/groceries-mcp
```

### Windsurf

Add to `~/.codeium/windsurf/mcp_config.json`:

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

### VS Code Copilot

Add to `.vscode/mcp.json`:

```json
{
  "inputs": [
    {
      "type": "promptString",
      "id": "grocery-api-key",
      "description": "AZ Labs Grocery API Key (https://azlabs.ai/account)",
      "password": true
    }
  ],
  "servers": {
    "azlabs-groceries": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "@azlabs/groceries-mcp"],
      "env": {
        "AZLABS_API_KEY": "${input:grocery-api-key}"
      }
    }
  }
}
```

### Lovable & Bolt

For browser-hosted AI builders (**Lovable**, **Bolt.new**, v0, Replit) that generate full-stack TypeScript apps:

1. Add `@azlabs/groceries` to your project (`npm install @azlabs/groceries`) and set `AZLABS_API_KEY` as a backend secret/environment variable.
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
