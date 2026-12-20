from datetime import datetime, timedelta

import pytest

from api import db
from api.models.cell import Cell
from api.models.data import Data
from api.models.logger import Logger
from api.models.power_data import PowerData
from api.models.sensor import Sensor
from api.models.teros_data import TEROSData
from api.utils import import_cell_data as cell_data_importer


def test_data_availability_invalid_params(test_client, init_database):
    """
    GIVEN invalid request parameters
    WHEN hitting the data availability endpoint
    THEN it should return appropriate error messages
    """
    # Test missing cell_ids
    response = test_client.get("/api/data-availability/")
    assert response.status_code == 400
    assert response.get_json()["error"] == "cell_ids parameter is required"

    # Test invalid cell_ids format
    response = test_client.get("/api/data-availability/?cell_ids=invalid")
    assert response.status_code == 400
    assert response.get_json()["error"] == "Invalid cell_ids format"

    # Test empty cell_ids list
    response = test_client.get("/api/data-availability/?cell_ids=")
    assert response.status_code == 400
    assert response.get_json()["error"] == "At least one valid cell_id is required"


def test_data_availability_all_sources(test_client, init_database):
    """
    GIVEN a database with all types of data (Power, TEROS, Sensor)
    WHEN hitting the data availability endpoint
    THEN it should return correct timestamps and has_recent_data flag
    """
    # Create test cell
    cell = Cell("test_cell_da", "", 1, 1, False, None)
    cell.save()

    # Create recent data (within last 14 days)
    recent_ts = datetime.now() - timedelta(days=7)

    # Add Power data
    power_data = PowerData.add_power_data(
        "test_logger", "test_cell_da", recent_ts, 1.0, 2.0
    )
    assert power_data is not None

    # Add TEROS data
    teros_data = TEROSData.add_teros_data("test_cell_da", recent_ts, 1, 2, 3, 4, 5)
    assert teros_data is not None

    # Add Sensor data
    sensor = Sensor(
        name="test_sensor",
        measurement="test",
        data_type="float",
        cell_id=cell.id,
        unit="test_unit",
    )
    sensor.save()
    data = Data(sensor_id=sensor.id, ts=recent_ts, float_val=1.0)
    data.save()

    # Test endpoint
    response = test_client.get(f"/api/data-availability/?cell_ids={cell.id}")
    assert response.status_code == 200
    data = response.get_json()
    assert data["has_recent_data"] is True
    assert data["latest_timestamp"] == recent_ts.isoformat()
    assert data["earliest_timestamp"] == recent_ts.isoformat()
    assert data["message"] == "success"


def test_data_availability_old_data(test_client, init_database):
    """
    GIVEN a database with only old data (>14 days)
    WHEN hitting the data availability endpoint
    THEN has_recent_data should be False
    """
    cell = Cell("test_cell_da_old", "", 1, 1, False, None)
    cell.save()

    old_ts = datetime.now() - timedelta(days=30)
    PowerData.add_power_data("test_logger", "test_cell_da_old", old_ts, 1.0, 2.0)

    response = test_client.get(f"/api/data-availability/?cell_ids={cell.id}")
    assert response.status_code == 200

    json_data = response.get_json()
    assert json_data["has_recent_data"] is False
    assert json_data["latest_timestamp"] is not None
    assert json_data["earliest_timestamp"] is not None
    assert json_data["message"] == "success"


@pytest.mark.parametrize("future_source", ["power_data", "teros_data", "data"])
def test_data_availability_characterizes_future_timestamp_in_each_source(
    test_client, init_database, future_source
):
    cell_name = f"test_cell_da_future_{future_source}"
    cell = Cell(cell_name, "", 1, 1, False, None)
    cell.save()

    historical_ts = datetime(2001, 1, 1)
    recent_ts = datetime.now() - timedelta(days=2)
    future_ts = datetime.now() + timedelta(days=365)

    power_ts = future_ts if future_source == "power_data" else historical_ts
    teros_ts = future_ts if future_source == "teros_data" else recent_ts
    sensor_ts = future_ts if future_source == "data" else historical_ts

    PowerData.add_power_data(
        f"test_logger_da_future_{future_source}", cell_name, power_ts, 1.0, 2.0
    )
    TEROSData.add_teros_data(cell_name, teros_ts, 1, 2, 3, 4, 5)

    sensor = Sensor(
        name=f"test_sensor_da_future_{future_source}",
        measurement="test",
        data_type="float",
        cell_id=cell.id,
        unit="test_unit",
    )
    sensor.save()
    Data(sensor_id=sensor.id, ts=sensor_ts, float_val=1.0).save()

    response = test_client.get(f"/api/data-availability/?cell_ids={cell.id}")

    assert response.status_code == 200
    json_data = response.get_json()
    assert json_data["latest_timestamp"] == future_ts.isoformat()
    assert json_data["earliest_timestamp"] == historical_ts.isoformat()
    assert json_data["has_recent_data"] is True


def test_data_availability_preserves_historical_csv_timestamps(
    test_client, init_database, tmp_path, monkeypatch
):
    csv_path = tmp_path / "historical.csv"
    csv_rows = ["metadata,value"] * 11
    csv_rows.append(" 01 Jan 2001 00:00:00 GMT,100,200,300,400,0.5,20")
    csv_path.write_text("\n".join(csv_rows) + "\n", encoding="utf-8")
    monkeypatch.setattr(cell_data_importer, "engine", db.engine)

    cell_name = "test_cell_da_historical_csv"
    logger_name = "test_logger_da_historical_csv"
    cell = Cell(cell_name)
    cell.save()
    Logger(logger_name).save()

    cell_data_importer.import_cell_data(str(csv_path), logger_name, cell_name)

    imported_power = PowerData.query.filter_by(cell_id=cell.id).one()
    imported_teros = TEROSData.query.filter_by(cell_id=cell.id).one()
    historical_ts = datetime(2001, 1, 1)

    assert imported_power.ts == historical_ts
    assert imported_teros.ts == historical_ts
    assert imported_power.ts_server is not None
    assert imported_power.ts_server != historical_ts
    assert imported_teros.ts_server is not None
    assert imported_teros.ts_server != historical_ts

    response = test_client.get(f"/api/data-availability/?cell_ids={cell.id}")

    assert response.status_code == 200
    json_data = response.get_json()
    assert json_data["latest_timestamp"] == historical_ts.isoformat()
    assert json_data["earliest_timestamp"] == historical_ts.isoformat()
    assert json_data["has_recent_data"] is False


def test_data_availability_no_data(test_client, init_database):
    """
    GIVEN a database with no data for cell
    WHEN hitting the data availability endpoint
    THEN it should return null timestamps
    """
    cell = Cell("test_cell_da_empty", "", 1, 1, False, None)
    cell.save()

    response = test_client.get(f"/api/data-availability/?cell_ids={cell.id}")
    assert response.status_code == 200

    json_data = response.get_json()
    assert json_data["latest_timestamp"] is None
    assert json_data["earliest_timestamp"] is None
    assert json_data["has_recent_data"] is False
    assert json_data["message"] == "No data found for specified cells"
