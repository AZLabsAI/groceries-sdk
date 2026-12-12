from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Mapping, TypedDict


class BasketItemDict(TypedDict, total=False):
    query: str
    quantity: int


@dataclass(frozen=True)
class RateLimitInfo:
    limit: int | None = None
    remaining: int | None = None
    monthly_remaining: int | None = None
    monthly_limit: int | None = None
    monthly_reset: str | None = None
    credits_refunded: bool = False
    credits_charged: int | None = None
    credit_status: str | None = None
    refund_pending: bool = False
    credits_returned: int | None = None
    retry_after_seconds: int | None = None


@dataclass(frozen=True)
class Notice:
    code: str
    message: str
    required_plan: str | None = None

    @classmethod
    def from_dict(cls, data: Mapping[str, Any]) -> Notice:
        return cls(
            code=str(data.get("code", "")),
            message=str(data.get("message", "")),
            required_plan=data.get("requiredPlan"),
        )


@dataclass(frozen=True)
class StoreSelection:
    postcode: str | None
    applied: dict[str, str]
    defaults_used: dict[str, str]

    @classmethod
    def from_dict(cls, data: Mapping[str, Any]) -> StoreSelection:
        return cls(
            postcode=data.get("postcode"),
            applied=dict(data.get("applied") or {}),
            defaults_used=dict(data.get("defaultsUsed") or {}),
        )


def _selection(data: Mapping[str, Any]) -> StoreSelection | None:
    raw = data.get("storeSelection")
    return StoreSelection.from_dict(raw) if isinstance(raw, Mapping) else None


@dataclass(frozen=True)
class RetailerLocation:
    label: str
    exact: bool | None = None
    pricing: str | None = None
    stock: str | None = None

    @classmethod
    def from_dict(cls, data: Mapping[str, Any]) -> RetailerLocation:
        return cls(
            label=str(data.get("label", "")),
            exact=data.get("exact"),
            pricing=data.get("pricing"),
            stock=data.get("stock"),
        )


@dataclass(frozen=True)
class UnitPrice:
    value: float
    per: str
    label: str

    @classmethod
    def from_dict(cls, data: Mapping[str, Any]) -> UnitPrice:
        return cls(
            value=float(data.get("value", 0.0)),
            per=str(data.get("per", "")),
            label=str(data.get("label", "")),
        )


@dataclass(frozen=True)
class Product:
    store: str
    store_name: str
    product_id: str
    name: str
    price: float | None
    in_stock: bool
    promotions: tuple[str, ...] = ()
    price_formatted: str | None = None
    member_price: float | None = None
    old_price: float | None = None
    old_price_formatted: str | None = None
    stock_state: str | None = None
    availability_note: str | None = None
    image_url: str | None = None
    url: str | None = None
    retailer_url: str | None = None
    fetched_at: str | None = None
    barcodes: tuple[str, ...] | None = None
    size: str | None = None
    unit_price: UnitPrice | None = None
    source_kind: str | None = None
    observed_at: str | None = None
    cache_status: str | None = None
    cache_age_seconds: int | None = None
    price_location: str | None = None
    location_status: str | None = None
    offer_terms: dict[str, Any] | None = None
    source_attribution: str | None = None

    @classmethod
    def from_dict(cls, data: Mapping[str, Any]) -> Product:
        raw_unit = data.get("unitPrice")
        raw_barcodes = data.get("barcodes")
        return cls(
            store=str(data.get("store", "")),
            store_name=str(data.get("storeName", "")),
            product_id=str(data.get("productId", "")),
            name=str(data.get("name", "")),
            price=float(data["price"]) if data.get("price") is not None else None,
            in_stock=bool(data.get("inStock", False)),
            promotions=tuple(str(p) for p in (data.get("promotions") or [])),
            price_formatted=data.get("priceFormatted"),
            member_price=(
                float(data["memberPrice"]) if data.get("memberPrice") is not None else None
            ),
            old_price=float(data["oldPrice"]) if data.get("oldPrice") is not None else None,
            old_price_formatted=data.get("oldPriceFormatted"),
            stock_state=data.get("stockState"),
            availability_note=data.get("availabilityNote"),
            image_url=data.get("imageUrl"),
            url=data.get("url"),
            retailer_url=data.get("retailerUrl"),
            fetched_at=data.get("fetchedAt"),
            barcodes=(
                tuple(str(b) for b in raw_barcodes) if isinstance(raw_barcodes, list) else None
            ),
            size=data.get("size"),
            unit_price=UnitPrice.from_dict(raw_unit) if isinstance(raw_unit, Mapping) else None,
            source_kind=data.get("sourceKind"),
            observed_at=data.get("observedAt", data.get("priceObservedAt")),
            cache_status=data.get("cacheStatus"),
            cache_age_seconds=data.get("cacheAgeSeconds"),
            price_location=data.get("priceLocation"),
            location_status=data.get("locationStatus"),
            offer_terms=data.get("offerTerms"),
            source_attribution=data.get("sourceAttribution"),
        )


