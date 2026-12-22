"""Delivery-independent building blocks for cell uptime alerts."""

from datetime import datetime, timedelta

from sqlalchemy import func

from .. import db
from ..models.data import Data
from ..models.power_data import PowerData
from ..models.sensor import Sensor
from ..models.teros_data import TEROSData
from ..models.uptime_alert import UptimeAlert, UptimeEvent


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


def uptime_transition(last_upload, now, threshold_hours, state):
    """Return (new_state, event) without changing the database."""
    if threshold_hours <= 0:
        raise ValueError("threshold_hours must be positive")
    if state not in {"unknown", "healthy", "overdue"}:
        raise ValueError("invalid uptime state")
    if last_upload is None:
        return state, None

    overdue = now - last_upload >= timedelta(hours=threshold_hours)
    if overdue:
        return "overdue", "overdue" if state != "overdue" else None
    return "healthy", "recovered" if state == "overdue" else None


def check_uptime_alerts(now=None):
    """Persist state changes and events in one transaction.

    A later delivery worker can consume uptime_event rows. Row locks prevent
    concurrent checks from recording the same transition twice.
    """
    now = now or datetime.utcnow()
    alerts = (
        db.session.query(UptimeAlert)
        .filter(UptimeAlert.enabled.is_(True))
        .with_for_update(skip_locked=True)
        .all()
    )
    events = []
    for alert in alerts:
        new_state, kind = uptime_transition(
            latest_upload_for_cell(alert.cell_id),
            now,
            alert.threshold_hours,
            alert.state,
        )
        if new_state != alert.state:
            alert.state = new_state
            alert.last_transition_at = now
        if kind is not None:
            event = UptimeEvent(alert_id=alert.id, kind=kind, created_at=now)
            db.session.add(event)
            events.append(event)
    db.session.commit()
    return events
