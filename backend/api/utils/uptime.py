"""Delivery-independent building blocks for cell uptime alerts."""

from datetime import timedelta

from sqlalchemy import func

from .. import db
from ..models.data import Data
from ..models.power_data import PowerData
from ..models.sensor import Sensor
from ..models.teros_data import TEROSData


def latest_upload_for_cell(cell_id):
    """Return the most recent server receipt time across upload paths."""
    timestamps = (
        db.session.query(func.max(PowerData.ts_server))
        .filter(PowerData.cell_id == cell_id)
        .scalar(),
        db.session.query(func.max(TEROSData.ts_server))
        .filter(TEROSData.cell_id == cell_id)
        .scalar(),
        db.session.query(func.max(Data.ts_server))
        .join(Sensor, Data.sensor_id == Sensor.id)
        .filter(Sensor.cell_id == cell_id)
        .scalar(),
    )
    return max(
        (timestamp for timestamp in timestamps if timestamp is not None),
        default=None,
    )


def uptime_transition(last_upload, now, threshold_hours, was_overdue):
    """Return (new_overdue_state, event) for a persisted cell alert."""
    if threshold_hours <= 0:
        raise ValueError("threshold_hours must be positive")
    if last_upload is None:
        return was_overdue, None

    overdue = now - last_upload >= timedelta(hours=threshold_hours)
    if overdue and not was_overdue:
        return True, "overdue"
    if not overdue and was_overdue:
        return False, "recovered"
    return was_overdue, None