Offer = Product


@dataclass(frozen=True)
class CompareMatch:
    name: str
    size: str | None
    offers: tuple[Offer, ...]
    cheapest_stores: tuple[str, ...]
    lowest_price_stores: tuple[str, ...]
    saving: float | None = None
    matched_by: str | None = None
    barcodes: tuple[str, ...] | None = None

    @classmethod
    def from_dict(cls, data: Mapping[str, Any]) -> CompareMatch:
        raw_barcodes = data.get("barcodes")
        return cls(
            name=str(data.get("name", "")),
            size=data.get("size"),
            offers=tuple(Product.from_dict(o) for o in (data.get("offers") or [])),
            cheapest_stores=tuple(str(s) for s in (data.get("cheapestStores") or [])),
            lowest_price_stores=tuple(str(s) for s in (data.get("lowestPriceStores") or [])),
            saving=float(data["saving"]) if data.get("saving") is not None else None,
            matched_by=data.get("matchedBy"),
            barcodes=(
                tuple(str(b) for b in raw_barcodes) if isinstance(raw_barcodes, list) else None
            ),
        )


def _parse_locations(raw: Any) -> dict[str, RetailerLocation]:
    if not isinstance(raw, Mapping):
        return {}
    return {
        str(k): RetailerLocation.from_dict(v)
        for k, v in raw.items()
        if isinstance(v, Mapping)
    }


def _parse_unmatched(raw: Any) -> dict[str, tuple[Product, ...]]:
    if not isinstance(raw, Mapping):
        return {}
    return {
        str(store): tuple(Product.from_dict(p) for p in items if isinstance(p, Mapping))
        for store, items in raw.items()
        if isinstance(items, list)
    }


def _parse_notices(raw: Any) -> tuple[Notice, ...]:
    if not isinstance(raw, list):
        return ()
    return tuple(Notice.from_dict(n) for n in raw if isinstance(n, Mapping))


def _products(raw: Any) -> tuple[Product, ...]:
    return tuple(Product.from_dict(item) for item in (raw or []) if isinstance(item, Mapping))


@dataclass(frozen=True)
class RecoveryAlternatives:
    """Independent retailer results, kept separate from requested matches."""

    country: str
    currency: str
    stores: tuple[str, ...]
    products: tuple[Product, ...]
    priced_at: dict[str, str]
    location_status: dict[str, str]
    preview: bool = False

    @classmethod
    def from_dict(cls, data: Mapping[str, Any]) -> RecoveryAlternatives:
        return cls(
            country=str(data.get("country", "")), currency=str(data.get("currency", "")),
            stores=tuple(data.get("stores") or ()), products=_products(data.get("products")),
            priced_at=dict(data.get("pricedAt") or {}), location_status=dict(data.get("locationStatus") or {}),
            preview=data.get("preview") is True,
        )


@dataclass(frozen=True)
class GroceryRecovery:
    reason: str
    message: str
    alternatives: RecoveryAlternatives | None = None

    @classmethod
    def from_dict(cls, data: Any) -> GroceryRecovery | None:
        if not isinstance(data, Mapping):
            return None
        other = data.get("alternatives")
        return cls(
            reason=str(data.get("reason", "")), message=str(data.get("message", "")),
            alternatives=RecoveryAlternatives.from_dict(other) if isinstance(other, Mapping) else None,
        )


