---
name: azlabs-groceries
description: Supermarket prices, basket optimization and barcode matching via the AZ Labs Groceries CLI across 340 stores in 32 countries (ZA incl. SPAR SA, US, CA, FR, GB/UK, AU, DE, NL, ES, IE, NZ, CH, SG, SE, IT, AE, BE, AT, NO, DK, FI, IL, CZ, PL, HU, RU, JP, TW, HK, TH, PH, MX). Use when the user asks where a grocery item is cheapest, wants a shopping list or recipe costed, or needs a barcode (EAN/UPC/GTIN) checked across retailers.
---

# AZ Labs Groceries

Catalogue prices, advertised promotions and historical observations, basket optimization and barcode matching across **340 stores in 32 countries**: `ZA` (9 stores incl. **SPAR SA**), `US` (39), `CA` (33), `FR` (10), `GB`/`UK` (10), `AU` (10), `DE` (9), `NL` (8), `ES` (8), `IE` (9), `NZ` (7), `CH` (8), `SG` (7), `SE` (9), `IT` (9), `AE` (8), `BE` (9), `AT` (7), `NO` (12), `DK` (10), `FI` (12), `IL` (8), `CZ` (10), `PL` (9), `HU` (10), `RU` (4), `JP` (7), `TW` (5), `HK` (15), `TH` (9), `PH` (11), `MX` (11), across **24 currencies** (`ZAR`, `USD`, `GBP`, `CAD`, `AUD`, `EUR`, `NZD`, `CHF`, `SGD`, `SEK`, `AED`, `NOK`, `DKK`, `ILS`, `CZK`, `PLN`, `HUF`, `RUB`, `JPY`, `TWD`, `HKD`, `THB`, `PHP`, `MXN`). Pick a country with `--country <code>` (`ZA, US, CA, FR, GB, AU, DE, NL, ES, IE, NZ, CH, SG, SE, IT, AE, BE, AT, NO, DK, FI, IL, CZ, PL, HU, RU, JP, TW, HK, TH, PH, MX`; `UK` accepted for `GB`; default `ZA`). South Africa also takes 9 `--area` province slugs: `western-cape` (default), `gauteng`, `kwazulu-natal`, `eastern-cape`, `free-state`, `limpopo`, `mpumalanga`, `north-west`, `northern-cape`. South African retailer ids: `pnp`, `checkers`, `shoprite`, `woolworths`, `makro`, `za_spar`, `za_takealot`, `za_dischem`, `za_clicks`; run `azlabs-groceries stores --country XX` for any country's ids.

Plans: South Africa Free 3 stores, Starter 6 (incl. SPAR), Pro all 9 plus all 32 countries. International: Free 3 flagship stores, Starter up to 8, Pro all stores.

Use the CLI first. It needs no tool schemas in context, so it costs far fewer tokens than an MCP server.

## 1. Install the CLI + Skill (2 seconds, Node 18+, Windows / Linux / macOS)

Pick the command for your OS:

```bash
# macOS / Linux
curl -fsSL https://azlabs.ai/install/groceries.sh | sh
```

```powershell
# Windows (PowerShell 5.1+ or 7+)
irm https://azlabs.ai/install/groceries.ps1 | iex
```

Both install the zero-dependency `azlabs-groceries` CLI and this skill to `~/.agents/skills/azlabs-groceries/SKILL.md` and `~/.claude/skills/azlabs-groceries/SKILL.md` with no `git clone` or `npm install`. macOS/Linux put the binary in `~/.local/bin`; Windows puts `azlabs-groceries.cmd` in `%LOCALAPPDATA%\azlabs\bin` and adds it to your User `PATH` (open a new terminal afterwards).

Check it works: `azlabs-groceries --version`

If the command is not found on macOS/Linux, run `export PATH="$HOME/.local/bin:$PATH"`.

To install the skill alone, run `npx skills add AZLabsAI/groceries-sdk`. For the CLI via npm (`1.1.0`), run `npm install -g @azlabsai/groceries`. It includes `history`, location and age filters, `--no-recovery` and returned credit counts.

## 2. Handle the API key safely

The key looks like `sk-azl-live-...`. Free keys come from https://azlabs.ai/account.

Lookup order: `--api-key`, then `GROCERY_API_KEY`, `AZLABS_GROCERY_API_KEY`, `AZLABS_API_KEY`. Prefer `AZLABS_API_KEY`.

Rules for agents:

