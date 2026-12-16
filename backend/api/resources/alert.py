from flask import request
from flask_restful import Resource
from marshmallow import ValidationError

from ..auth.auth import authenticate_apikey_or_jwt
from ..models.alert import BUILTIN_UNITS, Alert as AlertModel
from ..models.cell import Cell
from ..models.sensor import Sensor
from ..schemas.alert_schema import AlertSchema, UpdateAlertSchema

alert_schema = AlertSchema()
alerts_schema = AlertSchema(many=True)
update_alert_schema = UpdateAlertSchema()


def _measurement_exists(cell_id, sensor, measurement):
    if sensor in BUILTIN_UNITS:
        return measurement in BUILTIN_UNITS[sensor]
    return (
        Sensor.query.filter_by(cell_id=cell_id, name=sensor, measurement=measurement)
        .filter(Sensor.data_type.in_(["float", "int"]))
        .first()
        is not None
    )


class Alerts(Resource):
    """Alerts of the authenticated user"""

    method_decorators = [authenticate_apikey_or_jwt]

    def get(self, user):
        alerts = AlertModel.query.filter_by(user_id=user.id).order_by(AlertModel.id)
        return alerts_schema.dump(alerts)

    def post(self, user):
        """Add an alert. Cell data is public, so any cell can be used."""
        try:
            args = alert_schema.load(request.get_json(silent=True))
        except ValidationError as e:
            return {"message": "Invalid alert", "errors": e.messages}, 400

        if Cell.get(args["cell_id"]) is None:
            return {"message": "Cell not found"}, 404
        if not _measurement_exists(
            args["cell_id"], args["sensor"], args["measurement"]
        ):
            return {"message": "Cell does not have this measurement"}, 400

        alert = AlertModel(user_id=user.id, **args)
        alert.save()
        return alert_schema.dump(alert), 201


class AlertDetail(Resource):
    """One alert, which only the user who added it can see or change"""

    method_decorators = [authenticate_apikey_or_jwt]

    def put(self, user, alert_id):
        try:
            args = update_alert_schema.load(request.get_json(silent=True))
        except ValidationError as e:
            return {"message": "Invalid alert", "errors": e.messages}, 400

        # Locked so an upload cannot change triggered at the same time
        alert = (
            AlertModel.query.filter_by(id=alert_id, user_id=user.id)
            .with_for_update()
            .first()
        )
        if alert is None:
            return {"message": "Alert not found"}, 404

        changed = {
            name for name, value in args.items() if getattr(alert, name) != value
        }
        for name in changed:
            setattr(alert, name, args[name])
        if changed & {"condition", "threshold", "enabled"}:
            # the value may be past the new threshold without crossing it
            alert.triggered = False
        alert.save()
        return alert_schema.dump(alert)

    def delete(self, user, alert_id):
        alert = AlertModel.query.filter_by(id=alert_id, user_id=user.id).first()
        if alert is None:
            return {"message": "Alert not found"}, 404
        alert.delete()
        return {"message": "Alert deleted"}