@dataclass(frozen=True)
class CompareResponse:
    query: str
    matches: tuple[CompareMatch, ...]
    unmatched: dict[str, tuple[Product, ...]]
    errors: dict[str, str]
    fetched_at: str | None = None
    area: str | None = None
    region: str | None = None
    priced_at: dict[str, str] = field(default_factory=dict)
    locations: dict[str, RetailerLocation] = field(default_factory=dict)
    notices: tuple[Notice, ...] = ()
    mode: str | None = None
    rate_limit: RateLimitInfo = field(default_factory=RateLimitInfo)
    store_selection: StoreSelection | None = None
    country: str | None = None
    currency: str | None = None
    location_status: dict[str, str] = field(default_factory=dict)
    recovery: GroceryRecovery | None = None
    last_known_prices: tuple[Product, ...] = ()
    stores: tuple[str, ...] = ()

    @classmethod
    def from_dict(cls, data: Mapping[str, Any], rate_limit: RateLimitInfo) -> CompareResponse:
        return cls(
            store_selection=_selection(data),
            country=data.get("country"),
            currency=data.get("currency"),
            location_status=dict(data.get("locationStatus") or {}),
            recovery=GroceryRecovery.from_dict(data.get("recovery")),
            last_known_prices=_products(data.get("lastKnownPrices")),
            stores=tuple(data.get("stores") or ()),
            query=str(data.get("query", "")),
            matches=tuple(CompareMatch.from_dict(m) for m in (data.get("matches") or [])),
            unmatched=_parse_unmatched(data.get("unmatched")),
            errors={str(k): str(v) for k, v in (data.get("errors") or {}).items()},
            fetched_at=data.get("fetchedAt"),
            area=data.get("area"),
            region=data.get("region"),
            priced_at={str(k): str(v) for k, v in (data.get("pricedAt") or {}).items()},
            locations=_parse_locations(data.get("locations")),
            notices=_parse_notices(data.get("notices")),
            mode=data.get("mode"),
            rate_limit=rate_limit,
        )


@dataclass(frozen=True)
class SearchResponse:
    query: str
    stores: tuple[str, ...]
    products: tuple[Product, ...]
    errors: dict[str, str]
    fetched_at: str | None = None
    area: str | None = None
    region: str | None = None
    priced_at: dict[str, str] = field(default_factory=dict)
    locations: dict[str, RetailerLocation] = field(default_factory=dict)
    notices: tuple[Notice, ...] = ()
    rate_limit: RateLimitInfo = field(default_factory=RateLimitInfo)
    store_selection: StoreSelection | None = None
    country: str | None = None
    currency: str | None = None
    location_status: dict[str, str] = field(default_factory=dict)
    recovery: GroceryRecovery | None = None
    last_known_prices: tuple[Product, ...] = ()

    @classmethod
    def from_dict(cls, data: Mapping[str, Any], rate_limit: RateLimitInfo) -> SearchResponse:
        return cls(
            store_selection=_selection(data),
            country=data.get("country"),
            currency=data.get("currency"),
            location_status=dict(data.get("locationStatus") or {}),
            recovery=GroceryRecovery.from_dict(data.get("recovery")),
            last_known_prices=_products(data.get("lastKnownPrices")),
            query=str(data.get("query", "")),
            stores=tuple(str(s) for s in (data.get("stores") or [])),
            products=tuple(Product.from_dict(p) for p in (data.get("products") or [])),
            errors={str(k): str(v) for k, v in (data.get("errors") or {}).items()},
            fetched_at=data.get("fetchedAt"),
            area=data.get("area"),
            region=data.get("region"),
            priced_at={str(k): str(v) for k, v in (data.get("pricedAt") or {}).items()},
            locations=_parse_locations(data.get("locations")),
            notices=_parse_notices(data.get("notices")),
            rate_limit=rate_limit,
        )


@dataclass(frozen=True)
class ProductResponse:
    store: str
    product: Product
    notices: tuple[Notice, ...] = ()
    rate_limit: RateLimitInfo = field(default_factory=RateLimitInfo)
    recovery: GroceryRecovery | None = None

    @classmethod
    def from_dict(cls, data: Mapping[str, Any], rate_limit: RateLimitInfo) -> ProductResponse:
        raw_product = data.get("product")
        if not isinstance(raw_product, Mapping):
            raw_product = {}
        return cls(
            store=str(data.get("store", "")),
            product=Product.from_dict(raw_product),
            recovery=GroceryRecovery.from_dict(data.get("recovery")),
            notices=_parse_notices(data.get("notices")),
            rate_limit=rate_limit,
        )


