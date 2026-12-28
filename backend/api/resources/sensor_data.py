"""Sensor endpoint for uploading and getting data

Data can be upload through (1) The Things Network (TTN) in a json format or
(2) directly POSTed to this endpoint as binary data. The method are
differentiated by the "Content-Type" HTTP header.

TTN:
The api endpoint handles uplink messages from The Things Network (TNN). The data
payload is decoded and inserted into the database. See the following for more
information on TTN integration:
- https://www.thethingsindustries.com/docs/integrations/webhooks/creating-webhooks/.
- https://www.thethingsindustries.com/docs/the-things-stack/concepts/data-formats/.

Binary:
The measurement data is POSTed to this resource as protobuf encoded binary data
which is decoded into a dictionary containing measured values. The data is
inserted into the appropriate table in the database. A HTTP response is sent
back containing protobuf binary data with the response message indicating status
of data.

TODO:
- Integrate downlinks to device to ack the data as successfully inserted into
the db and data can be cleared from local non-volatile storage. See
https://www.thethingsindustries.com/docs/integrations/webhooks/scheduling-downlinks/

Author: John Madden <jmadden173@pm.me>
"""

import base64

from flask import request, jsonify, Response
from flask_restful import Resource
from marshmallow import ValidationError

from .util import process_measurement, process_generic_measurement, reject_upload

from ..models.sensor import Sensor
from ..schemas.get_sensor_data_schema import GetSensorDataSchema


class SensorData(Resource):
    get_sensor_data_schema = GetSensorDataSchema()

    def get(self):
        """Gets specified sensor data"""

        # get args
        try:
            v_args = self.get_sensor_data_schema.load(request.args)
        except ValidationError as e:
            return {"message": "Invalid request parameters", "errors": e.messages}, 400
        stream = v_args.get("stream", False)
        resample = v_args.get("resample", "hour")

        # get data
        sensor_data_obj = Sensor.get_sensor_data_obj(
            name=v_args["name"],
            cell_id=v_args["cellId"],
            measurement=v_args["measurement"],
            resample=resample,
            start_time=v_args["startTime"],
            end_time=v_args["endTime"],
            stream=stream,
        )

        return jsonify(sensor_data_obj)

    def post(self):
        """Handle upload post request

        The HTTP request is checked for appropriate Content-Type then the
        measurement is decoded and inserted into the database. Both a HTTP code  and
        binary response are returned.

        Returns:
            Response indicating success or failure. See util.process_measurement
            for full description.
        """
        # excludes parameters such as charset
        content_type = request.mimetype

        # response to request
        resp = None

        if content_type == "application/json":
            # get uplink json, None if it cannot be parsed
            uplink_json = request.get_json(silent=True)
            resp = self.handle_ttn(uplink_json)
        elif content_type == "application/octet-stream":
            # get uplink binary data
            data = request.data
            resp = self.handle_binary(data)
        else:
            header = request.headers.get("Content-Type", "")[:100]
            resp = reject_upload(
                "sensor",
                "Invalid Content-Type for POST request, "
                "must be application/json or application/octet-stream",
                f"Content-Type: {header!r}, payload length: {request.content_length}",
            )
        return resp

    @staticmethod
    def handle_ttn(uplink_json):
        """Handlings uplink POST request from TTN

        Sample uplink message:
        https://www.thethingsindustries.com/docs/the-things-stack/concepts/data-formats/#uplink-messages

        In this case the http request gets returned to TTN where it can show an
        error code.

        Args:
            uplink_json: Uplink json for TTN

        Returns:
            Response indicating success or failure. See util.process_measurement
            for full description.
        """

        if not isinstance(uplink_json, dict):
            return reject_upload("ttn", "Uplink must be a JSON object")

        uplink_message = uplink_json.get("uplink_message", {})
        if not isinstance(uplink_message, dict):
            return reject_upload("ttn", "uplink_message must be a JSON object")

        if "f_port" in uplink_message:
            f_port = uplink_message["f_port"]

            # true and 1.0 compare equal to 1, so check the type too
            if type(f_port) is int and f_port in (1, 2):
                # get payload
                payload_str = uplink_message.get("frm_payload")
                if not payload_str or not isinstance(payload_str, str):
                    return reject_upload("ttn", "Missing or invalid frm_payload")

                try:
                    payload = base64.b64decode(payload_str, validate=True)
                except ValueError as e:
                    return reject_upload(
                        "ttn",
                        f"Error decoding payload: {e}",
                        f"payload length: {len(payload_str)}",
                    )

                if f_port == 1:
                    resp = process_measurement(payload)
                else:
                    resp = process_generic_measurement(payload)

            elif f_port == 202:
                resp = Response()
                resp.status_code = 200
                resp.set_data("Ignoring timesync request.")

            else:
                # don't process and return success
                resp = Response()
                resp.status_code = 404
                resp.set_data("f_port not recognized.")

        else:
            resp = Response()
            resp.status_code = 200
            resp.set_data("Missing uplink_message or f_port.")

        return resp

    @staticmethod
    def handle_binary(data):
        """Handles POST request containing binary data and return response


        Returns:
            Response indicating success or failure. See util.process_measurement
            for full description.
        """

        content_type = request.mimetype

        # check for correct content type and get json
        if content_type == "application/octet-stream":
            # get uplink json
            data = request.data
        else:
            resp = Response()
            resp.status_code = 400
            resp.data = (
                "Invalid Content-Type for POST request, "
                "must be application/octet-stream"
            )
            return resp

        sensor_type = request.headers.get("SensorVersion", "1")

        # process generic measurement
        if sensor_type == "2":
            resp = process_generic_measurement(data)
        # default to original version
        else:
            # decode and insert into db
            resp = process_measurement(data)

        return resp
