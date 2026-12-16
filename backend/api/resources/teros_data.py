from flask import request, jsonify
from flask_restful import Resource
from marshmallow import ValidationError
from ..schemas.teros_data_schema import TEROSDataSchema
from ..schemas.get_cell_data_schema import GetCellDataSchema
from ..schemas.t_input import TInput
from ..models.teros_data import TEROSData
from ..utils.alerts import check_teros_alerts

from datetime import datetime

teros_schema = TEROSDataSchema()
get_cell_data = GetCellDataSchema()
t_in = TInput()


class Teros_Data(Resource):
    def post(self):
        json_data = request.json
        teros_data_obj = t_in.load(json_data)
        cell_name = teros_data_obj["cell"]
        ts = datetime.fromtimestamp(json_data["ts"])
        vwc = teros_data_obj["vwc"]
        raw_vwc = teros_data_obj["raw_vwc"]
        temp = teros_data_obj["temp"]
        ec = teros_data_obj["ec"]
        water_pot = teros_data_obj["water_pot"]
        new_teros_data = TEROSData.add_teros_data(
            cell_name, ts, vwc, raw_vwc, temp, ec, water_pot
        )
        check_teros_alerts(new_teros_data)
        return teros_schema.jsonify(new_teros_data)

    def get(self, cell_id=0):
        try:
            v_args = get_cell_data.load(request.args)
        except ValidationError as e:
            return {"message": "Invalid request parameters", "errors": e.messages}, 400
        stream = v_args["stream"] if "stream" in v_args else False
        return jsonify(
            TEROSData.get_teros_data_obj(
                cell_id,
                resample=v_args["resample"],
                start_time=v_args["startTime"],
                end_time=v_args["endTime"],
                stream=stream,
            )
        )