@dataclass(frozen=True)
class BarcodeSeed:
    source: str
    name: str
    store: str | None = None

    @classmethod
    def from_dict(cls, data: Mapping[str, Any]) -> BarcodeSeed:
        return cls(
            source=str(data.get("source", "")),
            name=str(data.get("name", "")),
            store=data.get("store"),
        )


@dataclass(frozen=True)
class RetailerBarcodeResult:
    status: str
    product_id: str | None = None
    note: str | None = None

    @classmethod
    def from_dict(cls, data: Mapping[str, Any]) -> RetailerBarcodeResult:
        return cls(
            status=str(data.get("status", "")),
            product_id=data.get("productId"),
            note=data.get("note"),
        )


@dataclass(frozen=True)
class BarcodeLookup:
    seed: BarcodeSeed | None
    retailers: dict[str, RetailerBarcodeResult]

    @classmethod
    def from_dict(cls, data: Mapping[str, Any]) -> BarcodeLookup:
        raw_seed = data.get("seed")
        raw_retailers = data.get("retailers")
        return cls(
            seed=BarcodeSeed.from_dict(raw_seed) if isinstance(raw_seed, Mapping) else None,
            retailers={
                str(store): RetailerBarcodeResult.from_dict(info)
                for store, info in (raw_retailers.items() if isinstance(raw_retailers, Mapping) else [])
                if isinstance(info, Mapping)
            },
        )


@dataclass(frozen=True)
class BarcodeResponse:
    query: str
    barcode: str
    format: str
    found: bool
    matches: tuple[CompareMatch, ...]
    unmatched: dict[str, tuple[Product, ...]]
    errors: dict[str, str]
    lookup: BarcodeLookup
    fetched_at: str | None = None
    area: str | None = None
    region: str | None = None
    priced_at: dict[str, str] = field(default_factory=dict)
    locations: dict[str, RetailerLocation] = field(default_factory=dict)
    notices: tuple[Notice, ...] = ()
    rate_limit: RateLimitInfo = field(default_factory=RateLimitInfo)
    recovery: GroceryRecovery | None = None

    @classmethod
    def from_dict(cls, data: Mapping[str, Any], rate_limit: RateLimitInfo) -> BarcodeResponse:
        raw_lookup = data.get("lookup")
        return cls(
            query=str(data.get("query", "")),
            barcode=str(data.get("barcode", "")),
            recovery=GroceryRecovery.from_dict(data.get("recovery")),
            format=str(data.get("format", "")),
            found=bool(data.get("found", False)),
            matches=tuple(CompareMatch.from_dict(m) for m in (data.get("matches") or [])),
            unmatched=_parse_unmatched(data.get("unmatched")),
            errors={str(k): str(v) for k, v in (data.get("errors") or {}).items()},
            lookup=BarcodeLookup.from_dict(raw_lookup)
            if isinstance(raw_lookup, Mapping)
            else BarcodeLookup(seed=None, retailers={}),
            fetched_at=data.get("fetchedAt"),
            area=data.get("area"),
            region=data.get("region"),
            priced_at={str(k): str(v) for k, v in (data.get("pricedAt") or {}).items()},
            locations=_parse_locations(data.get("locations")),
            notices=_parse_notices(data.get("notices")),
            rate_limit=rate_limit,
        )


@dataclass(frozen=True)
class RetailerStore:
    code: str
    name: str
    region: str
    is_default: bool = False

    @classmethod
    def from_dict(cls, data: Mapping[str, Any]) -> RetailerStore:
        return cls(
            code=str(data.get("code", "")),
            name=str(data.get("name", "")),
            region=str(data.get("region", "")),
            is_default=bool(data.get("isDefault", False)),
        )


@dataclass(frozen=True)
class RetailerFeatures:
    live_stock: bool
    promotions: bool
    product_images: bool
    aisle_info: bool
    barcodes: str

    @classmethod
    def from_dict(cls, data: Mapping[str, Any]) -> RetailerFeatures:
        return cls(
            live_stock=bool(data.get("liveStock", False)),
            promotions=bool(data.get("promotions", False)),
            product_images=bool(data.get("productImages", False)),
            aisle_info=bool(data.get("aisleInfo", False)),
            barcodes=str(data.get("barcodes", "no")),
        )


