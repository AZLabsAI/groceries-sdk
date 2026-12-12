from __future__ import annotations

import json
from typing import Any

import httpx
import pytest

from azlabs_groceries import (
    AsyncGroceryClient,
    AzLabsAuthError,
    AzLabsError,
    AzLabsNotFoundError,
    AzLabsRateLimitError,
    AzLabsValidationError,
    BasketItemInput,
    COUNTRIES,
    COUNTRY_COUNT,
    COUNTRY_STORE_COUNTS,
    GroceryClient,
    TOTAL_STORE_COUNT,
    normalize_country_code,
)


def _json_response(
    payload: dict[str, Any],
    *,
    status_code: int = 200,
    headers: dict[str, str] | None = None,
) -> httpx.Response:
    base_headers = {
        "Content-Type": "application/json",
        "X-AZL-RateLimit-Limit": "1000",
        "X-AZL-RateLimit-Remaining": "994",
        "X-AZL-Monthly-Limit": "25000",
        "X-AZL-Monthly-Remaining": "24900",
        "X-AZL-Monthly-Reset": "2026-12-31T23:59:59Z",
    }
    if headers:
        base_headers.update(headers)
    return httpx.Response(status_code=status_code, json=payload, headers=base_headers)


def test_requires_non_empty_api_key() -> None:
    with pytest.raises(AzLabsValidationError):
        GroceryClient("")
    with pytest.raises(AzLabsValidationError):
        AsyncGroceryClient("   ")


