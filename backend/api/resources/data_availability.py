import math
from datetime import datetime, timedelta, timezone

from flask import request
from flask_restful import Resource
from sqlalchemy import func, select, union_all

from .. import db
from ..models.cell import Cell
from ..models.data import Data
from ..models.power_data import PowerData
from ..models.sensor import Sensor
from ..models.teros_data import TEROSData

DEFAULT_UPLOAD_INTERVAL_SECONDS = 3600
ONLINE_INTERVAL_MULTIPLIER = 2
RECENT_INTERVAL_MULTIPLIER = 6
FUTURE_SKEW_TOLERANCE = timedelta(minutes=5)


def _to_utc_naive(dt):
    """Normalize a datetime to naive UTC for consistent DB comparisons."""
    if dt is None:
        return None
    if dt.tzinfo is not None:
        return dt.astimezone(timezone.utc).replace(tzinfo=None)
    return dt


def _format_utc_iso(dt):
    """Format a datetime as an ISO-8601 UTC string with trailing Z."""
    normalized = _to_utc_naive(dt)
    if normalized is None:
        return None
    return normalized.replace(microsecond=0).isoformat() + "Z"


def _format_relative_age(age_seconds):
    """Format an elapsed duration in seconds as a human-readable relative string."""
    seconds = max(0, int(age_seconds))
    if seconds < 60:
        return "just now"
    minutes = seconds // 60
    if minutes < 60:
        unit = "minute" if minutes == 1 else "minutes"
        return f"{minutes} {unit} ago"
    hours = minutes // 60
    if hours < 24:
        unit = "hour" if hours == 1 else "hours"
        return f"{hours} {unit} ago"
    days = hours // 24
    unit = "day" if days == 1 else "days"
    return f"{days} {unit} ago"


def _normalize_upload_interval(val):
    """Normalize positive finite upload interval without truncating fractions."""
    if (
        isinstance(val, (int, float))
        and not isinstance(val, bool)
        and math.isfinite(val)
        and val > 0
    ):
        if isinstance(val, int) or float(val).is_integer():
            return int(val)
        return float(val)
    return None


def _get_upload_interval_seconds(cell):
    """Resolve configured upload interval from cell metadata, defaulting to 1 hour."""
    if cell is None or not isinstance(cell.cell_metadata, dict):
        return DEFAULT_UPLOAD_INTERVAL_SECONDS
    for key in ("upload_interval_seconds", "upload_interval"):
        normalized = _normalize_upload_interval(cell.cell_metadata.get(key))
        if normalized is not None:
            return normalized
    return DEFAULT_UPLOAD_INTERVAL_SECONDS


def compute_cell_health(
    last_seen_at,
    upload_interval_seconds=DEFAULT_UPLOAD_INTERVAL_SECONDS,
    now_utc=None,
):
    """Compute cell health status and label from server receipt time."""
    now = _to_utc_naive(now_utc) or datetime.now(timezone.utc).replace(tzinfo=None)
    seen = _to_utc_naive(last_seen_at)

    if seen is None or seen > now + FUTURE_SKEW_TOLERANCE:
        return {
            "last_seen_at": None,
            "status": "no_data",
            "last_seen_label": "No data received",
        }

    normalized_interval = _normalize_upload_interval(upload_interval_seconds)
    interval = (
        normalized_interval
        if normalized_interval is not None
        else DEFAULT_UPLOAD_INTERVAL_SECONDS
    )
    age_seconds = max(0.0, (now - seen).total_seconds())
    relative = _format_relative_age(age_seconds)

    if age_seconds <= ONLINE_INTERVAL_MULTIPLIER * interval:
        status = "online"
        label = f"Online · Last uplink {relative}"
    elif age_seconds <= RECENT_INTERVAL_MULTIPLIER * interval:
        status = "recent"
        label = f"Recently inactive · Last uplink {relative}"
    else:
        status = "offline"
        label = f"Offline · Last uplink {relative}"

    return {
        "last_seen_at": _format_utc_iso(seen),
        "status": status,
        "last_seen_label": label,
    }


def _get_cells_ts_bounds(cell_ids):
    """Batch-fetch earliest and latest measurement timestamps (ts)."""
    teros_q = select(TEROSData.ts).where(TEROSData.cell_id.in_(cell_ids))
    power_q = select(PowerData.ts).where(PowerData.cell_id.in_(cell_ids))
    sensor_q = select(Data.ts).join(Sensor).where(Sensor.cell_id.in_(cell_ids))

    combined = union_all(teros_q, power_q, sensor_q).subquery()
    row = db.session.query(func.max(combined.c.ts), func.min(combined.c.ts)).one()
    return {
        "latest": row[0],
        "earliest": row[1],
    }


