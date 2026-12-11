import pytest

from azlabs_groceries import COUNTRIES, COUNTRY_CURRENCIES, get_market_starters


def test_market_starters_cover_countries_and_are_independent():
    for code in COUNTRIES:
        samples = get_market_starters(code)
        assert samples["currency"] == COUNTRY_CURRENCIES[code]
        assert all(samples[key] and all(item.strip() for item in samples[key])
                   for key in ("chips", "comparisons", "basket"))
    assert get_market_starters("UK") == get_market_starters("GB")
    with pytest.raises(ValueError):
        get_market_starters("XX")
    get_market_starters("ZA")["chips"].append("mutation")
    assert "mutation" not in get_market_starters("ZA")["chips"]
