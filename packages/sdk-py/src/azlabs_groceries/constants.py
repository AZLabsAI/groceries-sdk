from __future__ import annotations

from typing import Literal

DEFAULT_BASE_URL = "https://azlabs.ai/api/v1/grocery"
# The server spends up to 20s on a search or compare. Waiting less abandons requests that are still charged.
DEFAULT_TIMEOUT_SECONDS = 45.0
DEFAULT_MAX_RETRIES = 2
DEFAULT_RETRY_DELAY_SECONDS = 0.3
MAX_RETRY_DELAY_SECONDS = 8.0
MAX_BASKET_ITEMS = 15

StoreSlug = Literal["pnp", "checkers", "shoprite", "woolworths", "makro"]
SearchStoreFilter = Literal["pnp", "checkers", "shoprite", "woolworths", "makro", "all"]
IncludeOption = Literal["barcodes"]
StockState = Literal["in_stock", "out_of_stock", "unknown"]
BarcodeFormat = Literal["EAN-8", "EAN-13", "GTIN-14"]

CountryCode = Literal[
    "ZA",
    "US",
    "GB",
    "CA",
    "AU",
    "FR",
    "DE",
    "NL",
    "ES",
    "IE",
    "NZ",
    "CH",
    "SG",
    "SE",
    "IT",
    "AE",
    "BE",
    "AT",
    "NO",
    "DK",
    "FI",
    "IL",
    "CZ",
    "PL",
    "HU",
    "RU",
    "JP",
    "TW",
    "HK",
    "TH",
    "PH",
    "MX",
]

CountrySlug = Literal[
    "za",
    "us",
    "uk",
    "ca",
    "au",
    "fr",
    "de",
    "nl",
    "es",
    "ie",
    "nz",
    "ch",
    "sg",
    "se",
    "it",
    "ae",
    "be",
    "at",
    "no",
    "dk",
    "fi",
    "il",
    "cz",
    "pl",
    "hu",
    "ru",
    "jp",
    "tw",
    "hk",
    "th",
    "ph",
    "mx",
]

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

ZA_EXTRA_STORES: tuple[str, ...] = ("za_spar", "za_takealot", "za_dischem", "za_clicks")

COUNTRIES: tuple[CountryCode, ...] = (
    "ZA",
    "US",
    "GB",
    "CA",
    "AU",
    "FR",
    "DE",
    "NL",
    "ES",
    "IE",
    "NZ",
    "CH",
    "SG",
    "SE",
    "IT",
    "AE",
    "BE",
    "AT",
    "NO",
    "DK",
    "FI",
    "IL",
    "CZ",
    "PL",
    "HU",
    "RU",
    "JP",
    "TW",
    "HK",
    "TH",
    "PH",
    "MX",
)

COUNTRY_SLUGS: tuple[CountrySlug, ...] = (
    "za",
    "us",
    "uk",
    "ca",
    "au",
    "fr",
    "de",
    "nl",
    "es",
    "ie",
    "nz",
    "ch",
    "sg",
    "se",
    "it",
    "ae",
    "be",
    "at",
    "no",
    "dk",
    "fi",
    "il",
    "cz",
    "pl",
    "hu",
    "ru",
    "jp",
    "tw",
    "hk",
    "th",
    "ph",
    "mx",
)

COUNTRY_STORE_COUNTS: dict[CountryCode, int] = {
    "ZA": 9,
    "US": 39,
    "GB": 8,
    "CA": 33,
    "AU": 10,
    "FR": 10,
    "DE": 9,
    "NL": 8,
    "ES": 8,
    "IE": 9,
    "NZ": 7,
    "CH": 8,
    "SG": 7,
    "SE": 9,
    "IT": 9,
    "AE": 8,
    "BE": 9,
    "AT": 7,
    "NO": 12,
    "DK": 10,
    "FI": 12,
    "IL": 8,
    "CZ": 10,
    "PL": 9,
    "HU": 10,
    "RU": 4,
    "JP": 7,
    "TW": 5,
    "HK": 15,
    "TH": 9,
    "PH": 11,
    "MX": 11,
}

TOTAL_STORE_COUNT = 340
COUNTRY_COUNT = len(COUNTRIES)

COUNTRY_CURRENCIES: dict[CountryCode, str] = {
    "ZA": "ZAR",
    "US": "USD",
    "GB": "GBP",
    "CA": "CAD",
    "AU": "AUD",
    "FR": "EUR",
    "DE": "EUR",
    "NL": "EUR",
    "ES": "EUR",
    "IE": "EUR",
    "NZ": "NZD",
    "CH": "CHF",
    "SG": "SGD",
    "SE": "SEK",
    "IT": "EUR",
    "AE": "AED",
    "BE": "EUR",
    "AT": "EUR",
    "NO": "NOK",
    "DK": "DKK",
    "FI": "EUR",
    "IL": "ILS",
    "CZ": "CZK",
    "PL": "PLN",
    "HU": "HUF",
    "RU": "RUB",
    "JP": "JPY",
    "TW": "TWD",
    "HK": "HKD",
    "TH": "THB",
    "PH": "PHP",
    "MX": "MXN",
}

CURRENCY_SYMBOLS: dict[str, str] = {
    "ZAR": "R",
    "USD": "$",
    "GBP": "£",
    "CAD": "CA$",
    "AUD": "A$",
    "EUR": "€",
    "NZD": "NZ$",
    "CHF": "CHF ",
    "SGD": "S$",
    "SEK": "kr ",
    "AED": "AED ",
    "NOK": "kr ",
    "DKK": "kr ",
    "ILS": "₪",
    "CZK": "Kč ",
    "PLN": "zł ",
    "HUF": "Ft ",
    "RUB": "₽",
    "JPY": "¥",
    "TWD": "NT$",
    "HKD": "HK$",
    "THB": "฿",
    "PHP": "₱",
    "MXN": "MX$",
}


def normalize_country_code(value: str | None) -> CountryCode | None:
    """Normalize a country code or slug (`uk` -> `GB`, case-insensitive). Returns None when unknown."""
    if not isinstance(value, str):
        return None
    upper = value.strip().upper()
    if not upper:
        return None
    if upper == "UK":
        return "GB"
    if upper in COUNTRIES:
        return upper  # type: ignore[return-value]
    return None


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