@dataclass(frozen=True)
class CoverageSample:
    distinct_products: int
    oldest_observed_at: str | None
    newest_observed_at: str | None
    newest_observation_age_days: int | None

    @classmethod
    def from_dict(cls, data: Mapping[str, Any]) -> CoverageSample:
        return cls(
            distinct_products=int(data.get("distinctProducts", 0)),
            oldest_observed_at=data.get("oldestObservedAt"),
            newest_observed_at=data.get("newestObservedAt"),
            newest_observation_age_days=data.get("newestObservationAgeDays"),
        )


@dataclass(frozen=True)
class FeedSample(CoverageSample):
    provider: str
    fetched_at: str
    observation_window_days: int

    @classmethod
    def from_dict(cls, data: Mapping[str, Any]) -> FeedSample:
        return cls(
            **vars(CoverageSample.from_dict(data)), provider=str(data.get("provider", "")),
            fetched_at=str(data.get("fetchedAt", "")),
            observation_window_days=int(data.get("observationWindowDays", 0)),
        )


@dataclass(frozen=True)
class RetailerCoverage:
    readiness: str
    checked_at: str | None
    probe: str | None
    passed_probes: tuple[str, ...]
    complete_catalogue: bool
    search_sample: CoverageSample | None
    feed_samples: tuple[FeedSample, ...]

    @classmethod
    def from_dict(cls, data: Any) -> RetailerCoverage | None:
        if not isinstance(data, Mapping):
            return None
        sample = data.get("searchSample")
        return cls(
            readiness=str(data.get("readiness", "unchecked")), checked_at=data.get("checkedAt"),
            probe=data.get("probe"), passed_probes=tuple(data.get("passedProbes") or ()),
            complete_catalogue=data.get("completeCatalogue") is True,
            search_sample=CoverageSample.from_dict(sample) if isinstance(sample, Mapping) else None,
            feed_samples=tuple(FeedSample.from_dict(row) for row in (data.get("feedSamples") or ())
                               if isinstance(row, Mapping)),
        )


@dataclass(frozen=True)
class RetailerInfo:
    id: str
    name: str
    display_name: str
    country: str
    currency: str
    pricing: str
    pricing_note: str
    stores: tuple[RetailerStore, ...]
    features: RetailerFeatures
    included_in_plan: bool | None = None
    source_kind: str | None = None
    coverage: RetailerCoverage | None = None

    @classmethod
    def from_dict(cls, data: Mapping[str, Any]) -> RetailerInfo:
        raw_features = data.get("features")
        return cls(
            id=str(data.get("id", "")),
            name=str(data.get("name", "")),
            display_name=str(data.get("displayName", "")),
            country=str(data.get("country", "ZA")),
            currency=str(data.get("currency", "ZAR")),
            pricing=str(data.get("pricing", "")),
            pricing_note=str(data.get("pricingNote", "")),
            stores=tuple(
                RetailerStore.from_dict(s)
                for s in (data.get("stores") or [])
                if isinstance(s, Mapping)
            ),
            features=RetailerFeatures.from_dict(raw_features)
            if isinstance(raw_features, Mapping)
            else RetailerFeatures(False, False, False, False, "no"),
            included_in_plan=data.get("includedInPlan"),
            coverage=RetailerCoverage.from_dict(data.get("coverage")),
            source_kind=data.get("sourceKind"),
        )


@dataclass(frozen=True)
class StoresResponse:
    country: str
    plan: str
    count: int
    retailers: tuple[RetailerInfo, ...]
    rate_limit: RateLimitInfo = field(default_factory=RateLimitInfo)
    currency: str | None = None
    default_location: dict[str, str] | None = None
    sample_queries: tuple[str, ...] = ()

    @classmethod
    def from_dict(cls, data: Mapping[str, Any], rate_limit: RateLimitInfo) -> StoresResponse:
        return cls(
            country=str(data.get("country", "ZA")),
            plan=str(data.get("plan", "")),
            currency=data.get("currency"),
            default_location=data.get("defaultLocation"),
            sample_queries=tuple(data.get("sampleQueries") or []),
            count=int(data.get("count", 0)),
            retailers=tuple(
                RetailerInfo.from_dict(r)
                for r in (data.get("retailers") or [])
                if isinstance(r, Mapping)
            ),
            rate_limit=rate_limit,
        )


@dataclass(frozen=True)
class BasketItemInput:
    query: str
    quantity: int = 1

    def to_payload(self) -> dict[str, Any]:
        return {"query": self.query, "quantity": self.quantity}


