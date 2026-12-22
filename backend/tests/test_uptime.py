"""Tests for uptime detection before scheduling and delivery are chosen."""

from datetime import datetime, timedelta
from threading import Event, Thread

from sqlalchemy import text

from api import db
from api.models.cell import Cell
from api.models.data import Data
from api.models.power_data import PowerData
from api.models.sensor import Sensor
from api.models.teros_data import TEROSData
from api.models.uptime_alert import UptimeAlert, UptimeEvent
from api.models.user import User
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
    user = User(email="uptime-check@example.com", password="")
    user.save()
    cell = Cell(name="alert_cell")
    cell.save()
    alert = UptimeAlert(user_id=user.id, cell_id=cell.id, threshold_hours=24)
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
    user = User(email="uptime-never@example.com", password="")
    user.save()
    cell = Cell(name="never_seen_cell")
    cell.save()
    alert = UptimeAlert(user_id=user.id, cell_id=cell.id, threshold_hours=24)
    db.session.add(alert)
    db.session.commit()

    assert check_uptime_alerts(datetime(2026, 12, 19, 12)) == []
    assert alert.state == "unknown"
    assert UptimeEvent.query.filter_by(alert_id=alert.id).count() == 0


def test_cli_command_records_overdue_event(init_database):
    now = datetime.utcnow()
    user = User(email="uptime-cli@example.com", password="")
    user.save()
    cell = Cell(name="cli_uptime_cell")
    cell.save()
    alert = UptimeAlert(user_id=user.id, cell_id=cell.id, threshold_hours=24)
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


def test_users_manage_separate_uptime_rules_on_the_same_cell(init_database):
    first = User(email="uptime-first@example.com", password="")
    first.api_key = "uptime-first-key"
    first.save()
    second = User(email="uptime-second@example.com", password="")
    second.api_key = "uptime-second-key"
    second.save()
    cell = Cell(name="shared_uptime_cell")
    cell.save()
    url = f"/api/cell/{cell.id}/uptime-alert"
    first_headers = {"X-API-Key": first.api_key}
    second_headers = {"X-API-Key": second.api_key}

    assert init_database.get(url).status_code == 401
    assert (
        init_database.put(
            url, json={"threshold_hours": 0}, headers=first_headers
        ).status_code
        == 400
    )
    assert (
        init_database.put(
            url, json={"threshold_hours": True}, headers=first_headers
        ).status_code
        == 400
    )
    assert (
        init_database.put(
            url, json={"enabled": "false"}, headers=first_headers
        ).status_code
        == 400
    )

    created = init_database.put(
        url, json={"threshold_hours": 12}, headers=first_headers
    )
    assert created.status_code == 201
    assert created.get_json()["threshold_hours"] == 12
    assert init_database.get(url, headers=second_headers).status_code == 404
    assert (
        init_database.put(
            url, json={"threshold_hours": 48}, headers=second_headers
        ).status_code
        == 201
    )
    assert UptimeAlert.query.filter_by(cell_id=cell.id).count() == 2

    assert (
        init_database.put(
            url, json={"enabled": False}, headers=first_headers
        ).status_code
        == 200
    )
    assert init_database.get(url, headers=second_headers).get_json()["enabled"] is True
    assert init_database.delete(url, headers=first_headers).status_code == 200
    assert init_database.get(url, headers=first_headers).status_code == 404
    assert init_database.get(url, headers=second_headers).status_code == 200


def test_rule_changes_preserve_transition_history(init_database):
    now = datetime(2026, 12, 19, 12)
    user = User(email="uptime-edit@example.com", password="")
    user.api_key = "uptime-edit-key"
    user.save()
    cell = Cell(name="edited_uptime_cell")
    cell.save()
    upload = PowerData(
        cell_id=cell.id,
        ts=now - timedelta(hours=25),
        ts_server=now - timedelta(hours=25),
    )
    db.session.add(upload)
    db.session.commit()
    url = f"/api/cell/{cell.id}/uptime-alert"
    headers = {"X-API-Key": user.api_key}
    assert (
        init_database.put(
            url, json={"threshold_hours": 24}, headers=headers
        ).status_code
        == 201
    )
    alert = UptimeAlert.query.filter_by(user_id=user.id, cell_id=cell.id).one()
    alert_id = alert.id

    check_uptime_alerts(now)
    assert alert.state == "overdue"
    init_database.put(url, json={"threshold_hours": 48}, headers=headers)
    assert alert.state == "overdue"
    check_uptime_alerts(now)
    assert alert.state == "healthy"

    init_database.put(url, json={"threshold_hours": 12}, headers=headers)
    check_uptime_alerts(now)
    assert alert.state == "overdue"

    init_database.put(url, json={"enabled": False}, headers=headers)
    upload.ts_server = now + timedelta(minutes=1)
    db.session.commit()
    check_uptime_alerts(now + timedelta(minutes=2))
    assert alert.state == "overdue"
    init_database.put(url, json={"enabled": True}, headers=headers)
    check_uptime_alerts(now + timedelta(minutes=3))
    assert alert.state == "healthy"
    assert [
        event.kind
        for event in UptimeEvent.query.filter_by(alert_id=alert_id)
        .order_by(UptimeEvent.id)
        .all()
    ] == ["overdue", "recovered", "overdue", "recovered"]


def test_first_time_save_waits_for_cell_lock(init_database):
    user = User(email="uptime-race@example.com", password="")
    user.api_key = "uptime-race-key"
    user.save()
    cell = Cell(name="uptime_race_cell")
    cell.save()
    cell_id = cell.id
    app = init_database.application
    started = Event()
    finished = Event()
    result = {}

    def save():
        with app.test_client() as client:
            started.set()
            response = client.put(
                f"/api/cell/{cell_id}/uptime-alert",
                json={"threshold_hours": 12},
                headers={"X-API-Key": "uptime-race-key"},
            )
            result["status"] = response.status_code
            finished.set()

    worker = Thread(target=save)
    with db.engine.connect() as connection:
        transaction = connection.begin()
        connection.execute(
            text("SELECT id FROM cell WHERE id = :cell_id FOR UPDATE"),
            {"cell_id": cell_id},
        )
        try:
            worker.start()
            assert started.wait(timeout=5)
            assert not finished.wait(timeout=0.5)
        finally:
            transaction.commit()
            worker.join(timeout=10)

    assert not worker.is_alive()
    assert result["status"] == 201
    assert UptimeAlert.query.filter_by(user_id=user.id, cell_id=cell_id).count() == 1
