from __future__ import annotations

import asyncio
import random
import time
from email.utils import parsedate_to_datetime
from typing import Any, Literal, Mapping, Sequence
from urllib.parse import quote

import httpx

from .constants import (
    DEFAULT_BASE_URL,
    DEFAULT_MAX_RETRIES,
    DEFAULT_RETRY_DELAY_SECONDS,
    DEFAULT_TIMEOUT_SECONDS,
    MAX_BASKET_ITEMS,
    MAX_RETRY_DELAY_SECONDS,
    AreaSlug,
    CountryCode,
    IncludeOption,
    SearchStoreFilter,
    StoreSlug,
    normalize_country_code,
)
from .errors import (
    AzLabsAuthError,
    AzLabsError,
    AzLabsNotFoundError,
    AzLabsRateLimitError,
    AzLabsValidationError,
)
from .insights import (
    DeleteWatchlistResponse,
    GroceryWatchlist,
    PriceHistoryResponse,
    WatchSelection,
    WatchlistResponse,
    WatchlistsResponse,
    history_params,
    watchlist_payload,
)
from .models import (
    BarcodeResponse,
    BasketItemDict,
    BasketItemInput,
    CompareResponse,
    OptimizeBasketResponse,
    ProductResponse,
    RateLimitInfo,
    SearchResponse,
    StoresResponse,
)


def _parse_int_header(headers: httpx.Headers, name: str) -> int | None:
    raw = headers.get(name)
    if raw is None or not raw.strip():
        return None
    try:
        return int(raw.strip())
    except ValueError:
        return None


def parse_rate_limit_headers(headers: httpx.Headers) -> RateLimitInfo:
    limit = _parse_int_header(headers, "x-azl-ratelimit-limit")
    remaining = _parse_int_header(headers, "x-azl-ratelimit-remaining")
    if remaining is None:
        remaining = _parse_int_header(headers, "x-azl-quota-remaining")
    monthly_remaining = _parse_int_header(headers, "x-azl-monthly-remaining")
    monthly_limit = _parse_int_header(headers, "x-azl-monthly-limit")
    monthly_reset_raw = headers.get("x-azl-monthly-reset")
    monthly_reset = monthly_reset_raw.strip() if monthly_reset_raw and monthly_reset_raw.strip() else None
    refunded_raw = (headers.get("x-azl-credits-refunded") or "").strip().lower()
    credits_refunded = refunded_raw in ("1", "true")
    credits_charged = _parse_int_header(headers, "x-azl-credits-charged")

    return RateLimitInfo(
        limit=limit,
        remaining=remaining,
        monthly_remaining=monthly_remaining,
        monthly_limit=monthly_limit,
        monthly_reset=monthly_reset,
        credits_refunded=credits_refunded,
        credits_charged=credits_charged,
        credits_returned=_parse_int_header(headers, "x-azl-credits-returned"),
        retry_after_seconds=_parse_retry_after(headers),
        credit_status=headers.get("x-azl-credit-status"),
        refund_pending=headers.get("x-azl-refund-pending") == "1",
    )


def _parse_retry_after(headers: httpx.Headers) -> int | None:
    raw = (headers.get("retry-after") or "").strip()
    if not raw:
        return None
    if raw.isdigit():
        return int(raw)
    try:
        dt = parsedate_to_datetime(raw)
        return max(0, int(dt.timestamp() - time.time()))
    except (TypeError, ValueError):
        return None


def _compute_backoff(base_delay: float, attempt: int) -> float:
    if base_delay <= 0:
        return 0.0
    exp = min(base_delay * (2**attempt), MAX_RETRY_DELAY_SECONDS)
    jitter = random.random() * exp * 0.25
    return exp + jitter


def _parse_json_body(response: httpx.Response) -> dict[str, Any]:
    if not response.content:
        return {}
    try:
        parsed = response.json()
    except ValueError:
        return {"raw": response.text}
    if isinstance(parsed, dict):
        return parsed
    return {"data": parsed}


