import jwt
import pytest
from marshmallow import ValidationError
from api.auth.auth import config
from api.models.cell import Cell
from api.models.user import User
from api.schemas.cell_schema import CellSchema
from api.schemas.add_cell_schema import AddCellSchema


def test_cell_metadata_init():
    """
    GIVEN metadata is provided
    WHEN initializing a Cell instance
    THEN cell_metadata holds the metadata dict
    """
    cell = Cell(name="cell_meta", metadata={"sand": 0.4, "silt": 0.2})
    assert cell.cell_metadata == {"sand": 0.4, "silt": 0.2}

    cell2 = Cell(name="cell_meta2", cell_metadata={"clay": 0.1})
    assert cell2.cell_metadata == {"clay": 0.1}

    cell_default = Cell(name="cell_default")
    assert cell_default.cell_metadata == {}


def test_cell_schema_serializes_metadata():
    """
    GIVEN a Cell instance with metadata
    WHEN dumped via CellSchema
    THEN metadata key contains the dict and cell_metadata is excluded
    """
    cell = Cell(name="cell_meta", metadata={"sand": 0.4, "silt": 0.2})
    schema = CellSchema()
    dumped = schema.dump(cell)
    assert "metadata" in dumped
    assert dumped["metadata"] == {"sand": 0.4, "silt": 0.2}
    assert "cell_metadata" not in dumped


def test_add_cell_schema_loads_metadata():
    """
    GIVEN a payload with arbitrary metadata
    WHEN loaded via AddCellSchema
    THEN metadata is parsed properly
    """
    schema = AddCellSchema()
    loaded = schema.load(
        {
            "name": "cell_1",
            "location": "field",
            "latitude": 10.0,
            "longitude": 20.0,
            "userEmail": "test@example.com",
            "metadata": {"sand": 0.5, "ph": 6.8},
        }
    )
    assert loaded["metadata"] == {"sand": 0.5, "ph": 6.8}

    with pytest.raises(ValidationError):
        schema.load({"name": "cell_invalid", "metadata": "not-a-dict"})


def test_cell_search_by_name(setup_cells):
    """
    GIVEN cells exist in the database
    WHEN searching cells by name pattern
    THEN only cells whose names match the pattern are returned
    """
    results = Cell.search_by_name("cell")
    assert len(results) == 2

    results = Cell.search_by_name("cell_1")
    assert len(results) == 1
    assert results[0].name == "cell_1"

    results = Cell.search_by_name("nonexistent")
    assert len(results) == 0


def _make_user(email, api_key):
    user = User(first_name="Cell", last_name="Owner", email=email, password="")
    user.api_key = api_key
    user.save()
    return user


def _cell_payload(name, **extra):
    return {
        "name": name,
        "location": "Test Location",
        "latitude": 1.0,
        "longitude": 2.0,
        "archive": False,
        **extra,
    }


def test_cell_post_requires_authentication(init_database):
    """
    GIVEN no credentials
    WHEN posting to /api/cell/
    THEN the request is rejected and no cell is created
    """
    response = init_database.post(
        "/api/cell/",
        json=_cell_payload("unauth_cell"),
        content_type="application/json",
    )

    assert response.status_code == 401
    assert Cell.find_by_name("unauth_cell") is None


def test_cell_post_rejects_invalid_token(init_database):
    """
    GIVEN an invalid bearer token
    WHEN posting to /api/cell/
    THEN the request is rejected and no cell is created
    """
    response = init_database.post(
        "/api/cell/",
        json=_cell_payload("bad_token_cell"),
        headers={"Authorization": "Bearer not-a-real-token"},
        content_type="application/json",
    )

    assert response.status_code == 403
    assert Cell.find_by_name("bad_token_cell") is None


def test_cell_post_rejects_invalid_api_key(init_database):
    """
    GIVEN an X-API-Key that does not belong to any user
    WHEN posting to /api/cell/
    THEN the request is rejected with 401 and no cell is created
    """
    response = init_database.post(
        "/api/cell/",
        json=_cell_payload("bad_key_cell"),
        headers={"X-API-Key": "not-a-real-key"},
        content_type="application/json",
    )

    assert response.status_code == 401
    assert Cell.find_by_name("bad_key_cell") is None


def test_cell_post_sets_owner_from_authenticated_user(init_database):
    """
    GIVEN an authenticated user
    WHEN posting to /api/cell/ without userEmail
    THEN the cell is owned by that user
    """
    user = _make_user("cellowner@example.com", "cell-owner-key")

    response = init_database.post(
        "/api/cell/",
        json=_cell_payload("owned_cell"),
        headers={"X-API-Key": user.api_key},
        content_type="application/json",
    )

    assert response.status_code == 200
    data = response.get_json()
    assert data["message"] == "Successfully added cell"
    assert data["name"] == "owned_cell"
    cell = Cell.get(data["id"])
    assert cell.user_id == user.id
    assert user in cell.users


