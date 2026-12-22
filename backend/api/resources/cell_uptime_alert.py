"""Per-user uptime settings for a cell."""

from flask import request
from flask_restful import Resource

from ..auth.auth import authenticate_apikey_or_jwt
from ..models import db
from ..models.cell import Cell
from ..models.uptime_alert import UptimeAlert


def _response(alert):
    return {
        "cell_id": alert.cell_id,
        "threshold_hours": alert.threshold_hours,
        "enabled": alert.enabled,
        "state": alert.state,
        "last_transition_at": (
            alert.last_transition_at.isoformat() if alert.last_transition_at else None
        ),
    }


class CellUptimeAlert(Resource):
    """Manage the caller's uptime rule on one public cell."""

    method_decorators = {
        "get": [authenticate_apikey_or_jwt],
        "put": [authenticate_apikey_or_jwt],
        "delete": [authenticate_apikey_or_jwt],
    }

    def get(self, user, cell_id):
        if db.session.get(Cell, cell_id) is None:
            return {"message": "Cell not found"}, 404
        alert = UptimeAlert.query.filter_by(user_id=user.id, cell_id=cell_id).first()
        if alert is None:
            return {"message": "Uptime alert not found"}, 404
        return _response(alert), 200

    def put(self, user, cell_id):
        if db.session.get(Cell, cell_id) is None:
            return {"message": "Cell not found"}, 404
        body = request.get_json(silent=True)
        if not isinstance(body, dict):
            return {"message": "JSON object required"}, 400
        if set(body) - {"threshold_hours", "enabled"}:
            return {"message": "Unknown uptime alert field"}, 400
        threshold = body.get("threshold_hours")
        if threshold is not None and (
            isinstance(threshold, bool)
            or not isinstance(threshold, int)
            or not 1 <= threshold <= 8760
        ):
            return {"message": "threshold_hours must be between 1 and 8760"}, 400
        enabled = body.get("enabled")
        if enabled is not None and not isinstance(enabled, bool):
            return {"message": "enabled must be a boolean"}, 400

        # Serialize first-time saves for this cell before checking the alert row.
        # This lets concurrent PUTs for the same user reach the update path.
        cell = db.session.query(Cell.id).filter_by(id=cell_id).with_for_update().first()
        if cell is None:
            return {"message": "Cell not found"}, 404
        alert = UptimeAlert.query.filter_by(user_id=user.id, cell_id=cell_id).first()
        created = alert is None
        if created:
            alert = UptimeAlert(user_id=user.id, cell_id=cell_id)
            db.session.add(alert)
        if threshold is not None and threshold != alert.threshold_hours:
            alert.threshold_hours = threshold
        if enabled is not None and enabled != alert.enabled:
            alert.enabled = enabled
        db.session.commit()
        return _response(alert), 201 if created else 200

    def delete(self, user, cell_id):
        alert = UptimeAlert.query.filter_by(user_id=user.id, cell_id=cell_id).first()
        if alert is None:
            return {"message": "Uptime alert not found"}, 404
        db.session.delete(alert)
        db.session.commit()
        return {"message": "Uptime alert deleted"}, 200
