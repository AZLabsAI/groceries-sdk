import json
from pathlib import Path

import httpx
import pytest

from azlabs_groceries import AsyncGroceryClient, AzLabsRateLimitError, GroceryClient


FIXTURE = json.loads(Path(__file__).with_name("recovery.json").read_text())
LIMITS = {"X-AZL-Credits-Refunded": "1", "X-AZL-Credits-Returned": "1", "X-AZL-Credits-Charged": "0"}


def lookup(request):
    if request.url.params.get("recovery") == "false":
        return httpx.Response(200, json={"recovery": {"reason": "no_results", "message": "No listings."}})
    return httpx.Response(200, json=FIXTURE, headers=LIMITS)


def verify(result):
    assert result.recovery.reason == "search_unavailable"
    other = result.recovery.alternatives
    assert other.preview and other.stores == ("fr_other",)
    assert other.priced_at["fr_other"] == "Reference branch"
    assert other.location_status["fr_other"] == "reference"
    assert other.products[0].source_attribution == "Example source credit"
    assert result.last_known_prices[0].stock_state == "unknown"
    assert result.last_known_prices[0].fetched_at == "2026-01-01T09:10:00Z"
    assert result.rate_limit.credits_charged == 0 and result.rate_limit.credits_returned == 1


def test_recovery():
    with GroceryClient("fixture", transport=httpx.MockTransport(lookup)) as client:
        result = client.compare("milk", country="FR")
        verify(result)
        assert result.matches == () and result.stores == ("fr_requested",)
        assert client.search("milk", country="FR", recovery=False).recovery.alternatives is None


@pytest.mark.asyncio
async def test_async_recovery():
    async with AsyncGroceryClient("fixture", transport=httpx.MockTransport(lookup)) as client:
        result = await client.search("milk", country="FR")
        verify(result)
        assert result.products == () and result.stores == ("fr_requested",)
        assert (await client.compare("milk", recovery=False)).last_known_prices == ()


def test_partial_and_coverage():
    def handler(request):
        if request.method == "POST":
            return httpx.Response(200, json={
                "recovery": {"reason": "partial_basket", "message": "Only one line priced."},
                "optimalSplitBasket": {"itemsFound": 1, "itemsRequested": 2, "savingsVsBestSingleStoreZar": 0},
                "items": [{"bestOffer": {"sourceAttribution": "Original credit"}}],
            }, headers={**LIMITS, "X-AZL-Credits-Charged": "1"})
        return httpx.Response(200, json={"retailers": [{"coverage": {
            "readiness": "sampled", "checkedAt": None, "probe": "milk", "passedProbes": ["milk"],
            "searchSample": {"distinctProducts": 1}, "completeCatalogue": False,
            "feedSamples": [{"provider": "open-prices", "distinctProducts": 8, "observationWindowDays": 180}],
        }}]})
    with GroceryClient("fixture", transport=httpx.MockTransport(handler)) as client:
        basket = client.optimize_basket(["milk", "bread"])
        assert basket.recovery.reason == "partial_basket"
        assert basket.items[0].best_offer.source_attribution == "Original credit"
        assert basket.rate_limit.credits_charged == basket.rate_limit.credits_returned == 1
        assert basket.rate_limit.credits_refunded
        coverage = client.list_stores().retailers[0].coverage
        assert coverage.readiness == "sampled" and not coverage.complete_catalogue
        assert coverage.search_sample.distinct_products == 1
        assert coverage.feed_samples[0].provider == "open-prices"


def test_attempt_limit_without_retry():
    calls = []
    def handler(request):
        calls.append(request)
        return httpx.Response(429, json={"error": {"code": "attempt_limit_reached", "message": "Wait."}},
                              headers={"X-AZL-Credits-Charged": "0", "Retry-After": "60"})
    with GroceryClient("fixture", transport=httpx.MockTransport(handler)) as client:
        with pytest.raises(AzLabsRateLimitError) as hit:
            client.compare("milk")
        assert hit.value.code == "attempt_limit_reached"
        assert hit.value.retry_after_seconds == hit.value.rate_limit.retry_after_seconds == 60
        assert hit.value.rate_limit.credits_charged == 0 and len(calls) == 1