def test_sync_all_seven_endpoints_and_rate_limits() -> None:
    calls: list[tuple[str, str]] = []

    def handler(request: httpx.Request) -> httpx.Response:
        assert request.headers["authorization"] == "Bearer sk-azl-live-py-test"
        assert request.headers["x-azlabs-client"] == "sdk"
        calls.append((request.method, str(request.url)))

        if request.url.path.endswith("/compare"):
            return _json_response(
                {
                    "query": "2L Coke",
                    "area": "gauteng",
                    "fetchedAt": "2026-11-30T18:00:00Z",
                    "pricedAt": {"checkers": "Checkers Rondebosch"},
                    "matches": [
                        {
                            "name": "Coca-Cola Original 2L",
                            "size": "2l",
                            "cheapestStores": ["checkers"],
                            "lowestPriceStores": ["checkers"],
                            "saving": 4.5,
                            "offers": [
                                {
                                    "store": "checkers",
                                    "storeName": "Checkers",
                                    "productId": "chk-2l",
                                    "name": "Coca-Cola Original 2L",
                                    "price": 24.99,
                                    "priceFormatted": "R24.99",
                                    "inStock": True,
                                    "stockState": "in_stock",
                                    "promotions": [],
                                    "url": "https://azlabs.ai/go/chk-2l",
                                    "unitPrice": {
                                        "value": 1.25,
                                        "per": "100ml",
                                        "label": "R1.25 / 100ml",
                                    },
                                }
                            ],
                        }
                    ],
                    "unmatched": {},
                    "errors": {},
                }
            )
        if request.url.path.endswith("/search"):
            return _json_response(
                {
                    "query": "oats",
                    "stores": ["pnp"],
                    "products": [
                        {
                            "store": "pnp",
                            "storeName": "Pick n Pay",
                            "productId": "208151",
                            "name": "Jungle Oats 1kg",
                            "price": 44.99,
                            "inStock": True,
                            "promotions": [],
                        }
                    ],
                    "errors": {},
                }
            )
        if request.url.path.endswith("/products"):
            return _json_response(
                {
                    "store": "pnp",
                    "product": {
                        "store": "pnp",
                        "storeName": "Pick n Pay",
                        "productId": "208151",
                        "name": "Jungle Oats 1kg",
                        "price": 44.99,
                        "inStock": True,
                        "promotions": [],
                    },
                }
            )
        if "/barcode/" in request.url.path:
            return _json_response(
                {
                    "query": "5449000009067",
                    "barcode": "5449000009067",
                    "format": "EAN-13",
                    "found": True,
                    "matches": [],
                    "unmatched": {},
                    "errors": {},
                    "lookup": {
                        "seed": {
                            "source": "retailer_barcode_search",
                            "store": "woolworths",
                            "name": "Coca-Cola 2L",
                        },
                        "retailers": {
                            "woolworths": {
                                "status": "matched_by_barcode_search",
                                "productId": "5449000009067",
                            },
                            "makro": {"status": "unverifiable"},
                        },
                    },
                }
            )
        if request.url.path.endswith("/stores"):
            return _json_response(
                {
                    "country": "ZA",
                    "plan": "pro",
                    "count": 5,
                    "retailers": [
                        {
                            "id": "pnp",
                            "name": "Pick n Pay",
                            "displayName": "Pick n Pay South Africa",
                            "country": "ZA",
                            "currency": "ZAR",
                            "pricing": "default-store",
                            "pricingNote": "Claremont",
                            "includedInPlan": True,
                            "stores": [
                                {
                                    "code": "WC18",
                                    "name": "Pick n Pay Claremont",
                                    "region": "Western Cape",
                                    "isDefault": True,
                                }
                            ],
                            "features": {
                                "liveStock": True,
                                "promotions": True,
                                "productImages": True,
                                "aisleInfo": False,
                                "barcodes": "yes",
                            },
                        }
                    ],
                }
            )
        if request.url.path.endswith("/optimize-basket"):
            body = json.loads(request.content.decode())
            assert body["includeDeliveryFees"] is True
            assert len(body["items"]) == 2
            return _json_response(
                {
                    "mode": "live-compute",
                    "area": "gauteng",
                    "items": [],
                    "singleStoreOptions": [
                        {
                            "store": "checkers",
                            "storeName": "Checkers",
                            "itemsFound": 2,
                            "itemsRequested": 2,
                            "missingItems": [],
                            "subtotalZar": 80.0,
                            "deliveryFeeZar": 35.0,
                            "totalZar": 115.0,
                        }
                    ],
                    "optimalSplitBasket": {
                        "itemsFound": 2,
                        "itemsRequested": 2,
                        "storesUsed": ["checkers", "pnp"],
                        "subtotalZar": 72.0,
                        "deliveryFeesZar": 35.0,
                        "totalZar": 107.0,
                        "savingsVsBestSingleStoreZar": 8.0,
                        "lineItems": [],
                    },
                    "errors": {},
                },
                headers={"X-AZL-Credits-Charged": "2"},
            )
        if request.url.path.endswith("/compare-payload"):
            return _json_response(
                {
                    "mode": "byo-payload",
                    "query": "milk",
                    "matches": [],
                    "unmatched": {},
                    "errors": {},
                }
            )
        return _json_response({"error": {"code": "not_found", "message": "unknown"}}, status_code=404)

    transport = httpx.MockTransport(handler)
    with GroceryClient("sk-azl-live-py-test", transport=transport, retry_delay=0.0) as client:
        comp = client.compare("2L Coke", area="gauteng", limit=5)
        assert comp.matches[0].offers[0].price == 24.99
        assert comp.matches[0].offers[0].unit_price is not None
        assert comp.matches[0].offers[0].unit_price.label == "R1.25 / 100ml"
        assert comp.rate_limit.remaining == 994
        assert client.last_rate_limit == comp.rate_limit

        search = client.search("oats", store="pnp", limit=3)
        assert search.products[0].product_id == "208151"

        prod = client.get_product("pnp", "208151", include="barcodes")
        assert prod.product.name == "Jungle Oats 1kg"

        barcode = client.lookup_barcode("5449000009067", area="gauteng")
        assert barcode.found is True
        assert barcode.lookup.retailers["makro"].status == "unverifiable"

        stores = client.list_stores()
        assert stores.plan == "pro"
        assert stores.retailers[0].included_in_plan is True

        basket = client.optimize_basket(
            ["2L Coke", BasketItemInput("Albany Bread 700g", quantity=2)],
            area="gauteng",
            include_delivery_fees=True,
        )
        assert basket.optimal_split_basket.total_zar == 107.0
        assert basket.rate_limit.credits_charged == 2

        byo = client.compare_payload(
            {"pnp": [{"name": "Clover Milk 2L", "price": 38.99}]},
            query="milk",
        )
        assert byo.mode == "byo-payload"

    assert len(calls) == 7


