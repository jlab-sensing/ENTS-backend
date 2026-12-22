"""Tests for uptime detection before scheduling and delivery are chosen."""

from datetime import datetime, timedelta

from api import db
from api.models.cell import Cell
from api.models.data import Data
from api.models.power_data import PowerData
from api.models.sensor import Sensor
from api.models.teros_data import TEROSData
from api.models.uptime_alert import UptimeAlert, UptimeEvent
from api.utils.uptime import (
    check_uptime_alerts,
    latest_upload_for_cell,
    uptime_transition,
)


def test_uptime_transitions_fire_once_and_recover():
    now = datetime(2026, 12, 19, 12)
    state = "unknown"
    state, event = uptime_transition(now - timedelta(hours=24), now, 24, state)
    assert (state, event) == ("overdue", "overdue")

    state, event = uptime_transition(now - timedelta(hours=25), now, 24, state)
    assert (state, event) == ("overdue", None)

    state, event = uptime_transition(now, now, 24, state)
    assert (state, event) == ("healthy", "recovered")

    state, event = uptime_transition(now, now, 24, state)
    assert (state, event) == ("healthy", None)


def test_uptime_without_upload_stays_unclassified():
    assert uptime_transition(None, datetime(2026, 12, 19), 24, "unknown") == (
        "unknown",
        None,
    )


def test_latest_upload_uses_server_receipt_across_all_data_tables(init_database):
    cell = Cell(name="uptime_cell")
    cell.save()
    other = Cell(name="uptime_other")
    other.save()
    sensor = Sensor(
        name="uptime_sensor",
        measurement="temperature",
        data_type="float",
        cell_id=cell.id,
        unit="C",
    )
    sensor.save()
    now = datetime(2026, 12, 19, 12)
    recorded = now - timedelta(days=100)
    db.session.add_all(
        [
            PowerData(cell_id=cell.id, ts=recorded, ts_server=now - timedelta(hours=3)),
            TEROSData(cell_id=cell.id, ts=recorded, ts_server=now - timedelta(hours=2)),
            Data(sensor_id=sensor.id, ts=recorded, ts_server=now - timedelta(hours=1)),
            PowerData(cell_id=other.id, ts=recorded, ts_server=now),
        ]
    )
    db.session.commit()

    assert latest_upload_for_cell(cell.id) == now - timedelta(hours=1)


def test_check_persists_one_event_per_transition(init_database):
    now = datetime(2026, 12, 19, 12)
    cell = Cell(name="alert_cell")
    cell.save()
    alert = UptimeAlert(cell_id=cell.id, threshold_hours=24)
    upload = PowerData(
        cell_id=cell.id,
        ts=now - timedelta(days=2),
        ts_server=now - timedelta(hours=25),
    )
    db.session.add_all([alert, upload])
    db.session.commit()
    alert_id = alert.id
    cell_id = cell.id

    assert [event.kind for event in check_uptime_alerts(now)] == ["overdue"]
    assert db.session.get(UptimeAlert, alert_id).state == "overdue"
    assert UptimeEvent.query.filter_by(alert_id=alert_id).count() == 1

    db.session.remove()
    assert check_uptime_alerts(now + timedelta(minutes=1)) == []
    assert UptimeEvent.query.filter_by(alert_id=alert_id).count() == 1

    upload = PowerData.query.filter_by(cell_id=cell_id).one()
    upload.ts_server = now + timedelta(minutes=2)
    db.session.commit()
    assert [
        event.kind for event in check_uptime_alerts(now + timedelta(minutes=3))
    ] == ["recovered"]
    assert db.session.get(UptimeAlert, alert_id).state == "healthy"
    assert UptimeEvent.query.filter_by(alert_id=alert_id).count() == 2
    assert check_uptime_alerts(now + timedelta(minutes=4)) == []


def test_check_leaves_never_seen_cell_unknown(init_database):
    cell = Cell(name="never_seen_cell")
    cell.save()
    alert = UptimeAlert(cell_id=cell.id, threshold_hours=24)
    db.session.add(alert)
    db.session.commit()

    assert check_uptime_alerts(datetime(2026, 12, 19, 12)) == []
    assert alert.state == "unknown"
    assert UptimeEvent.query.filter_by(alert_id=alert.id).count() == 0


def test_cli_command_records_overdue_event(init_database):
    now = datetime.utcnow()
    cell = Cell(name="cli_uptime_cell")
    cell.save()
    alert = UptimeAlert(cell_id=cell.id, threshold_hours=24)
    db.session.add_all(
        [
            alert,
            PowerData(
                cell_id=cell.id,
                ts=now - timedelta(hours=25),
                ts_server=now - timedelta(hours=25),
            ),
        ]
    )
    db.session.commit()
    alert_id = alert.id

    result = init_database.application.test_cli_runner().invoke(args=["check-uptime"])

    assert result.exit_code == 0, result.output
    assert "Recorded" in result.output
    assert UptimeEvent.query.filter_by(alert_id=alert_id, kind="overdue").count() == 1
