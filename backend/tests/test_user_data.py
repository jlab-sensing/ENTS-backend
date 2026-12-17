import pytest

from api.models.user import User
from .test_apikey_auth import make_jwt_header


@pytest.fixture(scope="module")
def user(init_database):
    """A user with a known API key, created once for this module."""
    user = User(
        first_name="Ada", last_name="Lovelace", email="user-data@x.com", password="pw"
    )
    user.api_key = "user-data-key"
    user.save()
    return user


def test_get_user_requires_credentials(init_database):
    """
    GIVEN no credentials
    WHEN the user endpoint is requested
    THEN check a 401 is returned
    """
    assert init_database.get("/api/user").status_code == 401


def test_get_user_rejects_unknown_api_key(init_database):
    """
    GIVEN an API key that belongs to nobody
    WHEN the user endpoint is requested
    THEN check a 401 is returned
    """
    resp = init_database.get("/api/user", headers={"X-API-Key": "no-such-key"})

    assert resp.status_code == 401


def test_get_user_rejects_invalid_token(init_database):
    """
    GIVEN a bearer token that is not a valid JWT
    WHEN the user endpoint is requested
    THEN check a 403 is returned
    """
    resp = init_database.get("/api/user", headers={"Authorization": "Bearer nonsense"})

    assert resp.status_code == 403


def test_get_user_returns_only_public_fields(init_database, user):
    """
    GIVEN a user with an API key
    WHEN they request their own data
    THEN check only the email and names are returned
    """
    resp = init_database.get("/api/user", headers={"X-API-Key": "user-data-key"})

    assert resp.status_code == 200
    assert resp.get_json() == {
        "email": "user-data@x.com",
        "first_name": "Ada",
        "last_name": "Lovelace",
    }


def test_get_user_works_with_jwt(init_database, user):
    """
    GIVEN a user and a valid JWT
    WHEN they request their own data
    THEN check the same data is returned
    """
    saved = User.query.filter_by(api_key="user-data-key").one()

    resp = init_database.get("/api/user", headers=make_jwt_header(saved))

    assert resp.status_code == 200
    assert resp.get_json()["email"] == "user-data@x.com"


def test_put_user_updates_names_only(init_database, user):
    """
    GIVEN a user
    WHEN they send new names and a different email
    THEN check the names change and the email does not
    """
    resp = init_database.put(
        "/api/user",
        json={"first_name": "Grace", "last_name": "Hopper", "email": "evil@x.com"},
        headers={"X-API-Key": "user-data-key"},
    )

    assert resp.status_code == 200
    assert resp.get_json()["first_name"] == "Grace"
    saved = User.query.filter_by(api_key="user-data-key").one()
    assert (saved.first_name, saved.last_name) == ("Grace", "Hopper")
    assert saved.email == "user-data@x.com"


def test_put_user_without_body_returns_400(init_database, user):
    """
    GIVEN a user
    WHEN they send an empty JSON body
    THEN check a 400 is returned
    """
    resp = init_database.put(
        "/api/user", json={}, headers={"X-API-Key": "user-data-key"}
    )

    assert resp.status_code == 400
