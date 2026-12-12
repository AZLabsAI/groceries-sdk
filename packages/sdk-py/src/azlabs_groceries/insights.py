"""Typed records for price history and account watchlists."""
from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Literal, Mapping, Sequence

from .constants import AreaSlug, CountryCode, StockState, normalize_country_code
from .errors import AzLabsValidationError
from .models import RateLimitInfo


@dataclass(frozen=True)
class PriceHistoryPoint:
    country: CountryCode
    currency: str
    area: str | None
    price_location: str
    store: str
    product_id: str
    name: str
    size: str | None
    price: float
    member_price: float | None
    old_price: float | None
    promotions: tuple[str, ...]
    stock_state: StockState
    source_kind: Literal["catalogue", "promotion", "observation"]
    observed_at: str | None
    fetched_at: str
    date: str
    origin: Literal["adapter", "basket"]
    basket_item_id: str | None

    @classmethod
    def from_dict(cls, data: Mapping[str, Any]) -> PriceHistoryPoint:
        return cls(
            country=data["country"], currency=data["currency"], area=data["area"],
            price_location=data["priceLocation"], store=data["store"], product_id=data["productId"],
            name=data["name"], size=data["size"], price=data["price"],
            member_price=data["memberPrice"], old_price=data["oldPrice"],
            promotions=tuple(data["promotions"]), stock_state=data["stockState"],
            source_kind=data["sourceKind"], observed_at=data["observedAt"],
            fetched_at=data["fetchedAt"], date=data["date"], origin=data["origin"],
            basket_item_id=data["basketItemId"],
        )


@dataclass(frozen=True)
class PriceHistoryResponse:
    country: CountryCode
    currency: str
    stores: tuple[str, ...]
    from_date: str
    to_date: str
    truncated: bool
    points: tuple[PriceHistoryPoint, ...]
    rate_limit: RateLimitInfo

    @classmethod
    def from_dict(cls, data: Mapping[str, Any], rate_limit: RateLimitInfo) -> PriceHistoryResponse:
        return cls(
            country=data["country"], currency=data["currency"], stores=tuple(data["stores"]),
            from_date=data["from"], to_date=data["to"], truncated=data["truncated"],
            points=tuple(PriceHistoryPoint.from_dict(p) for p in data["points"]), rate_limit=rate_limit,
        )


def history_params(
    q: str | None, product_id: str | None, country: str | None, store: str | None,
    area: str | None, size: str | None, price_location: str | None,
    from_date: str | None, to_date: str | None, limit: int | None,
) -> dict[str, Any]:
    query = q.strip() if q is not None else None
    product = product_id.strip() if product_id is not None else None
    if (bool(query) == bool(product) or (query and not 2 <= len(query) <= 100)
            or (product and len(product) > 256)):
        raise AzLabsValidationError(
            "Specify either q (2–100 characters) or an exact product_id (up to 256 characters).",
            code="invalid_history_filter",
        )
    return {
        "q": query, "productId": product, "country": normalize_country_code(country) or country,
        "store": store, "area": area, "size": size, "priceLocation": price_location,
        "from": from_date, "to": to_date, "limit": limit,
    }


@dataclass(frozen=True)
class WatchSelection:
    """A catalogue selection whose eligibility the account API will verify."""

    store: str
    product_id: str
    country: CountryCode | None = None
    area: AreaSlug | None = None
    size: str | None = None
    price_location: str | None = None

    def to_payload(self) -> dict[str, str]:
        fields = {
            "store": self.store, "productId": self.product_id, "country": self.country,
            "area": self.area, "size": self.size, "priceLocation": self.price_location,
        }
        return {key: value for key, value in fields.items() if value is not None}


@dataclass(frozen=True)
class WatchlistItem:
    id: str
    country: CountryCode
    store: str
    product_id: str
    name: str
    area: str
    size: str
    price_location: str
    created_at: str
    next_check_at: str
    last_checked_at: str | None

    @classmethod
    def from_dict(cls, data: Mapping[str, Any]) -> WatchlistItem:
        return cls(
            id=data["id"], country=data["country"], store=data["store"], product_id=data["productId"],
            name=data["name"], area=data["area"], size=data["size"], price_location=data["priceLocation"],
            created_at=data["createdAt"], next_check_at=data["nextCheckAt"], last_checked_at=data["lastCheckedAt"],
        )


@dataclass(frozen=True)
class GroceryWatchlist:
    id: str
    name: str
    enabled: bool
    interval_hours: Literal[6, 12, 24]
    price_drop: bool
    drop_percent: int
    promotion: bool
    restock: bool
    webhook_enabled: bool
    created_at: str
    updated_at: str
    items: tuple[WatchlistItem, ...]

    @classmethod
    def from_dict(cls, data: Mapping[str, Any]) -> GroceryWatchlist:
        return cls(
            id=data["id"], name=data["name"], enabled=data["enabled"], interval_hours=data["intervalHours"],
            price_drop=data["priceDrop"], drop_percent=data["dropPercent"], promotion=data["promotion"],
            restock=data["restock"], webhook_enabled=data["webhookEnabled"], created_at=data["createdAt"],
            updated_at=data["updatedAt"], items=tuple(WatchlistItem.from_dict(item) for item in data["items"]),
        )


@dataclass(frozen=True)
class WatchlistLimits:
    lists: int
    items_per_list: int
    intervals: tuple[int, ...]
    checks_per_day: int


@dataclass(frozen=True)
class WatchlistsResponse:
    watchlists: tuple[GroceryWatchlist, ...]
    monitoring_enabled: bool
    webhook_origin: str | None
    webhook_revision: str | None
    limits: WatchlistLimits
    rate_limit: RateLimitInfo

    @classmethod
    def from_dict(cls, data: Mapping[str, Any], rate_limit: RateLimitInfo) -> WatchlistsResponse:
        limits = data["limits"]
        return cls(
            watchlists=tuple(GroceryWatchlist.from_dict(w) for w in data["watchlists"]),
            monitoring_enabled=data["monitoringEnabled"], webhook_origin=data["webhookOrigin"],
            webhook_revision=data["webhookRevision"], rate_limit=rate_limit,
            limits=WatchlistLimits(
                lists=limits["lists"], items_per_list=limits["itemsPerList"],
                intervals=tuple(limits["intervals"]), checks_per_day=limits["checksPerDay"],
            ),
        )


@dataclass(frozen=True)
class WatchlistResponse:
    watchlist: GroceryWatchlist
    rate_limit: RateLimitInfo


@dataclass(frozen=True)
class DeleteWatchlistResponse:
    deleted: bool
    rate_limit: RateLimitInfo


def watchlist_payload(
    *, watchlist_id: str | None = None, expected_updated_at: str | None = None,
    name: str | None = None, items: Sequence[WatchSelection] | None = None,
    enabled: bool | None = None, interval_hours: int | None = None,
    price_drop: bool | None = None, drop_percent: int | None = None,
    promotion: bool | None = None, restock: bool | None = None,
    webhook_enabled: bool | None = None, webhook_revision: str | None = None,
) -> dict[str, Any]:
    fields = {
        "id": watchlist_id, "expectedUpdatedAt": expected_updated_at,
        "name": name, "items": [item.to_payload() for item in items] if items is not None else None,
        "enabled": enabled, "intervalHours": interval_hours, "priceDrop": price_drop,
        "dropPercent": drop_percent, "promotion": promotion, "restock": restock,
        "webhookEnabled": webhook_enabled, "webhookRevision": webhook_revision,
    }
    # False pauses a list. An empty items array replaces all products. Do not drop either.
    return {key: value for key, value in fields.items() if value is not None}