def _build_http_error(
    response: httpx.Response,
    payload: dict[str, Any],
    rate_limit: RateLimitInfo,
) -> AzLabsError:
    err_obj = payload.get("error") if isinstance(payload.get("error"), Mapping) else {}
    code = str(err_obj.get("code") or f"http_{response.status_code}")
    message = str(
        err_obj.get("message")
        or f"AZ Labs Grocery API returned HTTP {response.status_code}."
    )

    if response.status_code == 400:
        return AzLabsValidationError(
            message,
            status=400,
            code=code,
            rate_limit=rate_limit,
            details=payload,
        )
    if response.status_code in (401, 403):
        return AzLabsAuthError(
            message,
            status=response.status_code,
            code=code,
            rate_limit=rate_limit,
            details=payload,
            required_plan=err_obj.get("requiredPlan"),
        )
    if response.status_code == 404:
        return AzLabsNotFoundError(
            message,
            status=404,
            code=code,
            rate_limit=rate_limit,
            details=payload,
        )
    if response.status_code == 429:
        return AzLabsRateLimitError(
            message,
            status=429,
            code=code,
            rate_limit=rate_limit,
            details=payload,
            retry_after_seconds=rate_limit.retry_after_seconds,
            resets_at=err_obj.get("resets_at") or payload.get("resets_at"),
            upgrade_url=err_obj.get("upgrade_url") or payload.get("upgrade_url"),
            plan_url=err_obj.get("plan_url") or payload.get("plan_url"),
        )
    return AzLabsError(
        message,
        status=response.status_code,
        code=code,
        rate_limit=rate_limit,
        details=payload,
    )


def _normalize_country_param(country: CountryCode | str | None) -> str | None:
    if country is None:
        return None
    trimmed = country.strip()
    if not trimmed:
        return None
    normalized = normalize_country_code(trimmed)
    return (normalized or trimmed).lower()


def _target_country(country: str | None, store: str | None) -> str | None:
    explicit = _normalize_country_param(country)
    return explicit or ("za" if store and ("," in store or store.startswith("za_")) else None)


def _bounded(name: str, value: int | None, minimum: int, maximum: int) -> int | None:
    if value is not None and (type(value) is not int or not minimum <= value <= maximum):
        raise AzLabsValidationError(
            f"{name} must be an integer from {minimum} to {maximum}.", code=f"invalid_{name}"
        )
    return value


def _price_filters(days: int | None, seconds: int | None, exact: bool | None = None) -> dict[str, Any]:
    values = {
        "max_observation_age_days": _bounded("max_observation_age_days", days, 0, 365),
        "max_cache_age_seconds": _bounded("max_cache_age_seconds", seconds, 0, 86400),
        "require_exact": exact,
    }
    return {key: value for key, value in values.items() if value is not None}


def _clean_params(params: Mapping[str, Any]) -> dict[str, str]:
    return {
        k: str(v).lower() if isinstance(v, bool) else str(v)
        for k, v in params.items()
        if v is not None and v != ""
    }


def _serialize_basket_items(
    items: Sequence[str | BasketItemInput | BasketItemDict | Mapping[str, Any]],
) -> list[str | dict[str, Any]]:
    if not items:
        raise AzLabsValidationError(
            'Parameter "items" must contain 1 to 15 item queries.',
            code="missing_items",
        )
    if len(items) > MAX_BASKET_ITEMS:
        raise AzLabsValidationError(
            f"A basket request may include at most {MAX_BASKET_ITEMS} items.",
            code="too_many_items",
        )
    serialized: list[str | dict[str, Any]] = []
    for item in items:
        if isinstance(item, str):
            serialized.append(item)
        elif isinstance(item, BasketItemInput):
            serialized.append(item.to_payload())
        elif isinstance(item, Mapping):
            serialized.append(dict(item))
        else:
            raise AzLabsValidationError(
                "Each basket item must be a string, BasketItemInput, or dict with a 'query' key.",
                code="invalid_item",
            )
    return serialized


# Raised before a connection exists, so the request never reached the server.
_UNSENT_ERRORS = (httpx.ConnectError, httpx.ConnectTimeout, httpx.PoolTimeout)


class _BaseGroceryClient:
    def __init__(
        self,
        api_key: str,
        *,
        base_url: str = DEFAULT_BASE_URL,
        timeout: float = DEFAULT_TIMEOUT_SECONDS,
        max_retries: int | None = None,
        retry_delay: float = DEFAULT_RETRY_DELAY_SECONDS,
    ) -> None:
        if not isinstance(api_key, str) or not api_key.strip():
            raise AzLabsValidationError(
                "A non-empty api_key is required. Create a free key at https://azlabs.ai/account.",
                code="missing_api_key",
            )
        self._api_key = api_key.strip()
        self._base_url = base_url.rstrip("/")
        self._timeout = timeout
        self._explicit_retries = max_retries is not None
        self._max_retries = DEFAULT_MAX_RETRIES if max_retries is None else max(0, int(max_retries))
        self._retry_delay = max(0.0, float(retry_delay))
        self.last_rate_limit: RateLimitInfo | None = None

    def _may_replay_charge(self, path: str) -> bool:
        # Everything except store and watchlist reads spends credits. Unless the caller set
        # max_retries, replay those only when the failed attempt demonstrably cost nothing.
        return self._explicit_retries or path in ("/stores", "/watchlists")

    def _headers(self) -> dict[str, str]:
        return {
            "Authorization": f"Bearer {self._api_key}",
            "Accept": "application/json",
            "X-AZLabs-Client": "sdk",
        }