@dataclass(frozen=True)
class BasketLineOffer:
    store: str
    store_name: str
    product_id: str
    name: str
    unit_price_zar: float
    line_total_zar: float
    in_stock: bool
    promotions: tuple[str, ...] = ()
    stock_state: str | None = None
    url: str | None = None
    retailer_url: str | None = None
    barcodes: tuple[str, ...] | None = None
    source_kind: str | None = None
    observed_at: str | None = None
    fetched_at: str | None = None
    cache_status: str | None = None
    cache_age_seconds: int | None = None
    price_location: str | None = None
    location_status: str | None = None
    offer_terms: dict[str, Any] | None = None
    price_status: str | None = None
    member_price: float | None = None
    source_attribution: str | None = None

    @classmethod
    def from_dict(cls, data: Mapping[str, Any]) -> BasketLineOffer:
        raw_barcodes = data.get("barcodes")
        return cls(
            store=str(data.get("store", "")),
            store_name=str(data.get("storeName", "")),
            product_id=str(data.get("productId", "")),
            name=str(data.get("name", "")),
            unit_price_zar=float(data.get("unitPriceZar", 0.0)),
            price_status=data.get("priceStatus"),
            member_price=data.get("memberPrice"),
            line_total_zar=float(data.get("lineTotalZar", 0.0)),
            source_kind=data.get("sourceKind"),
            observed_at=data.get("observedAt"),
            fetched_at=data.get("fetchedAt"),
            cache_status=data.get("cacheStatus"),
            cache_age_seconds=data.get("cacheAgeSeconds"),
            price_location=data.get("priceLocation"),
            location_status=data.get("locationStatus"),
            offer_terms=data.get("offerTerms"),
            source_attribution=data.get("sourceAttribution"),
            in_stock=bool(data.get("inStock", False)),
            promotions=tuple(str(p) for p in (data.get("promotions") or [])),
            stock_state=data.get("stockState"),
            url=data.get("url"),
            retailer_url=data.get("retailerUrl"),
            barcodes=(
                tuple(str(b) for b in raw_barcodes) if isinstance(raw_barcodes, list) else None
            ),
        )


@dataclass(frozen=True)
class BasketItemResolution:
    query: str
    quantity: int
    matched_name: str | None
    size: str | None
    best_offer: BasketLineOffer | None
    offers_by_store: dict[str, BasketLineOffer]
    matched_by: str | None = None
    barcodes: tuple[str, ...] | None = None

    @classmethod
    def from_dict(cls, data: Mapping[str, Any]) -> BasketItemResolution:
        raw_best = data.get("bestOffer")
        raw_offers = data.get("offersByStore")
        raw_barcodes = data.get("barcodes")
        return cls(
            query=str(data.get("query", "")),
            quantity=int(data.get("quantity", 1)),
            matched_name=data.get("matchedName"),
            size=data.get("size"),
            best_offer=BasketLineOffer.from_dict(raw_best)
            if isinstance(raw_best, Mapping)
            else None,
            offers_by_store={
                str(store): BasketLineOffer.from_dict(offer)
                for store, offer in (raw_offers.items() if isinstance(raw_offers, Mapping) else [])
                if isinstance(offer, Mapping)
            },
            matched_by=data.get("matchedBy"),
            barcodes=(
                tuple(str(b) for b in raw_barcodes) if isinstance(raw_barcodes, list) else None
            ),
        )


@dataclass(frozen=True)
class SingleStoreBasketSummary:
    store: str
    store_name: str
    items_found: int
    items_requested: int
    missing_items: tuple[str, ...]
    subtotal_zar: float
    delivery_fee_zar: float
    total_zar: float
    price_status: str | None = None

    @classmethod
    def from_dict(cls, data: Mapping[str, Any]) -> SingleStoreBasketSummary:
        return cls(
            store=str(data.get("store", "")),
            store_name=str(data.get("storeName", "")),
            items_found=int(data.get("itemsFound", 0)),
            items_requested=int(data.get("itemsRequested", 0)),
            missing_items=tuple(str(m) for m in (data.get("missingItems") or [])),
            subtotal_zar=float(data.get("subtotalZar", 0.0)),
            delivery_fee_zar=float(data.get("deliveryFeeZar", 0.0)),
            total_zar=float(data.get("totalZar", 0.0)),
            price_status=data.get("priceStatus"),
        )


