import json

import httpx
import pytest

from azlabs_groceries import AsyncGroceryClient, GroceryClient, Product, StoreSelection


EVIDENCE = {
    "sourceKind": "observation", "observedAt": "2026-03-03",
    "fetchedAt": "2026-11-30T10:00:00Z", "cacheStatus": "stale",
    "cacheAgeSeconds": 3600, "priceLocation": "Market A",
}
SELECTION = {"postcode": "7806", "applied": {"pnp": "Constantia"}, "defaultsUsed": {"checkers": "Rondebosch"}}


def handler(request: httpx.Request) -> httpx.Response:
    endpoint = request.url.path.split("/")[-1]
    if endpoint == "stores":
        return httpx.Response(200, json={"retailers": [{"sourceKind": "mixed"}]})
    params = json.loads(request.content) if request.method == "POST" else request.url.params
    assert params["postcode"] == "7806"
    assert params["store_id"] == "WC21"
    assert params["area"] == "western-cape"
    return httpx.Response(200, json={
        "country": "ZA", "storeSelection": SELECTION, "product": EVIDENCE, "products": [EVIDENCE],
        "matches": [{"offers": [EVIDENCE]}], "items": [{"bestOffer": EVIDENCE, "offersByStore": {"pnp": EVIDENCE}}],
        "optimalSplitBasket": {"lineItems": [{"chosenOffer": EVIDENCE}]},
    })


def test_all_price_models_and_legacy_responses() -> None:
    with GroceryClient("test", transport=httpx.MockTransport(handler)) as client:
        options = {"postcode": "7806", "store_id": "WC21", "area": "western-cape"}
        product = client.get_product("pnp", "x1", **options).product
        compare = client.compare("milk", **options)
        search = client.search("milk", **options)
        basket = client.optimize_basket(["milk"], **options)
        assert client.list_stores().retailers[0].source_kind == "mixed"
    for response in [compare, search, basket]:
        assert response.country == "ZA"
        assert response.store_selection == StoreSelection("7806", {"pnp": "Constantia"}, {"checkers": "Rondebosch"})
    for item in [
        product, compare.matches[0].offers[0], search.products[0], basket.items[0].best_offer,
        basket.items[0].offers_by_store["pnp"], basket.optimal_split_basket.line_items[0].chosen_offer,
    ]:
        assert item.source_kind == "observation"
        assert item.observed_at == "2026-03-03"
        assert item.fetched_at == "2026-11-30T10:00:00Z"
        assert item.cache_status == "stale" and item.cache_age_seconds == 3600
        assert item.price_location == "Market A"
    assert Product.from_dict({}).source_kind is None
    assert Product.from_dict({"priceObservedAt": "2026-02-01"}).observed_at == "2026-02-01"
    assert Product.from_dict({"priceObservedAt": "2026-02-01", "observedAt": None}).observed_at is None


@pytest.mark.asyncio
async def test_async_product_and_basket_context() -> None:
    async with AsyncGroceryClient("test", transport=httpx.MockTransport(handler)) as client:
        options = {"postcode": "7806", "store_id": "WC21", "area": "western-cape"}
        assert (await client.get_product("pnp", "x1", **options)).product.cache_status == "stale"
        basket = await client.optimize_basket(["milk"], **options)
        assert basket.store_selection.applied == {"pnp": "Constantia"}
