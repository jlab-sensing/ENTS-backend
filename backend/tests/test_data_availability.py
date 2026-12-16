from datetime import datetime, timedelta, timezone
from sqlalchemy import null
from api.models.power_data import PowerData
from api.models.teros_data import TEROSData
from api.models.sensor import Sensor
from api.models.data import Data
from api.models.cell import Cell
from api.resources.data_availability import compute_cell_health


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
    assert data["latest_timestamp"] is not None
    assert data["earliest_timestamp"] is not None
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
    cell_health = json_data["cells"][str(cell.id)]
    assert cell_health["status"] == "no_data"
    assert cell_health["last_seen_at"] is None
    assert cell_health["last_seen_label"] == "No data received"


def test_compute_cell_health_statuses_and_tz():
    """Unit-test status thresholds (2x online, 6x recent, >6x offline)."""
    now = datetime(2026, 12, 13, 16, 30, 0)

    # No data
    no_data = compute_cell_health(None, now_utc=now)
    assert no_data["status"] == "no_data"
    assert no_data["last_seen_at"] is None
    assert no_data["last_seen_label"] == "No data received"

    # Online (within 2x default 1h = 2h); timezone-aware input normalized to UTC Z
    aware_seen = datetime(2026, 12, 13, 18, 26, 0, tzinfo=timezone(timedelta(hours=2)))
    online = compute_cell_health(aware_seen, now_utc=now)
    assert online["status"] == "online"
    assert online["last_seen_at"] == "2026-12-13T16:26:00Z"
    assert online["last_seen_label"] == "Online · Last uplink 4 minutes ago"

    # Recent (between 2x and 6x default 1h = 2h..6h)
    recent = compute_cell_health(now - timedelta(hours=3), now_utc=now)
    assert recent["status"] == "recent"
    assert recent["last_seen_label"] == "Recently inactive · Last uplink 3 hours ago"

    # Offline (> 6x default 1h)
    offline = compute_cell_health(now - timedelta(hours=8), now_utc=now)
    assert offline["status"] == "offline"
    assert offline["last_seen_label"] == "Offline · Last uplink 8 hours ago"

    # Custom upload interval (e.g. 10 minutes -> 2x=20m, 6x=60m)
    custom_offline = compute_cell_health(
        now - timedelta(minutes=70),
        upload_interval_seconds=600,
        now_utc=now,
    )
    assert custom_offline["status"] == "offline"

    # Fractional upload interval (< 1s) is preserved without truncating to 0
    fractional_online = compute_cell_health(
        now - timedelta(seconds=0.8),
        upload_interval_seconds=0.5,
        now_utc=now,
    )
    assert fractional_online["status"] == "online"
    fractional_offline = compute_cell_health(
        now - timedelta(seconds=5),
        upload_interval_seconds=0.5,
        now_utc=now,
    )
    assert fractional_offline["status"] == "offline"

    # Invalid future timestamp beyond clock skew tolerance is ignored
    future = compute_cell_health(now + timedelta(hours=2), now_utc=now)
    assert future["status"] == "no_data"
    assert future["last_seen_at"] is None


def test_data_availability_cell_health_sources_and_invalid_ts(
    test_client, init_database
):
    """Verify ts_server-based health across Power, TEROS, and generic Data."""
    now_utc = datetime.now(timezone.utc).replace(tzinfo=None)

    cell_power = Cell("health_power_cell", "", 1, 1, False, None)
    cell_teros = Cell("health_teros_cell", "", 1, 1, False, None)
    cell_generic = Cell("health_generic_cell", "", 1, 1, False, None)
    cell_invalid = Cell("health_invalid_cell", "", 1, 1, False, None)
    for c in (cell_power, cell_teros, cell_generic, cell_invalid):
        c.save()

    # PowerData: recent ts_server (online), even with old measurement ts
    p_row = PowerData(
        cell_id=cell_power.id,
        ts=now_utc - timedelta(days=30),
        ts_server=now_utc - timedelta(minutes=10),
        voltage=1.2,
        current=0.5,
    )
    p_row.save()

    # TEROSData: 4 hours ago -> recent (2x..6x of 1h)
    t_row = TEROSData(
        cell_id=cell_teros.id,
        ts=now_utc - timedelta(hours=4),
        ts_server=now_utc - timedelta(hours=4),
        vwc=0.3,
        temp=20.0,
        ec=100,
    )
    t_row.save()

    # Generic Sensor/Data: 10 hours ago -> offline (>6x of 1h)
    sensor = Sensor(
        name="co2",
        measurement="co2",
        data_type="float",
        cell_id=cell_generic.id,
        unit="ppm",
    )
    sensor.save()
    g_row = Data(
        sensor_id=sensor.id,
        ts=now_utc,
        ts_server=now_utc - timedelta(hours=10),
        float_val=420.0,
    )
    g_row.save()

    # Invalid timestamps (null and future ts_server) should be ignored -> no_data
    inv_sensor = Sensor(
        name="temp",
        measurement="temp",
        data_type="float",
        cell_id=cell_invalid.id,
        unit="C",
    )
    inv_sensor.save()
    Data(sensor_id=inv_sensor.id, ts=now_utc, ts_server=null(), float_val=1.0).save()
    Data(
        sensor_id=inv_sensor.id,
        ts=now_utc,
        ts_server=now_utc + timedelta(days=2),
        float_val=2.0,
    ).save()

    ids = f"{cell_power.id},{cell_teros.id},{cell_generic.id},{cell_invalid.id}"
    response = test_client.get(f"/api/data-availability/?cell_ids={ids}")
    assert response.status_code == 200
    cells_payload = response.get_json()["cells"]

    assert cells_payload[str(cell_power.id)]["status"] == "online"
    assert cells_payload[str(cell_power.id)]["last_seen_at"].endswith("Z")
    assert cells_payload[str(cell_teros.id)]["status"] == "recent"
    assert cells_payload[str(cell_generic.id)]["status"] == "offline"
    assert cells_payload[str(cell_invalid.id)]["status"] == "no_data"
    assert cells_payload[str(cell_invalid.id)]["last_seen_at"] is None