@dataclass(frozen=True)
class OptimalSplitLineItem:
    query: str
    quantity: int
    chosen_offer: BasketLineOffer | None

    @classmethod
    def from_dict(cls, data: Mapping[str, Any]) -> OptimalSplitLineItem:
        raw_offer = data.get("chosenOffer")
        return cls(
            query=str(data.get("query", "")),
            quantity=int(data.get("quantity", 1)),
            chosen_offer=BasketLineOffer.from_dict(raw_offer)
            if isinstance(raw_offer, Mapping)
            else None,
        )


@dataclass(frozen=True)
class OptimalSplitBasketSummary:
    items_found: int
    items_requested: int
    stores_used: tuple[str, ...]
    subtotal_zar: float
    delivery_fees_zar: float
    total_zar: float
    savings_vs_best_single_store_zar: float
    line_items: tuple[OptimalSplitLineItem, ...]
    price_status: str | None = None
    verified_savings_vs_best_single_store_zar: float | None = None

    @classmethod
    def from_dict(cls, data: Mapping[str, Any]) -> OptimalSplitBasketSummary:
        return cls(
            items_found=int(data.get("itemsFound", 0)),
            items_requested=int(data.get("itemsRequested", 0)),
            stores_used=tuple(str(s) for s in (data.get("storesUsed") or [])),
            subtotal_zar=float(data.get("subtotalZar", 0.0)),
            delivery_fees_zar=float(data.get("deliveryFeesZar", 0.0)),
            total_zar=float(data.get("totalZar", 0.0)),
            price_status=data.get("priceStatus"),
            savings_vs_best_single_store_zar=float(data.get("savingsVsBestSingleStoreZar") or 0.0),
            verified_savings_vs_best_single_store_zar=(
                float(data["verifiedSavingsVsBestSingleStoreZar"])
                if data.get("verifiedSavingsVsBestSingleStoreZar") is not None else None
            ),
            line_items=tuple(
                OptimalSplitLineItem.from_dict(line)
                for line in (data.get("lineItems") or [])
                if isinstance(line, Mapping)
            ),
        )


@dataclass(frozen=True)
class OptimizeBasketResponse:
    mode: str
    items: tuple[BasketItemResolution, ...]
    single_store_options: tuple[SingleStoreBasketSummary, ...]
    optimal_split_basket: OptimalSplitBasketSummary
    errors: dict[str, str]
    area: str | None = None
    region: str | None = None
    priced_at: dict[str, str] = field(default_factory=dict)
    locations: dict[str, RetailerLocation] = field(default_factory=dict)
    fetched_at: str | None = None
    notices: tuple[Notice, ...] = ()
    rate_limit: RateLimitInfo = field(default_factory=RateLimitInfo)
    store_selection: StoreSelection | None = None
    country: str | None = None
    currency: str | None = None
    location_status: dict[str, str] = field(default_factory=dict)
    recovery: GroceryRecovery | None = None

    @classmethod
    def from_dict(
        cls,
        data: Mapping[str, Any],
        rate_limit: RateLimitInfo,
    ) -> OptimizeBasketResponse:
        raw_split = data.get("optimalSplitBasket")
        return cls(
            store_selection=_selection(data),
            country=data.get("country"),
            currency=data.get("currency"),
            location_status=dict(data.get("locationStatus") or {}),
            recovery=GroceryRecovery.from_dict(data.get("recovery")),
            mode=str(data.get("mode", "live-compute")),
            items=tuple(
                BasketItemResolution.from_dict(i)
                for i in (data.get("items") or [])
                if isinstance(i, Mapping)
            ),
            single_store_options=tuple(
                SingleStoreBasketSummary.from_dict(s)
                for s in (data.get("singleStoreOptions") or [])
                if isinstance(s, Mapping)
            ),
            optimal_split_basket=OptimalSplitBasketSummary.from_dict(raw_split)
            if isinstance(raw_split, Mapping)
            else OptimalSplitBasketSummary(0, 0, (), 0.0, 0.0, 0.0, 0.0, ()),
            errors={str(k): str(v) for k, v in (data.get("errors") or {}).items()},
            area=data.get("area"),
            region=data.get("region"),
            priced_at={str(k): str(v) for k, v in (data.get("pricedAt") or {}).items()},
            locations=_parse_locations(data.get("locations")),
            fetched_at=data.get("fetchedAt"),
            notices=_parse_notices(data.get("notices")),
            rate_limit=rate_limit,
        )