def test_sync_errors_and_no_retry_on_4xx() -> None:
    attempts = 0

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal attempts
        attempts += 1
        q = request.url.params.get("q")
        if q == "400":
            return _json_response({"error": {"code": "bad", "message": "bad req"}}, status_code=400)
        if q == "401":
            return _json_response({"error": {"code": "invalid_api_key", "message": "bad key"}}, status_code=401)
        if q == "403":
            return _json_response(
                {"error": {"code": "store_requires_plan", "message": "upgrade"}},
                status_code=403,
                headers={"X-AZL-Credits-Refunded": "1"},
            )
        if q == "404":
            return _json_response({"error": {"code": "not_found", "message": "missing"}}, status_code=404)
        if q == "429":
            return _json_response(
                {"error": {"code": "daily_limit_reached", "message": "limit hit", "resets_at": "2026-12-01T00:00:00Z"}},
                status_code=429,
                headers={"Retry-After": "90"},
            )
        return _json_response({"error": {"code": "err", "message": "boom"}}, status_code=500)

    transport = httpx.MockTransport(handler)
    with GroceryClient("sk-test", transport=transport, max_retries=3, retry_delay=0.0) as client:
        with pytest.raises(AzLabsValidationError):
            client.compare("400")
        assert attempts == 1

        with pytest.raises(AzLabsAuthError):
            client.compare("401")
        assert attempts == 2

        with pytest.raises(AzLabsAuthError) as exc_403:
            client.compare("403")
        assert exc_403.value.rate_limit is not None
        assert exc_403.value.rate_limit.credits_refunded is True
        assert attempts == 3

        with pytest.raises(AzLabsNotFoundError):
            client.compare("404")
        assert attempts == 4

        with pytest.raises(AzLabsRateLimitError) as exc_429:
            client.compare("429")
        assert exc_429.value.retry_after_seconds == 90
        assert exc_429.value.resets_at == "2026-12-01T00:00:00Z"
        assert attempts == 5


def test_sync_retries_transient_5xx() -> None:
    attempts = 0

    def handler(_request: httpx.Request) -> httpx.Response:
        nonlocal attempts
        attempts += 1
        if attempts < 3:
            return _json_response({"error": {"code": "upstream", "message": "retry"}}, status_code=503)
        return _json_response({"query": "milk", "matches": [], "unmatched": {}, "errors": {}})

    transport = httpx.MockTransport(handler)
    with GroceryClient("sk-test", transport=transport, max_retries=2, retry_delay=0.0) as client:
        res = client.compare("milk")
        assert res.query == "milk"
        assert attempts == 3


@pytest.mark.asyncio
async def test_async_client_retries_and_endpoints() -> None:
    attempts = 0

    async def handler(request: httpx.Request) -> httpx.Response:
        nonlocal attempts
        assert request.headers["x-azlabs-client"] == "sdk"
        attempts += 1
        if request.url.path.endswith("/compare") and attempts == 1:
            return _json_response({"error": {"code": "upstream", "message": "temp"}}, status_code=502)
        if request.url.path.endswith("/compare"):
            return _json_response({"query": "bread", "matches": [], "unmatched": {}, "errors": {}})
        if request.url.path.endswith("/search"):
            return _json_response({"query": "milk", "stores": ["pnp"], "products": [], "errors": {}})
        if "/barcode/" in request.url.path:
            return _json_response(
                {
                    "query": "5449000009067",
                    "barcode": "5449000009067",
                    "format": "EAN-13",
                    "found": False,
                    "matches": [],
                    "unmatched": {},
                    "errors": {},
                    "lookup": {"seed": None, "retailers": {"woolworths": {"status": "not_found"}}},
                }
            )
        if request.url.path.endswith("/optimize-basket"):
            return _json_response(
                {
                    "mode": "live-compute",
                    "items": [],
                    "singleStoreOptions": [],
                    "optimalSplitBasket": {
                        "itemsFound": 1,
                        "itemsRequested": 1,
                        "storesUsed": ["pnp"],
                        "subtotalZar": 25.0,
                        "deliveryFeesZar": 0.0,
                        "totalZar": 25.0,
                        "savingsVsBestSingleStoreZar": 0.0,
                        "lineItems": [],
                    },
                    "errors": {},
                }
            )
        if request.url.path.endswith("/compare-payload"):
            return _json_response({"mode": "byo-payload", "query": "test", "matches": [], "unmatched": {}, "errors": {}})
        if request.url.path.endswith("/stores"):
            return _json_response({"country": "ZA", "plan": "free", "count": 5, "retailers": []})
        return _json_response({"error": {"code": "err", "message": "err"}}, status_code=500)

    transport = httpx.MockTransport(handler)
    async with AsyncGroceryClient(
        "sk-test-async",
        transport=transport,
        max_retries=2,
        retry_delay=0.0,
    ) as client:
        comp = await client.compare("bread", area="western-cape")
        assert comp.query == "bread"
        assert attempts == 2

        search = await client.search("milk", store="pnp")
        assert search.stores == ("pnp",)

        barcode = await client.lookup_barcode("5449000009067")
        assert barcode.found is False
        assert barcode.lookup.retailers["woolworths"].status == "not_found"

        basket = await client.optimize_basket(["2L Coke"])
        assert basket.optimal_split_basket.total_zar == 25.0

        byo = await client.compare_payload({"pnp": [{"name": "Test 1L", "price": 10.0}]}, query="test")
        assert byo.mode == "byo-payload"

        stores = await client.list_stores()
        assert stores.country == "ZA"

        with pytest.raises(AzLabsError) as exc_500:
            await client.get_product("pnp", "999")
        assert exc_500.value.status == 500


