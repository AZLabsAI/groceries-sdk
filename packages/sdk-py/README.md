# `azlabs-groceries`

Official Python SDK (sync & async) for the **[AZ Labs South Africa Grocery Data API](https://azlabs.ai/products/grocery-api)** — live grocery prices, pack-size normalization, GS1 barcode verification, and smart basket optimization across **Pick n Pay, Checkers, Woolworths, Shoprite, and Makro**.

- Python 3.10+, depends only on `httpx>=0.27`
- Both synchronous `GroceryClient` and asynchronous `AsyncGroceryClient` with context manager support
- Strongly typed frozen dataclasses + `py.typed` PEP 561 marker
- Parsed `RateLimitInfo` on every response (including `credits_refunded`)
- Typed exceptions (`AzLabsError`, `AzLabsAuthError`, `AzLabsRateLimitError`, `AzLabsValidationError`, `AzLabsNotFoundError`)
- Bounded exponential backoff retries on `5xx` and transient network errors (never retries `4xx` or `429`)

## Install

```bash
pip install azlabs-groceries
```

Get a free API key (`sk-azl-live-...`) at [https://azlabs.ai/dashboard](https://azlabs.ai/dashboard).

## Quickstart (Sync)

```python
import os
from azlabs_groceries import GroceryClient, BasketItemInput

with GroceryClient(api_key=os.environ["GROCERY_API_KEY"]) as client:
    # 1. Compare prices across South African retailers
    comparison = client.compare("2L Coke", area="western-cape", limit=5)
    for match in comparison.matches:
        print(match.name, "cheapest in stock:", match.cheapest_stores, "lowest:", match.lowest_price_stores)
    print("Remaining today:", comparison.rate_limit.remaining)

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
    async with AsyncGroceryClient(api_key=os.environ["GROCERY_API_KEY"]) as client:
        stores = await client.list_stores()
        print("Active plan:", stores.plan, "Retailers:", [r.id for r in stores.retailers])

asyncio.run(main())
```

## Links

- Documentation & Pricing: [https://azlabs.ai/products/grocery-api](https://azlabs.ai/products/grocery-api)
- Free API Keys: [https://azlabs.ai/dashboard](https://azlabs.ai/dashboard)
- Monorepo, OpenAPI 3.1 Spec & MCP Server: [https://gitlab.com/azlabs-ai/groceries-sdk](https://gitlab.com/azlabs-ai/groceries-sdk)
