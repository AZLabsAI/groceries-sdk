import json

import httpx
import pytest

from azlabs_groceries import (
    AsyncGroceryClient,
    AzLabsError,
    AzLabsValidationError,
    GroceryClient,
    WatchSelection,
)

STAMP = "2026-01-10T12:00:00Z"
LIST_ID = "00000000-0000-4000-8000-000000000001"
ITEM_ID = "00000000-0000-4000-8000-000000000002"
REVISION = "00000000-0000-4000-8000-000000000003"
SELECTION = {"country": "ZA", "store": "pnp", "productId": "fixture", "area": "western-cape",
             "priceLocation": "Market A", "size": "2l"}
POINT = {
    **SELECTION, "name": "Test milk", "price": 30, "currency": "ZAR", "memberPrice": 28, "oldPrice": None,
    "promotions": [], "stockState": "unknown", "sourceKind": "catalogue", "observedAt": None,
    "date": "2026-01-10", "fetchedAt": STAMP, "origin": "basket", "basketItemId": "milk",
}
LIST = {
    "id": LIST_ID, "name": "Test", "enabled": False, "intervalHours": 24, "priceDrop": True, "dropPercent": 1,
    "promotion": True, "restock": True, "webhookEnabled": False, "createdAt": STAMP, "updatedAt": STAMP,
    "items": [{**SELECTION, "id": ITEM_ID, "name": "Test milk", "createdAt": STAMP,
               "nextCheckAt": STAMP, "lastCheckedAt": None}],
}


def transport(calls: list[httpx.Request]) -> httpx.MockTransport:
    def handle(request: httpx.Request) -> httpx.Response:
        calls.append(request)
        assert request.headers["x-azlabs-client"] == "sdk"
        if request.url.path.endswith("/price-history"):
            assert request.method == "GET"
            return httpx.Response(200, json={
                "country": "ZA", "currency": "ZAR", "stores": ["pnp"], "points": [POINT],
                "from": "2026-01-01", "to": "2026-01-31", "truncated": True,
            }, headers={"X-AZL-Credits-Charged": "1"})
        assert request.url.path.endswith("/watchlists")
        if request.method == "GET":
            return httpx.Response(200, json={
                "watchlists": [LIST], "webhookOrigin": None, "webhookRevision": None, "monitoringEnabled": False,
                "limits": {"lists": 5, "itemsPerList": 15, "intervals": [6, 12, 24], "checksPerDay": 5},
            })
        assert request.headers["content-type"] == "application/json"
        if request.method == "DELETE":
            return httpx.Response(200, json={"deleted": True})
        return httpx.Response(201 if request.method == "POST" else 200, json={"watchlist": LIST})
    return httpx.MockTransport(handle)


def test_history_and_watchlist_methods() -> None:
    calls: list[httpx.Request] = []
    with GroceryClient("test", transport=transport(calls)) as client:
        with pytest.raises(AzLabsValidationError):
            client.get_price_history(q="milk", product_id="fixture")
        assert not calls
        history = client.get_price_history(
            product_id="fixture", country="za", store="pnp", area="western-cape", size="2l",
            price_location="Market A", from_date="2026-01-01", to_date="2026-01-31", limit=1,
        )
        assert dict(calls[-1].url.params) == {**SELECTION, "from": "2026-01-01", "to": "2026-01-31", "limit": "1"}
        assert history.truncated and history.rate_limit.credits_charged == 1
        assert history.points[0].origin == "basket" and history.points[0].observed_at is None
        assert history.points[0].fetched_at == STAMP and history.points[0].member_price == 28
        config = client.list_watchlists()
        assert config.limits.intervals == (6, 12, 24) and not config.monitoring_enabled
        assert config.webhook_revision is None and config.watchlists[0].items[0].last_checked_at is None
        item = WatchSelection("pnp", "fixture", country="ZA", area="western-cape", size="2l", price_location="Market A")
        created = client.create_watchlist("Test", items=[item], interval_hours=24)
        assert created.watchlist.updated_at == STAMP
        assert json.loads(calls[-1].content) == {"name": "Test", "items": [SELECTION], "intervalHours": 24}
        client.update_watchlist(LIST_ID, expected_updated_at=STAMP, enabled=False, items=[])
        assert json.loads(calls[-1].content) == {"id": LIST_ID, "expectedUpdatedAt": STAMP, "enabled": False, "items": []}
        assert client.delete_watchlist(LIST_ID, expected_updated_at=STAMP).deleted is True
        assert json.loads(calls[-1].content) == {"id": LIST_ID, "expectedUpdatedAt": STAMP}
        assert [call.method for call in calls] == ["GET", "GET", "POST", "PATCH", "DELETE"]


@pytest.mark.asyncio
async def test_async_insights_preserve_omitted_fields_and_explicit_webhook_revision() -> None:
    calls: list[httpx.Request] = []
    async with AsyncGroceryClient("test", transport=transport(calls)) as client:
        assert (await client.get_price_history(q="Test milk")).points[0].price_location == "Market A"
        assert dict(calls[-1].url.params) == {"q": "Test milk"}
        assert (await client.list_watchlists()).limits.items_per_list == 15
        await client.create_watchlist("Test")
        assert json.loads(calls[-1].content) == {"name": "Test"}
        await client.update_watchlist(LIST_ID, expected_updated_at=STAMP, webhook_enabled=True, webhook_revision=REVISION)
        assert json.loads(calls[-1].content) == {
            "id": LIST_ID, "expectedUpdatedAt": STAMP, "webhookEnabled": True, "webhookRevision": REVISION,
        }
        assert (await client.delete_watchlist(LIST_ID)).deleted is True
        assert [call.method for call in calls] == ["GET", "GET", "POST", "PATCH", "DELETE"]


@pytest.mark.asyncio
async def test_watchlist_mutations_never_replayed() -> None:
    calls = []

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(request.method)
        if request.method == "POST":
            raise httpx.ReadTimeout("response lost")
        return httpx.Response(503, json={"error": {"code": "watchlists_unavailable"}})

    with GroceryClient("test", transport=httpx.MockTransport(handler), retry_delay=0) as client:
        with pytest.raises(AzLabsError):
            client.create_watchlist("Test")
    async with AsyncGroceryClient("test", transport=httpx.MockTransport(handler), retry_delay=0) as async_client:
        with pytest.raises(AzLabsError):
            await async_client.delete_watchlist(LIST_ID)
    assert calls == ["POST", "DELETE"]