def test_client_side_input_validation() -> None:
    transport = httpx.MockTransport(lambda _r: _json_response({}))
    with GroceryClient("sk-test", transport=transport) as client:
        with pytest.raises(AzLabsValidationError):
            client.compare("   ")
        with pytest.raises(AzLabsValidationError):
            client.search("")
        with pytest.raises(AzLabsValidationError):
            client.get_product("pnp", "")
        with pytest.raises(AzLabsValidationError):
            client.lookup_barcode(" ")
        with pytest.raises(AzLabsValidationError):
            client.optimize_basket([])
        with pytest.raises(AzLabsValidationError):
            client.optimize_basket([f"item-{i}" for i in range(16)])
        with pytest.raises(AzLabsValidationError):
            client.compare_payload({})


def test_22_countries_251_stores_and_country_params() -> None:
    assert COUNTRY_COUNT == 22
    assert len(COUNTRIES) == 22
    assert sum(COUNTRY_STORE_COUNTS.values()) == 251
    assert TOTAL_STORE_COUNT == 251
    assert normalize_country_code("uk") == "GB"
    assert normalize_country_code("NO") == "NO"
    assert normalize_country_code("il") == "IL"
    assert normalize_country_code("zz") is None

    seen: list[tuple[str, str, dict[str, Any] | None]] = []

    def handler(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content.decode()) if request.content else None
        seen.append((request.method, str(request.url), body))
        if request.url.path.endswith("/stores"):
            return _json_response({"country": "GB", "plan": "pro", "count": 10, "retailers": []})
        if request.url.path.endswith("/compare"):
            return _json_response({"query": "Melk", "matches": [], "unmatched": {}, "errors": {}})
        if request.url.path.endswith("/optimize-basket"):
            return _json_response(
                {
                    "mode": "live-compute",
                    "items": [],
                    "singleStoreOptions": [],
                    "optimalSplitBasket": {
                        "itemsFound": 0,
                        "itemsRequested": 1,
                        "storesUsed": [],
                        "subtotalZar": 0.0,
                        "deliveryFeesZar": 0.0,
                        "totalZar": 0.0,
                        "savingsVsBestSingleStoreZar": 0.0,
                        "lineItems": [],
                    },
                    "errors": {},
                }
            )
        return _json_response({"query": "milk", "stores": [], "products": [], "errors": {}})

    transport = httpx.MockTransport(handler)
    with GroceryClient("sk-test", transport=transport) as client:
        client.list_stores(country="UK")
        client.compare("Melk", country="NO", store="no_meny")
        client.search("Maito", country="FI")
        client.optimize_basket(["Volle melk"], country="BE")

    assert "country=gb" in seen[0][1]
    assert "country=no" in seen[1][1]
    assert "store=no_meny" in seen[1][1]
    assert "country=fi" in seen[2][1]
    assert seen[3][2] is not None and seen[3][2]["country"] == "be"
