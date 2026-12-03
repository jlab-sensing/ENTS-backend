import jwt
import pytest

from api.auth.auth import config
from api.models.cell import Cell, Tag
from api.models.user import User


@pytest.fixture(scope="module")
def cell_and_tag(init_database):
    user = User(
        first_name="Cell", last_name="Tags", email="cell-tags@x.com", password=""
    )
    user.api_key = "cell-tags-test-apikey"
    user.save()
    cell = Cell(name="cell_tags_test")
    cell.save()
    tag = Tag(name="cell_tags_test_tag")
    tag.save()
    return {
        "user_id": str(user.id),
        "api_key": user.api_key,
        "cell_id": cell.id,
        "tag_id": tag.id,
    }


@pytest.fixture
def jwt_header(cell_and_tag, monkeypatch):
    monkeypatch.setitem(config, "accessToken", "test_access_token_secret_32_characters")
    token = jwt.encode(
        {"uid": cell_and_tag["user_id"]}, config["accessToken"], algorithm="HS256"
    )
    return {"Authorization": f"Bearer {token}"}


@pytest.mark.parametrize(
    "method, path, body",
    [
        ("post", "/api/cell/{cell_id}/tags", {"tag_ids": []}),
        ("put", "/api/cell/{cell_id}/tags/{tag_id}", None),
        ("delete", "/api/cell/{cell_id}/tags/{tag_id}", None),
    ],
)
def test_cell_tag_changes_require_auth(init_database, cell_and_tag, method, path, body):
    """
    GIVEN a cell and a tag
    WHEN a request changes the cell's tags without a token or API key
    THEN the request is rejected with 401
    """
    url = path.format(**cell_and_tag)
    response = getattr(init_database, method)(url, json=body)
    assert response.status_code == 401


def test_cell_tag_changes_work_with_auth(init_database, cell_and_tag, jwt_header):
    """
    GIVEN a user with a JWT and an API key
    WHEN they add, remove and replace a cell's tags
    THEN each request succeeds
    """
    tags_url = f"/api/cell/{cell_and_tag['cell_id']}/tags"
    tag_url = f"{tags_url}/{cell_and_tag['tag_id']}"
    api_key_header = {"X-API-Key": cell_and_tag["api_key"]}

    assert init_database.put(tag_url, headers=jwt_header).status_code == 200
    assert init_database.delete(tag_url, headers=api_key_header).status_code == 200

    response = init_database.post(
        tags_url, json={"tag_ids": [cell_and_tag["tag_id"]]}, headers=jwt_header
    )
    assert response.status_code == 200
    assert [t["id"] for t in response.get_json()["tags"]] == [cell_and_tag["tag_id"]]


def test_cell_tags_can_be_read_without_auth(init_database, cell_and_tag):
    """
    GIVEN a cell
    WHEN its tags are read without a token
    THEN the request succeeds, like GET /api/tag/
    """
    response = init_database.get(f"/api/cell/{cell_and_tag['cell_id']}/tags")
    assert response.status_code == 200