1. Never print, echo, log or commit the key. Do not put it in command arguments (`--api-key`) when an env var will do, because arguments show up in process lists and shell history.
2. Ask the user to paste the key once, then save it without echoing it back.
3. Store it in a `.env` file (or the user's shell config) and lock it down. On Windows, instead run `setx AZLABS_API_KEY "<key>"` in PowerShell once (the user types the key; never echo it) and open a new terminal.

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
6. If a key is ever shown or committed, tell the user to rotate it at https://azlabs.ai/account.

## 3. Commands

```bash
azlabs-groceries starters --country DE --json              # offline search, compare and basket examples; no key needed
azlabs-groceries stores --country NO                      # retailers and plan coverage (no quota cost)
azlabs-groceries history "milk" --retailers pnp --limit 10  # dated prices, one credit
azlabs-groceries compare "2L Coke" --area gauteng         # one product across retailers (South Africa)
azlabs-groceries compare "Vollmilch" --country DE         # any of 32 countries (UK alias accepted for GB)
azlabs-groceries search "bread" --country ZA --retailers za_spar   # SPAR SA
azlabs-groceries search "full cream milk" --retailers pnp,checkers --limit 3
azlabs-groceries barcode 5449000009067                    # EAN-8, UPC-A, EAN-13, GTIN-14
azlabs-groceries basket "Clover Milk 2L" "2x Albany Brown Bread 700g" --delivery
pbpaste | azlabs-groceries parse-cart --json              # parse pasted cart webpage text (no key needed)
azlabs-groceries audit-cart --file cart.txt --delivery    # parse pasted cart + compare offers across stores
azlabs-groceries product pnp 000000000000123456_EA        # one product by retailer id
azlabs-groceries openapi                                  # live spec summary, no key needed
```

Options: `--country <code>`, `--area <slug>`, `--postcode <code>`, `--store-id <id>`, `--retailers a,b`, `--limit <n>`, `--file <path>`, `--delivery`, `--json`, `--base-url <url>`, `--help`, `--version`.
For a shopper's market, use `starters` to find local sample queries: `chips` for search, `comparisons` for compare, and `basket` for basket optimization. These samples do not guarantee availability or prices. Do not confuse sample starters with the paid Starter plan.
Exit codes: `0` ok, `1` API or network error, `2` usage error.

Add `--json` when you need to parse results. Errors then arrive on stderr as `{"error":{"code","message","status"}}`.

### Reading stored prices

Use `history` with a name fragment or `--product-id`. Narrow by `--retailers`, `--size`, `--price-location`, `--from` and `--to` (inclusive YYYY-MM-DD). Check `truncated`. A missing day has no record. Report the observation day when known and identify records from public basket editions separately. A history record does not prove a purchase or watchlist eligibility. Neither the CLI nor MCP can edit watchlists.

### Auditing a pasted webpage cart (Paste-a-Cart)

When the user pastes raw text copied from Pick n Pay, Checkers, Woolworths, SPAR, Makro, Shoprite, or an international grocery cart page (desktop or mobile selection, with or without markdown links):

1. Pipe the raw text into `azlabs-groceries parse-cart --json` (zero API key / quota cost) or run `azlabs-groceries audit-cart [--file <path>] [--delivery] [--retailers a,b] [--json]` directly.
2. The parser automatically extracts `retailer`, `storeBranch`, `area`, `reportedItemCount`, `reportedSubtotal`, `reportedSavings`, and `loyaltyPoints` before stripping navigation chrome and upsell carousels (`We think you may like these`, `You may also like`, `Add to cart` items).
3. Browser copy-paste often omits HTML `<input>` quantity values (`Qty` with no number). When `reportedItemCount` exceeds the line count and line totals sum to `reportedSubtotal`, `parse-cart` / `audit-cart` reconciles `qty` and `unitPrice` (`qtyInferred: true`) and surfaces transparent notes in `warnings[]`. Always mention inferred quantities to the user.

## 4. Answering well

Read `sourceKind` on each offer. A `promotion` is an advertised price. An `observation` is historical, even if the request just ran. Quote `observedAt` when available. `fetchedAt` only records retrieval. Flag `cacheStatus: stale` and include `cacheAgeSeconds` when present. Use `priceLocation` before the retailer summary in `pricedAt`. Check `storeSelection.applied`, `storeSelection.defaultsUsed` and notices before calling a price local. Treat `sample` as an example and `unknown` as unverified. Quote basket totals as estimates if price sources or dates differ.

- Quote prices in the country's currency (for example `R29.99`, `$4.99`, `£2.50`, `€2.49`, `kr 29.90`, `₪12.90`, `¥198`, `MX$35.00`; 24 supported currencies: `ZAR`, `USD`, `GBP`, `CAD`, `AUD`, `EUR`, `NZD`, `CHF`, `SGD`, `SEK`, `AED`, `NOK`, `DKK`, `ILS`, `CZK`, `PLN`, `HUF`, `RUB`, `JPY`, `TWD`, `HKD`, `THB`, `PHP`, `MXN`) and mention the area or postcode the prices are for. `barcode` is South Africa only.
- `cheapestStores` means lowest price among confirmed in-stock offers. `lowestPriceStores` also includes stores with unknown stock (Woolworths and Shoprite do not publish stock). Say which one you mean.
- For barcodes, read `lookup.retailers` before saying a store does not carry an item. `unverifiable`, `not_searched` and `not_in_plan` do not mean out of range.
- Link to the retailer product page from `url`. The API never takes orders.
- No usable requested price on a live lookup costs zero after settlement. A usable unpaired listing can still be charged. Live baskets take up to 15 lines and charge only priced lines. Check both `creditsCharged` and `creditsReturned` because a refund can be partial. A pending refund may still reserve credits. On HTTP 429 wait for `Retry-After`, including `attempt_limit_reached`.
- Check `recovery.reason` and `message`. Display `recovery.alternatives.products` under their own retailers and identify previews. Keep `lastKnownPrices` separate with the original date and unknown current stock. Preserve `sourceAttribution` and never rank either group as requested prices. Use `--no-recovery` on search or compare to omit both. Missing prices do not prove a retailer lacks the item.
- Use one `--retailers pnp,checkers` request. Compare accepts 1–10 and search 1–20 results per retailer. Use `--require-exact` with a postcode or store ID for strict location matching. Cap age with `--max-cache-age-seconds` (0–86400) and `--max-observation-age-days` (0–365).
- Inspect `offerTerms` and `priceStatus`. Never quote complete-basket savings from partial results, reference prices, unknown stock, substitutes or conditional member prices. Compare product subtotals before delivery. Use `currency` even for amounts ending in `Zar`.

## 5. Optional: MCP server

For all ten published tools (including `get_grocery_price_history`), price filters, recovery and partial refund details, print a client configuration with `npx -y @azlabsai/groceries-mcp@1.1.1 install claude-code --npx`. Or build from source with Node 22+:

```bash
git clone https://github.com/AZLabsAI/groceries-sdk.git
cd groceries-sdk && npm ci && npm run build
node packages/mcp/dist/cli.js install claude-code
```

Other clients include `cursor`, `vscode`, `codex`, `claude-desktop` and `windsurf`. Merge the printed output into the client config without overwriting other servers. Never include a key in shared configuration. Call `get_grocery_starters` for DE to test offline. [Client settings](https://github.com/AZLabsAI/groceries-sdk/tree/main/examples/mcp) and [n8n, Make and Zapier templates](https://github.com/AZLabsAI/groceries-sdk/tree/main/examples/automations).

Tools: `get_grocery_starters`, `get_grocery_price_history`, `compare_grocery_prices`, `search_grocery_products`, `lookup_grocery_barcode`, `optimize_grocery_basket`, `get_grocery_product`, `list_grocery_stores`, `parse_grocery_cart`, `audit_grocery_cart`.
Resources: `azlabs://grocery/openapi`, `azlabs://grocery/guide`.

## 6. SDKs

Install the TypeScript SDK with `npm install @azlabsai/groceries@1.1.0`. Keep the key on the server. It includes history, watchlists, price filters, typed recovery and returned credit counts.

```ts
import { createGroceryClient } from "@azlabsai/groceries";

const groceries = createGroceryClient({ apiKey: process.env.AZLABS_API_KEY! });
const res = await groceries.compare("2L Coke", { area: "western-cape" });
console.log(res.matches[0]?.cheapestStores, res.rateLimit.remaining);
```

Python 3.10+ supports history, watchlists, price filters, recovery and partial refund details with the PyPI release.

```bash
python -m pip install azlabs-groceries==1.0.3
```

```python
import os
from azlabs_groceries import GroceryClient

with GroceryClient(api_key=os.environ["AZLABS_API_KEY"]) as client:
    res = client.compare("2L Coke", area="western-cape")
    print([match.cheapest_stores for match in res.matches])
```

## 7. Reference

- Live OpenAPI 3.1 spec: https://azlabs.ai/api/v1/grocery/openapi.json
- Product page and pricing: https://azlabs.ai/products/grocery-api
- Install scripts: https://azlabs.ai/install/groceries.sh and https://azlabs.ai/install/groceries.ps1
- Repositories: https://github.com/AZLabsAI/groceries-sdk and https://gitlab.com/azlabs-ai/groceries-sdk