def test_cell_post_accepts_jwt(init_database, monkeypatch):
    """
    GIVEN a user with a valid JWT
    WHEN posting to /api/cell/
    THEN the cell is created for that user
    """
    user = _make_user("celljwt@example.com", "cell-jwt-key")
    monkeypatch.setitem(config, "accessToken", "test_access_token_secret_32_characters")
    token = jwt.encode({"uid": str(user.id)}, config["accessToken"], algorithm="HS256")

    response = init_database.post(
        "/api/cell/",
        json=_cell_payload("jwt_cell"),
        headers={"Authorization": f"Bearer {token}"},
        content_type="application/json",
    )

    assert response.status_code == 200
    cell = Cell.get(response.get_json()["id"])
    assert cell.user_id == user.id
    assert user in cell.users


def test_cell_post_ignores_user_email_in_body(init_database):
    """
    GIVEN an authenticated user and a different user's email in the body
    WHEN posting to /api/cell/
    THEN the cell is owned by the authenticated user, not the email in the body
    """
    caller = _make_user("cellcaller@example.com", "cell-caller-key")
    victim = _make_user("cellvictim@example.com", "cell-victim-key")

    response = init_database.post(
        "/api/cell/",
        json=_cell_payload("spoofed_cell", userEmail=victim.email),
        headers={"X-API-Key": caller.api_key},
        content_type="application/json",
    )

    assert response.status_code == 200
    cell = Cell.get(response.get_json()["id"])
    assert cell.user_id == caller.id
    assert cell.user_id != victim.id
    assert caller in cell.users
    assert victim not in cell.users


def test_cell_post_accepts_null_user_email(init_database):
    """
    GIVEN a legacy client that sends "userEmail": null
    WHEN posting to /api/cell/
    THEN validation passes and the authenticated user owns the cell
    """
    user = _make_user("cellnullemail@example.com", "cell-null-email-key")

    response = init_database.post(
        "/api/cell/",
        json=_cell_payload("null_email_cell", userEmail=None),
        headers={"X-API-Key": user.api_key},
        content_type="application/json",
    )

    assert response.status_code == 200
    assert Cell.get(response.get_json()["id"]).user_id == user.id


def test_cell_put_requires_authentication(init_database):
    """
    GIVEN a cell and no credentials
    WHEN sending PUT to /api/cell/<id> to archive it
    THEN the request is rejected with 401 and archive stays False
    """
    owner = _make_user("putowner1@example.com", "put-owner-1-key")
    cell = Cell.add_cell_for_user("put_unauth_cell", "loc", 1.0, 2.0, False, owner)

    response = init_database.put(
        f"/api/cell/{cell.id}",
        json={"archive": True},
        content_type="application/json",
    )

    assert response.status_code == 401
    assert Cell.get(cell.id).archive is False


def test_cell_put_allows_owner_to_archive(init_database):
    """
    GIVEN a cell owned by the authenticated user
    WHEN sending PUT to /api/cell/<id> with archive=True
    THEN the cell is archived
    """
    owner = _make_user("putowner2@example.com", "put-owner-2-key")
    cell = Cell.add_cell_for_user("put_owner_cell", "loc", 1.0, 2.0, False, owner)

    response = init_database.put(
        f"/api/cell/{cell.id}",
        json={"archive": True},
        headers={"X-API-Key": owner.api_key},
        content_type="application/json",
    )

    assert response.status_code == 200
    assert Cell.get(cell.id).archive is True


def test_cell_put_forbids_shared_user_from_archiving(init_database):
    """
    GIVEN a cell shared with another user
    WHEN that shared user sends PUT to /api/cell/<id> with archive=True
    THEN the request is rejected with 403 and archive stays unchanged
    """
    owner = _make_user("putowner3@example.com", "put-owner-3-key")
    shared_user = _make_user("putshared3@example.com", "put-shared-3-key")
    cell = Cell.add_cell_for_user("put_shared_cell", "loc", 1.0, 2.0, False, owner)
    cell.users.append(shared_user)
    cell.save()

    response = init_database.put(
        f"/api/cell/{cell.id}",
        json={"archive": True},
        headers={"X-API-Key": shared_user.api_key},
        content_type="application/json",
    )

    assert response.status_code == 403
    assert Cell.get(cell.id).archive is False


def test_cell_put_forbids_non_owner(init_database):
    """
    GIVEN a cell owned by one user
    WHEN a different user without access sends PUT to /api/cell/<id>
    THEN the request is rejected with 403 and archive stays unchanged
    """
    owner = _make_user("putowner4@example.com", "put-owner-4-key")
    other = _make_user("putother4@example.com", "put-other-4-key")
    cell = Cell.add_cell_for_user("put_forbidden_cell", "loc", 1.0, 2.0, False, owner)

    response = init_database.put(
        f"/api/cell/{cell.id}",
        json={"archive": True},
        headers={"X-API-Key": other.api_key},
        content_type="application/json",
    )

    assert response.status_code == 403
    assert Cell.get(cell.id).archive is False
