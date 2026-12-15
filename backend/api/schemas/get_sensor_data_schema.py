from . import ma
from marshmallow import validate

from .get_cell_data_schema import RESAMPLE_OPTIONS


class GetSensorDataSchema(ma.SQLAlchemySchema):
    """validates get request for sensor data"""

    cellId = ma.Int()
    name = ma.String()
    measurement = ma.String()
    resample = ma.String(required=False, validate=validate.OneOf(RESAMPLE_OPTIONS))
    startTime = ma.DateTime("rfc", required=False)
    endTime = ma.DateTime("rfc", required=False)
    stream = ma.Bool(required=False)
