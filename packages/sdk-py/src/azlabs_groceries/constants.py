from __future__ import annotations

from typing import Literal

DEFAULT_BASE_URL = "https://azlabs.ai/api/v1/grocery"
DEFAULT_TIMEOUT_SECONDS = 15.0
DEFAULT_MAX_RETRIES = 2
DEFAULT_RETRY_DELAY_SECONDS = 0.3
MAX_RETRY_DELAY_SECONDS = 8.0
MAX_BASKET_ITEMS = 15

StoreSlug = Literal["pnp", "checkers", "shoprite", "woolworths", "makro"]
SearchStoreFilter = Literal["pnp", "checkers", "shoprite", "woolworths", "makro", "all"]
IncludeOption = Literal["barcodes"]
StockState = Literal["in_stock", "out_of_stock", "unknown"]
BarcodeFormat = Literal["EAN-8", "EAN-13", "GTIN-14"]

AreaSlug = Literal[
    "western-cape",
    "gauteng",
    "kwazulu-natal",
    "eastern-cape",
    "free-state",
    "limpopo",
    "mpumalanga",
    "north-west",
    "northern-cape",
]

RetailerBarcodeStatus = Literal[
    "matched_by_barcode_search",
    "matched_by_name_verified",
    "not_found",
    "unverifiable",
    "not_in_plan",
    "not_searched",
    "error",
]

ALL_STORES: tuple[StoreSlug, ...] = ("pnp", "checkers", "shoprite", "woolworths", "makro")

AREA_SLUGS: tuple[AreaSlug, ...] = (
    "western-cape",
    "gauteng",
    "kwazulu-natal",
    "eastern-cape",
    "free-state",
    "limpopo",
    "mpumalanga",
    "north-west",
    "northern-cape",
)

DEFAULT_AREA: AreaSlug = "western-cape"

DELIVERY_FEES_ZAR: dict[str, float] = {
    "checkers": 35.0,
    "pnp": 35.0,
    "woolworths": 50.0,
    "makro": 90.0,
    "shoprite": 0.0,
}