class GroceryClient(_BaseGroceryClient):
    """Synchronous client for the AZ Labs Grocery Data API (330 stores across 32 countries)."""

    def __init__(
        self,
        api_key: str,
        *,
        base_url: str = DEFAULT_BASE_URL,
        timeout: float = DEFAULT_TIMEOUT_SECONDS,
        max_retries: int | None = None,
        retry_delay: float = DEFAULT_RETRY_DELAY_SECONDS,
        transport: httpx.BaseTransport | None = None,
        http_client: httpx.Client | None = None,
    ) -> None:
        super().__init__(
            api_key,
            base_url=base_url,
            timeout=timeout,
            max_retries=max_retries,
            retry_delay=retry_delay,
        )
        self._owns_client = http_client is None
        self._client = http_client or httpx.Client(
            base_url=self._base_url,
            timeout=self._timeout,
            headers=self._headers(),
            transport=transport,
        )

    def __enter__(self) -> GroceryClient:
        return self

    def __exit__(self, *args: object) -> None:
        self.close()

    def close(self) -> None:
        if self._owns_client:
            self._client.close()

    def _request(
        self,
        method: str,
        path: str,
        *,
        params: Mapping[str, Any] | None = None,
        json_body: Mapping[str, Any] | None = None,
    ) -> tuple[dict[str, Any], RateLimitInfo]:
        cleaned_params = _clean_params(params or {})
        last_error: Exception | None = None

        # A write may have committed even when its response is lost.
        retries = 0 if path == "/watchlists" and method != "GET" else self._max_retries
        may_replay_charge = self._may_replay_charge(path)
        for attempt in range(retries + 1):
            try:
                response = self._client.request(
                    method,
                    path,
                    params=cleaned_params or None,
                    json=json_body,
                    headers=self._headers(),
                )
            except httpx.HTTPError as exc:
                last_error = AzLabsError(
                    f"Network error calling AZ Labs Grocery API: {exc}",
                    status=0,
                    code="timeout" if isinstance(exc, httpx.TimeoutException) else "network_error",
                )
                if attempt < retries and (may_replay_charge or isinstance(exc, _UNSENT_ERRORS)):
                    delay = _compute_backoff(self._retry_delay, attempt)
                    if delay > 0:
                        time.sleep(delay)
                    continue
                raise last_error from exc

            rate_limit = parse_rate_limit_headers(response.headers)
            self.last_rate_limit = rate_limit
            payload = _parse_json_body(response)

            if response.is_success:
                return payload, rate_limit

            err = _build_http_error(response, payload, rate_limit)
            # A missing or non-zero charge header (gateway timeout, pending refund) is not proof of no charge.
            if (response.status_code >= 500 and attempt < retries
                    and (may_replay_charge or rate_limit.credits_charged == 0)):
                last_error = err
                delay = _compute_backoff(self._retry_delay, attempt)
                if delay > 0:
                    time.sleep(delay)
                continue
            raise err

        raise last_error or AzLabsError("Request failed after retries.")

    def get_price_history(
        self, *, q: str | None = None, product_id: str | None = None,
        country: CountryCode | str | None = None, store: str | None = None,
        area: AreaSlug | str | None = None, size: str | None = None,
        price_location: str | None = None, from_date: str | None = None,
        to_date: str | None = None, limit: int | None = None,
    ) -> PriceHistoryResponse:
        """Read stored prices using either a name fragment or an exact product ID."""
        params = history_params(q, product_id, country, store, area, size, price_location, from_date, to_date, limit)
        data, rate_limit = self._request("GET", "/price-history", params=params)
        return PriceHistoryResponse.from_dict(data, rate_limit)

    def list_watchlists(self) -> WatchlistsResponse:
        data, rate_limit = self._request("GET", "/watchlists")
        return WatchlistsResponse.from_dict(data, rate_limit)

    def create_watchlist(
        self, name: str, *,
        items: Sequence[WatchSelection] | None = None, enabled: bool | None = None,
        interval_hours: Literal[6, 12, 24] | None = None, price_drop: bool | None = None,
        drop_percent: int | None = None, promotion: bool | None = None, restock: bool | None = None,
        webhook_enabled: bool | None = None, webhook_revision: str | None = None,
    ) -> WatchlistResponse:
        """New lists are paused unless explicitly enabled."""
        body = watchlist_payload(
            name=name, items=items, enabled=enabled, interval_hours=interval_hours,
            price_drop=price_drop, drop_percent=drop_percent, promotion=promotion, restock=restock,
            webhook_enabled=webhook_enabled, webhook_revision=webhook_revision,
        )
        data, rate_limit = self._request("POST", "/watchlists", json_body=body)
        return WatchlistResponse(GroceryWatchlist.from_dict(data["watchlist"]), rate_limit)

    def update_watchlist(
        self, watchlist_id: str, *, name: str | None = None, expected_updated_at: str | None = None,
        items: Sequence[WatchSelection] | None = None, enabled: bool | None = None,
        interval_hours: Literal[6, 12, 24] | None = None, price_drop: bool | None = None,
        drop_percent: int | None = None, promotion: bool | None = None, restock: bool | None = None,
        webhook_enabled: bool | None = None, webhook_revision: str | None = None,
    ) -> WatchlistResponse:
        """Omit items to preserve products. Sending items replaces all products."""
        body = watchlist_payload(
            watchlist_id=watchlist_id, expected_updated_at=expected_updated_at,
            name=name, items=items, enabled=enabled, interval_hours=interval_hours,
            price_drop=price_drop, drop_percent=drop_percent, promotion=promotion, restock=restock,
            webhook_enabled=webhook_enabled, webhook_revision=webhook_revision,
        )
        data, rate_limit = self._request("PATCH", "/watchlists", json_body=body)
        return WatchlistResponse(GroceryWatchlist.from_dict(data["watchlist"]), rate_limit)

    def delete_watchlist(
        self, watchlist_id: str, *, expected_updated_at: str | None = None,
    ) -> DeleteWatchlistResponse:
        """Delete the selected list, its products and associated alerts."""
        body = watchlist_payload(watchlist_id=watchlist_id, expected_updated_at=expected_updated_at)
        data, rate_limit = self._request("DELETE", "/watchlists", json_body=body)
        return DeleteWatchlistResponse(data["deleted"], rate_limit)

    def compare(
        self,
        query: str,
        *,
        recovery: bool | None = None,
        country: CountryCode | str | None = None,
        store: str | None = None,
        area: AreaSlug | str | None = None,
        limit: int | None = None,
        include: IncludeOption | str | None = None,
        postcode: str | None = None,
        store_id: str | None = None,
        require_exact: bool | None = None,
        max_observation_age_days: int | None = None,
        max_cache_age_seconds: int | None = None,
    ) -> CompareResponse:
        trimmed = query.strip()
        if not trimmed:
            raise AzLabsValidationError('Parameter "query" must be non-empty.', code="missing_query")
        data, rate_limit = self._request(
            "GET",
            "/compare",
            params={
                **_price_filters(max_observation_age_days, max_cache_age_seconds, require_exact),
                "q": trimmed,
                "country": _target_country(country, store),
                "store": store,
                "area": area,
                "limit": _bounded("limit", limit, 1, 10),
                "recovery": recovery,
                "include": include,
                "postcode": postcode,
                "store_id": store_id,
            },
        )
        return CompareResponse.from_dict(data, rate_limit)

    def search(
        self,
        query: str,
        *,
        recovery: bool | None = None,
        store: SearchStoreFilter | str | None = None,
        country: CountryCode | str | None = None,
        area: AreaSlug | str | None = None,
        limit: int | None = None,
        include: IncludeOption | str | None = None,
        postcode: str | None = None,
        store_id: str | None = None,
        require_exact: bool | None = None,
        max_observation_age_days: int | None = None,
        max_cache_age_seconds: int | None = None,
    ) -> SearchResponse:
        trimmed = query.strip()
        if not trimmed:
            raise AzLabsValidationError('Parameter "query" must be non-empty.', code="missing_query")
        data, rate_limit = self._request(
            "GET",
            "/search",
            params={
                **_price_filters(max_observation_age_days, max_cache_age_seconds, require_exact),
                "q": trimmed,
                "store": store,
                "country": _target_country(country, store),
                "area": area,
                "limit": _bounded("limit", limit, 1, 20),
                "recovery": recovery,
                "include": include,
                "postcode": postcode,
                "store_id": store_id,
            },
        )
        return SearchResponse.from_dict(data, rate_limit)

    def get_product(
        self,
        store: StoreSlug | str,
        product_id: str,
        *,
        include: IncludeOption | str | None = None,
        area: AreaSlug | str | None = None,
        postcode: str | None = None,
        store_id: str | None = None,
        require_exact: bool | None = None,
        max_observation_age_days: int | None = None,
        max_cache_age_seconds: int | None = None,
    ) -> ProductResponse:
        trimmed_store = store.strip().lower()
        trimmed_id = product_id.strip()
        if not trimmed_store:
            raise AzLabsValidationError('Parameter "store" is required.', code="invalid_store")
        if not trimmed_id:
            raise AzLabsValidationError(
                'Parameter "product_id" is required.', code="missing_parameter"
            )
        data, rate_limit = self._request(
            "GET",
            "/products",
            params={
                **_price_filters(max_observation_age_days, max_cache_age_seconds, require_exact),
                "store": trimmed_store, "id": trimmed_id, "include": include,
                "area": area, "postcode": postcode, "store_id": store_id,
            },
        )
        return ProductResponse.from_dict(data, rate_limit)

    def lookup_barcode(
        self,
        ean: str,
        *,
        store: str | None = None,
        area: AreaSlug | str | None = None,
        max_observation_age_days: int | None = None,
        max_cache_age_seconds: int | None = None,
    ) -> BarcodeResponse:
        trimmed = ean.strip()
        if not trimmed:
            raise AzLabsValidationError(
                'Parameter "ean" must be a non-empty barcode string.',
                code="invalid_barcode",
            )
        data, rate_limit = self._request(
            "GET",
            f"/barcode/{quote(trimmed, safe='')}",
            params={"area": area, "store": store, **_price_filters(max_observation_age_days, max_cache_age_seconds)},
        )
        return BarcodeResponse.from_dict(data, rate_limit)

    def list_stores(self, *, country: CountryCode | str | None = None) -> StoresResponse:
        data, rate_limit = self._request(
            "GET",
            "/stores",
            params={"country": _normalize_country_param(country)},
        )
        return StoresResponse.from_dict(data, rate_limit)

    def optimize_basket(
        self,
        items: Sequence[str | BasketItemInput | BasketItemDict | Mapping[str, Any]],
        *,
        country: CountryCode | str | None = None,
        area: AreaSlug | str | None = None,
        include: IncludeOption | str | None = None,
        include_delivery_fees: bool = False,
        postcode: str | None = None,
        store_id: str | None = None,
        require_exact: bool | None = None,
        max_observation_age_days: int | None = None,
        max_cache_age_seconds: int | None = None,
        by_store_by_item: Mapping[str, Mapping[str, Sequence[Mapping[str, Any]]]] | None = None,
    ) -> OptimizeBasketResponse:
        body: dict[str, Any] = {
            "items": _serialize_basket_items(items),
            **_price_filters(max_observation_age_days, max_cache_age_seconds, require_exact),
            "includeDeliveryFees": bool(include_delivery_fees),
        }
        normalized_country = _normalize_country_param(country)
        if normalized_country is not None:
            body["country"] = normalized_country
        if area is not None:
            body["area"] = area
        if include is not None:
            body["include"] = include
        if postcode is not None:
            body["postcode"] = postcode
        if store_id is not None:
            body["store_id"] = store_id
        if by_store_by_item is not None:
            body["byStoreByItem"] = by_store_by_item
        data, rate_limit = self._request("POST", "/optimize-basket", json_body=body)
        return OptimizeBasketResponse.from_dict(data, rate_limit)

    def compare_payload(
        self,
        by_store: Mapping[str, Sequence[Mapping[str, Any]]],
        *,
        query: str | None = None,
        area: AreaSlug | str | None = None,
        include: IncludeOption | str | None = None,
    ) -> CompareResponse:
        if not by_store:
            raise AzLabsValidationError(
                'Parameter "by_store" must contain at least one store product list.',
                code="missing_by_store",
            )
        body: dict[str, Any] = {"byStore": by_store}
        if query is not None:
            body["query"] = query
        if area is not None:
            body["area"] = area
        if include is not None:
            body["include"] = include
        data, rate_limit = self._request("POST", "/compare-payload", json_body=body)
        return CompareResponse.from_dict(data, rate_limit)


