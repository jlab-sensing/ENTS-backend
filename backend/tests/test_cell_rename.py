import pytest

from api.models.cell import Cell
from api.models.user import User


@pytest.fixture(scope="module")
def cells_and_key(init_database):
    user = User(
        first_name="test", last_name="dummy", email="rename@foo.bar", password=""
    )
    user.api_key = "rename-test-key"
    user.save()
    first = Cell("rename_1", "", 1, 1, False, None)
    first.save()
    Cell("rename_2", "", 2, 2, False, None).save()
    return first.id, {"X-API-Key": user.api_key}


def test_rename_to_existing_name_returns_400(init_database, cells_and_key):
    """
    GIVEN two cells
    WHEN one is renamed to the name of the other
    THEN check a 400 is returned and the name is unchanged
    """
    cell_id, headers = cells_and_key

    resp = init_database.put(
        f"/api/cell/{cell_id}", json={"name": "rename_2"}, headers=headers
    )

    assert resp.status_code == 400
    assert resp.get_json() == {"message": "Duplicate cell name"}
    assert Cell.get(cell_id).name == "rename_1"


def test_keeping_own_name_is_allowed(init_database, cells_and_key):
    """
    GIVEN a cell
    WHEN it is updated with its own current name
    THEN check the update succeeds
    """
    cell_id, headers = cells_and_key

    resp = init_database.put(
        f"/api/cell/{cell_id}", json={"name": "rename_1"}, headers=headers
    )

    assert resp.status_code == 200


@pytest.mark.parametrize("invalid_name", [None, 42, {}])
def test_rename_rejects_non_string_name(init_database, cells_and_key, invalid_name):
    cell_id, headers = cells_and_key

    resp = init_database.put(
        f"/api/cell/{cell_id}", json={"name": invalid_name}, headers=headers
    )

    assert resp.status_code == 400
    assert resp.get_json() == {"message": "name must be a string"}
    assert Cell.get(cell_id).name == "rename_1"
