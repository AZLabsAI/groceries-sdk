<p>
  <a href="https://azlabs.ai/products/grocery-api">
    <img src="https://azlabs.ai/brand/cobalt/symbol-round-512.png" alt="AZ Labs" width="96" height="96" />
  </a>
</p>

# `azlabs-groceries`

Official Python SDK (sync & async) for the **[AZ Labs Groceries API](https://azlabs.ai/products/grocery-api)**: supermarket prices, basket optimization and barcode matching across **330 stores in 32 countries** (`ZA`, `US`, `CA`, `FR`, `GB`/`UK`, `AU`, `DE`, `NL`, `ES`, `IE`, `NZ`, `CH`, `SG`, `SE`, `IT`, `AE`, `BE`, `AT`, `NO`, `DK`, `FI`, `IL`, `CZ`, `PL`, `HU`, `RU`, `JP`, `TW`, `HK`, `TH`, `PH`, `MX`) and **24 currencies** (`ZAR`, `USD`, `GBP`, `CAD`, `AUD`, `EUR`, `NZD`, `CHF`, `SGD`, `SEK`, `AED`, `NOK`, `DKK`, `ILS`, `CZK`, `PLN`, `HUF`, `RUB`, `JPY`, `TWD`, `HKD`, `THB`, `PHP`, `MXN`).

`from azlabs_groceries import get_market_starters` and `get_market_starters("DE")` return offline search (`chips`), compare (`comparisons`) and basket examples with the market currency. These samples do not assert prices or availability. All 32 markets are supported; `UK` aliases `GB`.

- Python 3.10+, depends only on `httpx>=0.27`
- Both synchronous `GroceryClient` and asynchronous `AsyncGroceryClient` with context manager support
- Strongly typed frozen dataclasses + `py.typed` PEP 561 marker
- Parsed `RateLimitInfo` on every response (including `credits_refunded`)
- Typed exceptions (`AzLabsError`, `AzLabsAuthError`, `AzLabsRateLimitError`, `AzLabsValidationError`, `AzLabsNotFoundError`)
- Bounded exponential backoff retries that avoid charging twice (never retries `4xx` or `429`); see [Timeouts and retries](#timeouts-and-retries)

## Install

In a Python 3.10+ virtual environment, install the [PyPI package](https://pypi.org/project/azlabs-groceries/).

```bash
python -m pip install azlabs-groceries==1.0.3
```

Version 1.0.3 no longer repeats a request that may already have been charged, and waits 45 seconds by default.

Get a [free API key](https://azlabs.ai/account) and set `AZLABS_API_KEY` privately for the examples below. See the [country tutorials](https://azlabs.ai/guides/grocery-api-integration) and [automation examples](https://github.com/AZLabsAI/groceries-sdk/tree/main/examples/automations).

## Missing prices and returned credits

`compare` and `search` return optional `recovery` with `reason`, `message` and, when available, `alternatives`. Keep `alternatives.products` under their own stores and label previews. `last_known_prices` are historical only. Preserve each price's `source_attribution`. Pass `recovery=False` to omit both groups. The original reason and billing remain unchanged.

An empty live lookup costs zero after settlement. Live baskets charge only priced lines. `rate_limit.credits_refunded` may indicate a partial refund. Read `credits_returned` and `credits_charged` separately. For HTTP 429, including `attempt_limit_reached`, wait for `retry_after_seconds` before another request.

Read `verified_savings_vs_best_single_store_zar` for confirmed comparisons. When it is `None`, the legacy numeric field returns zero for compatibility.

## Quickstart (Sync)

```python
import os
from azlabs_groceries import GroceryClient, BasketItemInput

with GroceryClient(api_key=os.environ["AZLABS_API_KEY"]) as client:
    # 1. Compare prices across retailers (any of 32 countries; default ZA)
    comparison = client.compare("2L Coke", country="ZA", area="western-cape", limit=5)
    for match in comparison.matches:
        print(match.name, "cheapest in stock:", match.cheapest_stores, "lowest:", match.lowest_price_stores)
    print("Remaining today:", comparison.rate_limit.remaining)

    # International example (e.g. Germany, Norway, UK, Israel)
    de_milk = client.compare("Vollmilch", country="DE", limit=5)
    print(de_milk.matches)

    # 2. Optimize a multi-item basket or recipe
    basket = client.optimize_basket(
        items=[
            "Clover Full Cream Milk 2L",
            BasketItemInput(query="Albany Superior Brown Bread 700g", quantity=2),
            "Jungle Oats 1kg",
        ],
        area="gauteng",
        include_delivery_fees=True,
    )
    print("Optimal split total (ZAR):", basket.optimal_split_basket.total_zar)

    # 3. Look up a barcode (EAN-8, UPC-A, EAN-13, GTIN-14)
    barcode = client.lookup_barcode("5449000009067", area="western-cape")
    print("Found:", barcode.found, "Retailers:", barcode.lookup.retailers)
```

## Quickstart (Async)

```python
import asyncio
import os
from azlabs_groceries import AsyncGroceryClient

async def main() -> None:
    async with AsyncGroceryClient(api_key=os.environ["AZLABS_API_KEY"]) as client:
        stores = await client.list_stores(country="NO")
        print("Active plan:", stores.plan, "Retailers:", [r.id for r in stores.retailers])

asyncio.run(main())
```

## Timeouts and retries

The default timeout is 45 seconds. The server can take 20 seconds on a search or compare, and a request you stop waiting for can still be charged.

When you leave `max_retries` unset, a request that spends credits is retried (up to twice) only when the failed attempt was not charged: the connection was never established, or a `5xx` response reports `X-AZL-Credits-Charged: 0`. Read timeouts, dropped connections, pending refunds and `5xx` responses without that header are raised to you. Store and watchlist reads are free and are still retried. Watchlist writes are never retried.

Your own settings are used as given. Setting `max_retries` retries every timeout, network error and `5xx` up to that number, and **each attempt may be charged**. Use `max_retries=0` to disable retries. A `timeout` below 20 seconds can abandon requests that are still charged. If you pass your own `http_client`, its timeout applies instead (httpx defaults to 5 seconds), so set it to 45 seconds.

**Changelog (1.0.3):** the default timeout rose from 15 to 45 seconds, and default retries no longer replay requests that may have been charged. Published releases up to 1.0.2 keep the old behavior; pass `timeout=45, max_retries=0` with them.

## Where a price came from

Read `source_kind` on each product, offer or basket line. Label promotions and historical observations explicitly. The source recorded the price on `observed_at`, when available. The API retrieved it at `fetched_at`. Check `cache_status` and `cache_age_seconds` for stale results. Prefer `price_location` to the retailer summary in `priced_at`.

Both clients accept `postcode="7806", store_id="WC21"` on search, compare, South African product lookup and basket optimization. Where available, `store_selection.applied` and `store_selection.defaults_used` distinguish selected locations from reference prices. Check notices when your plan uses defaults.

## Stored prices and watchlists

For current prices use `store="pnp,checkers"` in one request. Compare supports 1–10 results per retailer and search supports 1–20. Search, compare, product lookup and basket optimization accept `require_exact`, `max_observation_age_days` (0–365) and `max_cache_age_seconds` (0–86400). Barcode lookup accepts both age filters. Check `location_status`, `offer_terms`, `price_status` and `errors` before quoting a price. Basket amounts use the response `currency` even when names end in `_zar`. Savings can be `None` when there is no complete, confirmed comparison.

Both clients support `get_price_history(q="milk", store="pnp", limit=10)`. Pass either `q` or `product_id`. Optional filters include `country`, `area`, `size`, `price_location`, `from_date` and `to_date`. The inclusive range defaults to 90 days and allows 366. A successful request costs one credit. Narrow the filters when `truncated` is true. A point with `origin == "basket"` comes from a public edition.

- `list_watchlists()` returns lists, `monitoring_enabled`, limits and the verified webhook origin. Scheduled checks use a separate allowance.
- `create_watchlist(name, items=selections)` starts paused by default. Use `WatchSelection(store, product_id)` from this account's authenticated catalogue searches in the past 30 days. The server checks each new selection.
- `update_watchlist(watchlist_id, expected_updated_at=updated_at, enabled=False)` pauses a list. Omit `items` to preserve products. Sending an array replaces them and removes alerts for dropped products.
- `delete_watchlist(watchlist_id, expected_updated_at=updated_at)` removes the list and associated alerts.

Before opting into webhook delivery, confirm the current `webhook_origin` and pass its `webhook_revision` with `webhook_enabled=True`. On updates also send the latest `expected_updated_at`. The SDK never retries watchlist writes automatically.

## Links

- Documentation & Pricing: [https://azlabs.ai/products/grocery-api](https://azlabs.ai/products/grocery-api)
- Free API Keys: [https://azlabs.ai/account](https://azlabs.ai/account)
- Monorepo, OpenAPI 3.1 Spec & MCP Server: [https://gitlab.com/azlabs-ai/groceries-sdk](https://gitlab.com/azlabs-ai/groceries-sdk)
