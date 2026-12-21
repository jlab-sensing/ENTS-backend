import pytest

from api.models.cell import Cell
from api.models.sensor import Sensor


@pytest.fixture(scope="module")
def two_cells(init_database):
    first = Cell("list_cell_1", "", 1, 1, False, None)
    second = Cell("list_cell_2", "", 2, 2, False, None)
    first.save()
    second.save()
    for cell, measurement in [(first, "temperature"), (first, "humidity")]:
        Sensor(
            name="bme280",
            cell_id=cell.id,
            measurement=measurement,
            data_type="float",
            unit="x",
        ).save()
    Sensor(
        name="bme280",
        cell_id=second.id,
        measurement="pressure",
        data_type="float",
        unit="x",
    ).save()
    return first.id, second.id


def test_cell_id_lists_every_cell(init_database, two_cells):
    """
    GIVEN two cells
    WHEN the cell list is requested without credentials
    THEN check both are returned with their ids and names
    """
    resp = init_database.get("/api/cell/id")

    assert resp.status_code == 200
    by_id = {c["id"]: c["name"] for c in resp.get_json()}
    assert by_id[two_cells[0]] == "list_cell_1"
    assert by_id[two_cells[1]] == "list_cell_2"


def test_cell_sensors_returns_only_that_cells_sensors(init_database, two_cells):
    """
    GIVEN two cells with different sensors
    WHEN the sensors of the first cell are requested
    THEN check only its sensors are returned
    """
    resp = init_database.get(f"/api/cell/{two_cells[0]}/sensors")

    assert resp.status_code == 200
    body = resp.get_json()
    assert {s["measurement"] for s in body} == {"temperature", "humidity"}
    assert {s["cell_id"] for s in body} == {two_cells[0]}


def test_cell_sensors_for_unknown_cell_is_empty(init_database, two_cells):
    """
    GIVEN a cell id that does not exist
    WHEN its sensors are requested
    THEN check an empty list is returned
    """
    resp = init_database.get("/api/cell/999999/sensors")

    assert resp.status_code == 200
    assert resp.get_json() == []
