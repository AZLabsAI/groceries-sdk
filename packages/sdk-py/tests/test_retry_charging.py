from __future__ import annotations

import httpx
import pytest

from azlabs_groceries import AsyncGroceryClient, AzLabsError, GroceryClient
from azlabs_groceries.constants import DEFAULT_TIMEOUT_SECONDS

CHARGED_CALLS = [
    lambda c: c.search("milk"),
    lambda c: c.compare("milk"),
    lambda c: c.get_product("pnp", "1"),
    lambda c: c.lookup_barcode("6001068127054"),
    lambda c: c.get_price_history(q="milk", country="ZA"),
    lambda c: c.optimize_basket(["milk"]),
    lambda c: c.compare_payload({"pnp": []}),
]


def transport(*outcomes):
    """Replay outcomes in order, repeating the last one. Returns the transport and the call log."""
    calls: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        outcome = outcomes[min(len(calls), len(outcomes) - 1)]
        calls.append(request.url.path)
        if isinstance(outcome, type) and issubclass(outcome, Exception):
            raise outcome("boom", request=request)
        status, headers = outcome
        body = {"query": "milk"} if status == 200 else {"error": {"code": "upstream_error"}}
        return httpx.Response(status, json=body, headers=headers)

    return httpx.MockTransport(handler), calls


async def run(call, mock, **options):
    """Run one call on both clients."""
    with GroceryClient("fixture", transport=mock, retry_delay=0, **options) as client:
        with pytest.raises(AzLabsError):
            call(client)
    async with AsyncGroceryClient("fixture", transport=mock, retry_delay=0, **options) as async_client:
        with pytest.raises(AzLabsError):
            await call(async_client)


def test_default_timeout_exceeds_server_budget() -> None:
    assert DEFAULT_TIMEOUT_SECONDS >= 30
    with GroceryClient("fixture") as client:
        assert client._client.timeout == httpx.Timeout(DEFAULT_TIMEOUT_SECONDS)
    with GroceryClient("fixture", timeout=3) as client:
        assert client._client.timeout == httpx.Timeout(3)


@pytest.mark.asyncio
@pytest.mark.parametrize("call", CHARGED_CALLS)
async def test_charged_request_not_replayed_after_timeout(call) -> None:
    mock, calls = transport(httpx.ReadTimeout)
    await run(call, mock)
    assert len(calls) == 2  # one per client


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "outcome",
    [
        httpx.WriteTimeout,
        httpx.ReadError,
        httpx.RemoteProtocolError,
        (503, {}),
        (504, {}),
        (503, {"x-azl-credits-charged": "1", "x-azl-refund-pending": "1"}),
    ],
)
async def test_ambiguous_failures_not_replayed(outcome) -> None:
    mock, calls = transport(outcome)
    await run(lambda c: c.compare("milk"), mock)
    assert len(calls) == 2


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "outcome",
    [httpx.ConnectError, httpx.ConnectTimeout, httpx.PoolTimeout, (503, {"x-azl-credits-charged": "0"})],
)
async def test_uncharged_failures_retried(outcome) -> None:
    mock, calls = transport(outcome)
    await run(lambda c: c.compare("milk"), mock)
    assert len(calls) == 6


@pytest.mark.asyncio
@pytest.mark.parametrize("max_retries", [0, 1, 2])
async def test_explicit_max_retries_honored(max_retries) -> None:
    mock, calls = transport(httpx.ReadTimeout)
    await run(lambda c: c.compare("milk"), mock, max_retries=max_retries)
    assert len(calls) == 2 * (max_retries + 1)


@pytest.mark.asyncio
@pytest.mark.parametrize("call", [lambda c: c.list_stores(), lambda c: c.list_watchlists()])
async def test_free_reads_still_retried(call) -> None:
    mock, calls = transport(httpx.ReadTimeout)
    await run(call, mock)
    assert len(calls) == 6
