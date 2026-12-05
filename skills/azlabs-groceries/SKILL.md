---
name: azlabs-groceries
description: Live supermarket prices, basket optimization and barcode matching via the AZ Labs Groceries CLI (Pick n Pay, Checkers, Woolworths, Shoprite, Makro). Use when the user asks where a grocery item is cheapest, wants a shopping list or recipe costed, or needs a barcode (EAN/UPC/GTIN) checked across retailers.
---

# AZ Labs Groceries

Live supermarket price data, basket optimization and barcode matching across major retailers, built to scale across markets. Currently live: **Pick n Pay** (`pnp`), **Checkers** (`checkers`), **Woolworths** (`woolworths`), **Shoprite** (`shoprite`) and **Makro** (`makro`), with 9 regional area slugs: `western-cape` (default), `gauteng`, `kwazulu-natal`, `eastern-cape`, `free-state`, `limpopo`, `mpumalanga`, `north-west`, `northern-cape`.

Use the CLI first. It needs no tool schemas in context, so it costs far fewer tokens than an MCP server.

## 1. Install the CLI + Skill (2 seconds, Node 18+)

```bash
curl -fsSL https://azlabs.ai/install/groceries.sh | sh
```

This installs the zero-dependency `azlabs-groceries` binary to `~/.local/bin/azlabs-groceries` and this skill to `~/.agents/skills/azlabs-groceries/SKILL.md` and `~/.claude/skills/azlabs-groceries/SKILL.md` with no `git clone` or `npm install`.

Check it works: `azlabs-groceries --version`

If `~/.local/bin` is not yet on `PATH`, run `export PATH="$HOME/.local/bin:$PATH"` (or call `~/.local/bin/azlabs-groceries` directly).

Fallback (from npm once published, or from source):
```bash
npm install -g @azlabs/groceries
```

## 2. Handle the API key safely

The key looks like `sk-azl-live-...`. Free keys come from https://azlabs.ai/dashboard.

Lookup order: `--api-key`, then `GROCERY_API_KEY`, `AZLABS_GROCERY_API_KEY`, `AZLABS_API_KEY`. Prefer `AZLABS_API_KEY`.

Rules for agents:

1. Never print, echo, log or commit the key. Do not put it in command arguments (`--api-key`) when an env var will do, because arguments show up in process lists and shell history.
2. Ask the user to paste the key once, then save it without echoing it back.
3. Store it in a `.env` file (or the user's shell config) and lock it down:

```bash
# Run in the project root. Replace nothing here: the read prompt keeps the key off the screen.
read -rs -p "AZLABS_API_KEY: " KEY && echo
printf 'AZLABS_API_KEY=%s\n' "$KEY" >> .env
unset KEY
chmod 600 .env
git check-ignore -q .env || echo ".env" >> .gitignore
git check-ignore -q .env && echo ".env is ignored by git"
```

4. Load it for a session with `set -a; . ./.env; set +a`, or add `export AZLABS_API_KEY=...` to `~/.zshrc` / `~/.bashrc` (also `chmod 600` any file that holds it).
5. If `git check-ignore` does not confirm `.env`, stop and fix `.gitignore` before anything else.
6. If a key is ever shown or committed, tell the user to rotate it at https://azlabs.ai/dashboard.

## 3. Commands

```bash
azlabs-groceries stores                                   # retailers and plan coverage (no quota cost)
azlabs-groceries compare "2L Coke" --area gauteng         # one product across retailers
azlabs-groceries search "full cream milk" --retailers pnp,checkers --limit 3
azlabs-groceries barcode 5449000009067                    # EAN-8, UPC-A, EAN-13, GTIN-14
azlabs-groceries basket "Clover Milk 2L" "2x Albany Brown Bread 700g" --delivery
azlabs-groceries product pnp 000000000000123456_EA        # one product by retailer id
azlabs-groceries openapi                                  # live spec summary, no key needed
```

Options: `--area <slug>`, `--retailers a,b`, `--limit <n>`, `--delivery`, `--json`, `--base-url <url>`, `--help`, `--version`.
Exit codes: `0` ok, `1` API or network error, `2` usage error.

Add `--json` when you need to parse results. Errors then arrive on stderr as `{"error":{"code","message","status"}}`.

## 4. Answering well

- Quote prices in ZAR (for example `R29.99`) and mention the area the prices are for.
- `cheapestStores` means lowest price among confirmed in-stock offers. `lowestPriceStores` also includes stores with unknown stock (Woolworths and Shoprite do not publish stock). Say which one you mean.
- For barcodes, read `lookup.retailers` before saying a store does not carry an item. `unverifiable`, `not_searched` and `not_in_plan` do not mean out of range.
- Link to the retailer product page from `url`. The API never takes orders.
- Baskets take at most 15 items. Failed or uncovered calls are refunded automatically.

## 5. Optional: MCP server

Prefer MCP? Run the server over stdio:

```bash
AZLABS_API_KEY=sk-azl-live-YOUR_KEY_HERE npx -y @azlabs/groceries-mcp
```

Claude Code: `claude mcp add azlabs-groceries -e AZLABS_API_KEY=sk-azl-live-YOUR_KEY_HERE -- npx -y @azlabs/groceries-mcp`

Tools: `compare_grocery_prices`, `search_grocery_products`, `lookup_grocery_barcode`, `optimize_grocery_basket`, `get_grocery_product`, `list_grocery_stores`.
Resources: `azlabs://grocery/openapi`, `azlabs://grocery/guide`.

## 6. SDKs

TypeScript (`@azlabs/groceries`, zero dependencies, Node 18+, Edge, Workers, browsers):

```ts
import { createGroceryClient } from "@azlabs/groceries";

const groceries = createGroceryClient({ apiKey: process.env.AZLABS_API_KEY! });
const res = await groceries.compare("2L Coke", { area: "western-cape" });
console.log(res.matches[0]?.cheapestStores, res.rateLimit.remaining);
```

Python (`azlabs-groceries`, Python 3.10+):

```bash
pip install "git+https://github.com/AZLabsAI/groceries-sdk.git#subdirectory=packages/sdk-py"
```

```python
import os
from azlabs_groceries import GroceryClient

with GroceryClient(api_key=os.environ["AZLABS_API_KEY"]) as client:
    res = client.compare("2L Coke", area="western-cape")
    print(res.matches[0].cheapest_stores)
```

## 7. Reference

- Live OpenAPI 3.1 spec: https://azlabs.ai/api/v1/grocery/openapi.json
- Product page and pricing: https://azlabs.ai/products/grocery-api
- Repositories: https://github.com/AZLabsAI/groceries-sdk and https://gitlab.com/azlabs-ai/groceries-sdk