class AsyncGroceryClient(_BaseGroceryClient):
    """Asynchronous client for the AZ Labs Grocery Data API (330 stores across 32 countries)."""

    def __init__(
        self,
        api_key: str,
        *,
        base_url: str = DEFAULT_BASE_URL,
        timeout: float = DEFAULT_TIMEOUT_SECONDS,
        max_retries: int | None = None,
        retry_delay: float = DEFAULT_RETRY_DELAY_SECONDS,
        transport: httpx.AsyncBaseTransport | None = None,
        http_client: httpx.AsyncClient | None = None,
    ) -> None:
        super().__init__(
            api_key,
            base_url=base_url,
            timeout=timeout,
            max_retries=max_retries,
            retry_delay=retry_delay,
        )
        self._owns_client = http_client is None
        self._client = http_client or httpx.AsyncClient(
            base_url=self._base_url,
            timeout=self._timeout,
            headers=self._headers(),
            transport=transport,
        )

    async def __aenter__(self) -> AsyncGroceryClient:
        return self

    async def __aexit__(self, *args: object) -> None:
        await self.aclose()

    async def aclose(self) -> None:
        if self._owns_client:
            await self._client.aclose()

    async def _request(
        self,
        method: str,
        path: str,
        *,
        params: Mapping[str, Any] | None = None,
        json_body: Mapping[str, Any] | None = None,
    ) -> tuple[dict[str, Any], RateLimitInfo]:
        cleaned_params = _clean_params(params or {})
        last_error: Exception | None = None

        # A write may have committed even when its response is lost.
        retries = 0 if path == "/watchlists" and method != "GET" else self._max_retries
        may_replay_charge = self._may_replay_charge(path)
        for attempt in range(retries + 1):
            try:
                response = await self._client.request(
                    method,
                    path,
                    params=cleaned_params or None,
                    json=json_body,
                    headers=self._headers(),
                )
            except httpx.HTTPError as exc:
                last_error = AzLabsError(
                    f"Network error calling AZ Labs Grocery API: {exc}",
                    status=0,
                    code="timeout" if isinstance(exc, httpx.TimeoutException) else "network_error",
                )
                if attempt < retries and (may_replay_charge or isinstance(exc, _UNSENT_ERRORS)):
                    delay = _compute_backoff(self._retry_delay, attempt)
                    if delay > 0:
                        await asyncio.sleep(delay)
                    continue
                raise last_error from exc

            rate_limit = parse_rate_limit_headers(response.headers)
            self.last_rate_limit = rate_limit
            payload = _parse_json_body(response)

            if response.is_success:
                return payload, rate_limit

            err = _build_http_error(response, payload, rate_limit)
            # A missing or non-zero charge header (gateway timeout, pending refund) is not proof of no charge.
            if (response.status_code >= 500 and attempt < retries
                    and (may_replay_charge or rate_limit.credits_charged == 0)):
                last_error = err
                delay = _compute_backoff(self._retry_delay, attempt)
                if delay > 0:
                    await asyncio.sleep(delay)
                continue
            raise err

        raise last_error or AzLabsError("Request failed after retries.")

    async def get_price_history(
        self, *, q: str | None = None, product_id: str | None = None,
        country: CountryCode | str | None = None, store: str | None = None,
        area: AreaSlug | str | None = None, size: str | None = None,
        price_location: str | None = None, from_date: str | None = None,
        to_date: str | None = None, limit: int | None = None,
    ) -> PriceHistoryResponse:
        """Read stored prices using either a name fragment or an exact product ID."""
        params = history_params(q, product_id, country, store, area, size, price_location, from_date, to_date, limit)
        data, rate_limit = await self._request("GET", "/price-history", params=params)
        return PriceHistoryResponse.from_dict(data, rate_limit)

    async def list_watchlists(self) -> WatchlistsResponse:
        data, rate_limit = await self._request("GET", "/watchlists")
        return WatchlistsResponse.from_dict(data, rate_limit)

    async def create_watchlist(
        self, name: str, *,
        items: Sequence[WatchSelection] | None = None, enabled: bool | None = None,
        interval_hours: Literal[6, 12, 24] | None = None, price_drop: bool | None = None,
        drop_percent: int | None = None, promotion: bool | None = None, restock: bool | None = None,
        webhook_enabled: bool | None = None, webhook_revision: str | None = None,
    ) -> WatchlistResponse:
        """New lists are paused unless explicitly enabled."""
        body = watchlist_payload(
            name=name, items=items, enabled=enabled, interval_hours=interval_hours,
            price_drop=price_drop, drop_percent=drop_percent, promotion=promotion, restock=restock,
            webhook_enabled=webhook_enabled, webhook_revision=webhook_revision,
        )
        data, rate_limit = await self._request("POST", "/watchlists", json_body=body)
        return WatchlistResponse(GroceryWatchlist.from_dict(data["watchlist"]), rate_limit)

    async def update_watchlist(
        self, watchlist_id: str, *, name: str | None = None, expected_updated_at: str | None = None,
        items: Sequence[WatchSelection] | None = None, enabled: bool | None = None,
        interval_hours: Literal[6, 12, 24] | None = None, price_drop: bool | None = None,
        drop_percent: int | None = None, promotion: bool | None = None, restock: bool | None = None,
        webhook_enabled: bool | None = None, webhook_revision: str | None = None,
    ) -> WatchlistResponse:
        """Omit items to preserve products. Sending items replaces all products."""
        body = watchlist_payload(
            watchlist_id=watchlist_id, expected_updated_at=expected_updated_at,
            name=name, items=items, enabled=enabled, interval_hours=interval_hours,
            price_drop=price_drop, drop_percent=drop_percent, promotion=promotion, restock=restock,
            webhook_enabled=webhook_enabled, webhook_revision=webhook_revision,
        )
        data, rate_limit = await self._request("PATCH", "/watchlists", json_body=body)
        return WatchlistResponse(GroceryWatchlist.from_dict(data["watchlist"]), rate_limit)

    async def delete_watchlist(
        self, watchlist_id: str, *, expected_updated_at: str | None = None,
    ) -> DeleteWatchlistResponse:
        """Delete the selected list, its products and associated alerts."""
        body = watchlist_payload(watchlist_id=watchlist_id, expected_updated_at=expected_updated_at)
        data, rate_limit = await self._request("DELETE", "/watchlists", json_body=body)
        return DeleteWatchlistResponse(data["deleted"], rate_limit)

    async def compare(
        self,
        query: str,
        *,
        recovery: bool | None = None,
        country: CountryCode | str | None = None,
        store: str | None = None,
        area: AreaSlug | str | None = None,
        limit: int | None = None,
        include: IncludeOption | str | None = None,
        postcode: str | None = None,
        store_id: str | None = None,
        require_exact: bool | None = None,
        max_observation_age_days: int | None = None,
        max_cache_age_seconds: int | None = None,
    ) -> CompareResponse:
        trimmed = query.strip()
        if not trimmed:
            raise AzLabsValidationError('Parameter "query" must be non-empty.', code="missing_query")
        data, rate_limit = await self._request(
            "GET",
            "/compare",
            params={
                **_price_filters(max_observation_age_days, max_cache_age_seconds, require_exact),
                "q": trimmed,
                "country": _target_country(country, store),
                "store": store,
                "area": area,
                "limit": _bounded("limit", limit, 1, 10),
                "recovery": recovery,
                "include": include,
                "postcode": postcode,
                "store_id": store_id,
            },
        )
        return CompareResponse.from_dict(data, rate_limit)

    async def search(
        self,
        query: str,
        *,
        recovery: bool | None = None,
        store: SearchStoreFilter | str | None = None,
        country: CountryCode | str | None = None,
        area: AreaSlug | str | None = None,
        limit: int | None = None,
        include: IncludeOption | str | None = None,
        postcode: str | None = None,
        store_id: str | None = None,
        require_exact: bool | None = None,
        max_observation_age_days: int | None = None,
        max_cache_age_seconds: int | None = None,
    ) -> SearchResponse:
        trimmed = query.strip()
        if not trimmed:
            raise AzLabsValidationError('Parameter "query" must be non-empty.', code="missing_query")
        data, rate_limit = await self._request(
            "GET",
            "/search",
            params={
                **_price_filters(max_observation_age_days, max_cache_age_seconds, require_exact),
                "q": trimmed,
                "store": store,
                "country": _target_country(country, store),
                "area": area,
                "limit": _bounded("limit", limit, 1, 20),
                "recovery": recovery,
                "include": include,
                "postcode": postcode,
                "store_id": store_id,
            },
        )
        return SearchResponse.from_dict(data, rate_limit)

    async def get_product(
        self,
        store: StoreSlug | str,
        product_id: str,
        *,
        include: IncludeOption | str | None = None,
        area: AreaSlug | str | None = None,
        postcode: str | None = None,
        store_id: str | None = None,
        require_exact: bool | None = None,
        max_observation_age_days: int | None = None,
        max_cache_age_seconds: int | None = None,
    ) -> ProductResponse:
        trimmed_store = store.strip().lower()
        trimmed_id = product_id.strip()
        if not trimmed_store:
            raise AzLabsValidationError('Parameter "store" is required.', code="invalid_store")
        if not trimmed_id:
            raise AzLabsValidationError(
                'Parameter "product_id" is required.', code="missing_parameter"
            )
        data, rate_limit = await self._request(
            "GET",
            "/products",
            params={
                **_price_filters(max_observation_age_days, max_cache_age_seconds, require_exact),
                "store": trimmed_store, "id": trimmed_id, "include": include,
                "area": area, "postcode": postcode, "store_id": store_id,
            },
        )
        return ProductResponse.from_dict(data, rate_limit)

    async def lookup_barcode(
        self,
        ean: str,
        *,
        store: str | None = None,
        area: AreaSlug | str | None = None,
        max_observation_age_days: int | None = None,
        max_cache_age_seconds: int | None = None,
    ) -> BarcodeResponse:
        trimmed = ean.strip()
        if not trimmed:
            raise AzLabsValidationError(
                'Parameter "ean" must be a non-empty barcode string.',
                code="invalid_barcode",
            )
        data, rate_limit = await self._request(
            "GET",
            f"/barcode/{quote(trimmed, safe='')}",
            params={"area": area, "store": store, **_price_filters(max_observation_age_days, max_cache_age_seconds)},
        )
        return BarcodeResponse.from_dict(data, rate_limit)

    async def list_stores(self, *, country: CountryCode | str | None = None) -> StoresResponse:
        data, rate_limit = await self._request(
            "GET",
            "/stores",
            params={"country": _normalize_country_param(country)},
        )
        return StoresResponse.from_dict(data, rate_limit)

    async def optimize_basket(
        self,
        items: Sequence[str | BasketItemInput | BasketItemDict | Mapping[str, Any]],
        *,
        country: CountryCode | str | None = None,
        area: AreaSlug | str | None = None,
        include: IncludeOption | str | None = None,
        include_delivery_fees: bool = False,
        postcode: str | None = None,
        store_id: str | None = None,
        require_exact: bool | None = None,
        max_observation_age_days: int | None = None,
        max_cache_age_seconds: int | None = None,
        by_store_by_item: Mapping[str, Mapping[str, Sequence[Mapping[str, Any]]]] | None = None,
    ) -> OptimizeBasketResponse:
        body: dict[str, Any] = {
            "items": _serialize_basket_items(items),
            **_price_filters(max_observation_age_days, max_cache_age_seconds, require_exact),
            "includeDeliveryFees": bool(include_delivery_fees),
        }
        normalized_country = _normalize_country_param(country)
        if normalized_country is not None:
            body["country"] = normalized_country
        if area is not None:
            body["area"] = area
        if include is not None:
            body["include"] = include
        if postcode is not None:
            body["postcode"] = postcode
        if store_id is not None:
            body["store_id"] = store_id
        if by_store_by_item is not None:
            body["byStoreByItem"] = by_store_by_item
        data, rate_limit = await self._request("POST", "/optimize-basket", json_body=body)
        return OptimizeBasketResponse.from_dict(data, rate_limit)

    async def compare_payload(
        self,
        by_store: Mapping[str, Sequence[Mapping[str, Any]]],
        *,
        query: str | None = None,
        area: AreaSlug | str | None = None,
        include: IncludeOption | str | None = None,
    ) -> CompareResponse:
        if not by_store:
            raise AzLabsValidationError(
                'Parameter "by_store" must contain at least one store product list.',
                code="missing_by_store",
            )
        body: dict[str, Any] = {"byStore": by_store}
        if query is not None:
            body["query"] = query
        if area is not None:
            body["area"] = area
        if include is not None:
            body["include"] = include
        data, rate_limit = await self._request("POST", "/compare-payload", json_body=body)
        return CompareResponse.from_dict(data, rate_limit)
