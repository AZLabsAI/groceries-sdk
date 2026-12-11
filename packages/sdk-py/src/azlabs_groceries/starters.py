"""Offline sample queries. Examples do not assert availability or prices."""
from __future__ import annotations

import json
from importlib.resources import files
from typing import TypedDict

from .constants import normalize_country_code


class MarketStarters(TypedDict):
    chips: list[str]
    comparisons: list[str]
    basket: list[str]
    currency: str


def get_market_starters(country: str = "ZA") -> MarketStarters:
    """Return fresh sample lists for a country; UK is accepted as GB."""
    code = normalize_country_code(country)
    if code is None:
        raise ValueError(f"Unsupported country: {country}")
    data = json.loads(files("azlabs_groceries").joinpath("starter_data.json").read_text(encoding="utf-8"))
    return data[code]
