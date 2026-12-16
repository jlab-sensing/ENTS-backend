from marshmallow import ValidationError, fields, validate

from . import ma
from ..utils.alerts import is_public_url


def validate_url(url):
    if not is_public_url(url):
        raise ValidationError("Must be an http(s) URL with a public address.")


class AlertSchema(ma.Schema):
    id = fields.Integer(dump_only=True)
    cell_id = fields.Integer(required=True, strict=True)
    cell_name = fields.String(attribute="cell.name", dump_only=True)
    sensor = fields.String(required=True)
    measurement = fields.String(required=True)
    condition = fields.String(
        required=True, validate=validate.OneOf(["above", "below"])
    )
    threshold = fields.Float(required=True)
    url = fields.String(required=True, validate=validate_url)
    enabled = fields.Boolean()
    triggered = fields.Boolean(dump_only=True)
    last_triggered_ts = fields.Function(
        lambda alert: alert.last_triggered_ts and alert.last_triggered_ts.timestamp()
    )


class UpdateAlertSchema(ma.Schema):
    """Fields that can be changed. To watch something else, add a new alert."""

    condition = fields.String(validate=validate.OneOf(["above", "below"]))
    threshold = fields.Float()
    url = fields.String(validate=validate_url)
    enabled = fields.Boolean()
