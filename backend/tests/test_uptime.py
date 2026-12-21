"""Tests for uptime detection before scheduling and delivery are chosen."""

from datetime import datetime, timedelta

from api import db
from api.models.cell import Cell
from api.models.data import Data
from api.models.power_data import PowerData
from api.models.sensor import Sensor
from api.models.teros_data import TEROSData
from api.utils.uptime import latest_upload_for_cell, uptime_transition


def test_uptime_transitions_fire_once_and_recover():
    now = datetime(2026, 12, 19, 12)
    state = False
    state, event = uptime_transition(now - timedelta(hours=24), now, 24, state)
    assert (state, event) == (True, "overdue")

    state, event = uptime_transition(now - timedelta(hours=25), now, 24, state)
    assert (state, event) == (True, None)

    state, event = uptime_transition(now, now, 24, state)
    assert (state, event) == (False, "recovered")

    state, event = uptime_transition(now, now, 24, state)
    assert (state, event) == (False, None)


def test_uptime_without_upload_stays_unclassified():
    assert uptime_transition(None, datetime(2026, 12, 19), 24, False) == (False, None)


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
