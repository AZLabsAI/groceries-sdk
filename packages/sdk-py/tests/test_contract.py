import json

import httpx
import pytest

from azlabs_groceries import AsyncGroceryClient, AzLabsValidationError, GroceryClient


def handler(request: httpx.Request) -> httpx.Response:
    if request.url.path.endswith("/optimize-basket"):
        assert json.loads(request.content) == {
            "items": ["Milk"], "includeDeliveryFees": False, "postcode": "7806",
            "require_exact": True, "max_observation_age_days": 0, "max_cache_age_seconds": 10,
        }
        return httpx.Response(200, json={
            "currency": "ZAR", "locationStatus": {"pnp": "exact"},
            "optimalSplitBasket": {"priceStatus": "incomplete", "savingsVsBestSingleStoreZar": 0,
                                   "verifiedSavingsVsBestSingleStoreZar": None},
            "items": [{"bestOffer": {"memberPrice": 12, "priceStatus": "conditional",
                                      "offerTerms": {"minimumQuantity": 2}}}],
        })
    assert dict(request.url.params) == {
        "q": "Milk", "country": "za", "store": "pnp,checkers", "postcode": "7806", "limit": "10",
        "require_exact": "true", "max_observation_age_days": "0", "max_cache_age_seconds": "10",
    }
    return httpx.Response(200, json={
        "country": "ZA", "currency": "ZAR", "locationStatus": {"pnp": "exact"},
    }, headers={"X-AZL-Credit-Status": "refund_pending", "X-AZL-Refund-Pending": "1", "X-AZL-Credits-Charged": "1"})


FILTERS = dict(postcode="7806", require_exact=True, max_observation_age_days=0, max_cache_age_seconds=10)


def verify(compare, basket):
    assert compare.currency == basket.currency == "ZAR"
    assert compare.location_status == basket.location_status == {"pnp": "exact"}
    assert compare.rate_limit.credit_status == "refund_pending" and compare.rate_limit.refund_pending
    assert not compare.rate_limit.credits_refunded and compare.rate_limit.credits_charged == 1
    assert basket.optimal_split_basket.savings_vs_best_single_store_zar == 0
    assert basket.optimal_split_basket.verified_savings_vs_best_single_store_zar is None
    assert basket.optimal_split_basket.price_status == "incomplete"
    offer = basket.items[0].best_offer
    assert offer.member_price == 12 and offer.price_status == "conditional"
    assert offer.offer_terms == {"minimumQuantity": 2}


def test_contract():
    with GroceryClient("fixture", transport=httpx.MockTransport(handler)) as client:
        verify(client.compare("Milk", store="pnp,checkers", limit=10, **FILTERS),
               client.optimize_basket(["Milk"], **FILTERS))
        with pytest.raises(AzLabsValidationError):
            client.compare("Milk", limit=11)
        with pytest.raises(AzLabsValidationError):
            client.search("Milk", limit=21)


@pytest.mark.asyncio
async def test_async_contract():
    async with AsyncGroceryClient("fixture", transport=httpx.MockTransport(handler)) as client:
        verify(await client.compare("Milk", store="pnp,checkers", limit=10, **FILTERS),
               await client.optimize_basket(["Milk"], **FILTERS))
        with pytest.raises(AzLabsValidationError):
            await client.lookup_barcode("12345678", max_cache_age_seconds=-1)
