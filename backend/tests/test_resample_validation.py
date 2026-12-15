import pytest


@pytest.mark.parametrize(
    "url",
    [
        "/api/power/1",
        "/api/teros/1",
        "/api/sensor/?cellId=1&name=a&measurement=b",
        "/api/sensor_json/?cellId=1&name=a&measurement=b",
    ],
)
def test_invalid_resample_returns_400(init_database, url):
    """
    GIVEN a data endpoint
    WHEN resample is not a supported value
    THEN check a 400 is returned that names the parameter
    """
    separator = "&" if "?" in url else "?"

    resp = init_database.get(f"{url}{separator}resample=bogus")

    assert resp.status_code == 400
    assert "resample" in resp.get_json()["errors"]