def _get_cells_last_seen_server(cell_ids, now_utc):
    """Batch-fetch MAX(ts_server) per cell across PowerData, TEROSData, and Data."""
    cutoff = _to_utc_naive(now_utc) + FUTURE_SKEW_TOLERANCE

    power_q = (
        select(
            PowerData.cell_id.label("cell_id"),
            func.max(PowerData.ts_server).label("max_ts_server"),
        )
        .where(
            PowerData.cell_id.in_(cell_ids),
            PowerData.ts_server.isnot(None),
            PowerData.ts_server <= cutoff,
        )
        .group_by(PowerData.cell_id)
    )
    teros_q = (
        select(
            TEROSData.cell_id.label("cell_id"),
            func.max(TEROSData.ts_server).label("max_ts_server"),
        )
        .where(
            TEROSData.cell_id.in_(cell_ids),
            TEROSData.ts_server.isnot(None),
            TEROSData.ts_server <= cutoff,
        )
        .group_by(TEROSData.cell_id)
    )
    sensor_q = (
        select(
            Sensor.cell_id.label("cell_id"),
            func.max(Data.ts_server).label("max_ts_server"),
        )
        .join(Sensor, Data.sensor_id == Sensor.id)
        .where(
            Sensor.cell_id.in_(cell_ids),
            Data.ts_server.isnot(None),
            Data.ts_server <= cutoff,
        )
        .group_by(Sensor.cell_id)
    )

    combined = union_all(power_q, teros_q, sensor_q).subquery()
    rows = (
        db.session.query(
            combined.c.cell_id,
            func.max(combined.c.max_ts_server),
        )
        .group_by(combined.c.cell_id)
        .all()
    )
    return {cell_id: max_ts_server for cell_id, max_ts_server in rows}


class DataAvailability(Resource):
    def get(self):
        """Get data availability and per-cell last-seen health.

        Measurement bounds (latest_timestamp / earliest_timestamp) use ``ts``
        for smart historical date-range selection. Per-cell health status and
        ``last_seen_at`` use server receipt time (``ts_server``) across
        PowerData, TEROSData, and generic Data so old historical readings do
        not mark a cell online.
        """
        cell_ids_param = request.args.get("cell_ids")

        if cell_ids_param is None:
            return {"error": "cell_ids parameter is required"}, 400

        try:
            cell_ids = [
                int(id.strip()) for id in cell_ids_param.split(",") if id.strip()
            ]
        except ValueError:
            return {"error": "Invalid cell_ids format"}, 400

        if not cell_ids:
            return {"error": "At least one valid cell_id is required"}, 400

        now_utc = datetime.now(timezone.utc).replace(tzinfo=None)
        bounds = _get_cells_ts_bounds(cell_ids)
        last_seen_by_cell = _get_cells_last_seen_server(cell_ids, now_utc)
        cells_by_id = {
            cell.id: cell for cell in Cell.query.filter(Cell.id.in_(cell_ids)).all()
        }

        per_cell_health = {}
        for cell_id in cell_ids:
            cell = cells_by_id.get(cell_id)
            interval = _get_upload_interval_seconds(cell)
            health = compute_cell_health(
                last_seen_by_cell.get(cell_id),
                upload_interval_seconds=interval,
                now_utc=now_utc,
            )
            entry = {
                "id": cell_id,
                "name": cell.name if cell is not None else None,
                "upload_interval_seconds": interval,
                **health,
            }
            per_cell_health[str(cell_id)] = entry

        latest_timestamp = bounds["latest"]
        earliest_timestamp = bounds["earliest"]

        if not latest_timestamp:
            return {
                "latest_timestamp": None,
                "earliest_timestamp": None,
                "has_recent_data": False,
                "cells": per_cell_health,
                "message": "No data found for specified cells",
            }

        two_weeks_ago = datetime.now() - timedelta(days=14)

        return {
            "latest_timestamp": latest_timestamp.isoformat(),
            "earliest_timestamp": (
                earliest_timestamp.isoformat() if earliest_timestamp else None
            ),
            "has_recent_data": latest_timestamp >= two_weeks_ago,
            "cells": per_cell_health,
            "message": "success",
        }
