"""Utility functions for interacting with the database

author: John Madden <jmadden173@pm.me>
"""

import logging
import os
from datetime import datetime

from flask import Response
from ents.proto import encode_response, decode_measurement
from ents.proto.sensor import parse_sensor_measurement


from ..models.power_data import PowerData
from ..models.teros_data import TEROSData
from ..models.sensor import Sensor
from .. import socketio

DEBUG_SOCKETIO = os.getenv("DEBUG_SOCKETIO", "False").lower() == "true"

upload_logger = logging.getLogger("api.uploads")

# Payloads are tiny (LoRa frames), but a binary POST can be any size
MAX_LOGGED_PAYLOAD_BYTES = 512

# Data fields each measurement type saves, in the order process_measurement_dict
# reads them. They are checked before anything is saved, so a missing field
# cannot leave half a measurement in the database.
MEASUREMENT_FIELDS = {
    "power": ("voltage", "current"),
    "teros12": ("vwcAdj", "vwcRaw", "temp", "ec"),
    "phytos31": ("voltage", "leafWetness"),
    "bme280": ("pressure", "temperature", "humidity"),
    "teros21": ("matricPot", "temp"),
    "co2": ("CO2", "state", "Photoresistivity"),
    "pcap02": ("Capacitance",),
    "sen0257": ("pressure", "voltage"),
    "sen0308": ("voltage", "humidity"),
    "yfs210c": ("flow",),
    "D10": ("flow",),
}


def log_upload_payload(source: str, payload: bytes) -> None:
    """Log the raw hex of an uploaded payload

    Logged before decoding so the bytes are available even when decoding fails.
    The hex can be decoded offline with the `ents` python package.

    Args:
        source: Name of the processing path that received the payload
        payload: Raw payload bytes
    """
    shown = payload[:MAX_LOGGED_PAYLOAD_BYTES].hex()
    if len(payload) > MAX_LOGGED_PAYLOAD_BYTES:
        shown += f"... ({len(payload)} bytes total)"
    upload_logger.info("upload %s payload=%s", source, shown)


def log_upload_decoded(source: str, decoded) -> None:
    """Log the decoded contents of an uploaded measurement

    Args:
        source: Name of the processing path that received the measurement
        decoded: Decoded measurement (dict or list of dicts)
    """
    upload_logger.info("upload %s decoded=%s", source, decoded)


def process_generic_measurement_json(meas: dict) -> Response:
    """Process generic measurement

    New generic measurement processing. Takes the dictionary and inserts into
    the database and returns a appropriate response code.

    Args:
        meas: Measurement dictionary in protojson format

    Returns:
        Flask response with status code and protobuf encoded response.
    """

    for m in meas:
        if "unsignedInt" in m:
            value = m["unsignedInt"]
        elif "signedInt" in m:
            value = m["signedInt"]
        elif "decimal" in m:
            value = m["decimal"]
        else:
            raise ValueError("No valid measurement value found")

        # format a compatible dict
        meas_dict = {
            "type": m["type"],
            "loggerId": m["meta"]["loggerId"],
            "cellId": m["meta"]["cellId"],
            "ts": m["meta"]["ts"],
            "data": {
                m["name"]: value,
            },
            "data_type": {
                m["name"]: type(value),
            },
        }

        obj = Sensor.add_data(m["name"], m["unit"], meas_dict=meas_dict)
        if not obj:
            resp = Response()
            resp.status_code = 400
            resp.data = f"Error adding sensor data for measurement {m}"
            return resp
        else:
            cell_id = meas_dict.get("cellId")
            if cell_id:
                try:
                    measurement_data = {
                        "type": meas_dict.get("type", "unknown"),
                        "cellId": cell_id,
                        "loggerId": meas_dict.get("loggerId"),
                        "timestamp": meas_dict.get("ts"),
                        "data": meas_dict.get("data", {}),
                        "obj_count": len(meas_dict.get("data", {})),
                    }
                    room_name = f"cell_{cell_id}"

                    socketio.emit(
                        "measurement_received", measurement_data, room=room_name
                    )

                    if DEBUG_SOCKETIO:
                        has_subscribers = socketio.server.manager.rooms.get(
                            "/", {}
                        ).get(room_name)
                        if has_subscribers:
                            count = len(has_subscribers)
                            print(
                                f"[socketio] emitted to {room_name}:{count} subscribers"
                            )
                except Exception as e:
                    print(f"[socketio] error emitting measurement: {e}")

    resp = Response()
    resp.status_code = 200
    return resp


def process_generic_measurement(data: bytes) -> Response:
    """Process generic protobuf encoded measurement

    New generic measurement processing. Decodes and inserts into the database
    and returns a appropriate response code.

    Args
        data: Encoded measurement message

    Returns:
        Flask response with status code and protobuf encoded response.
    """

    log_upload_payload("generic", data)

    try:
        meas = parse_sensor_measurement(data)
    except Exception as e:
        upload_logger.warning("upload generic decode failed: %s", e)
        resp = Response()
        resp.status_code = 400
        resp.data = f"Error parsing sensor measurements: {e}"
        return resp

    log_upload_decoded("generic", meas)

    return process_generic_measurement_json(meas["measurements"])


def process_measurement(data: bytes):
    """Process protobuf encoded measurement

    The byte string gets decoded through protobuf and inserted into the
    associated table. Upon successful insertion, a 200 response is sent back. On
    failure when the server does not know how to handle a measurement type, a
    501 response is sent. Both cases have serialized response messages sent
    back. If the data cannot be decoded, a 400 response is sent with the error
    message.

    Args
        data: Encoded measurement message

    Returns:
        Flask response with status code and protobuf encoded response.
    """

    log_upload_payload("measurement", data)

    # decode binary protobuf data
    try:
        meas = decode_measurement(data, raw=False)
    except Exception as e:
        resp = Response()
        resp.status_code = 400
        resp.data = f"Error decoding measurement: {e}"
        return resp

    return process_measurement_dict(meas)


def process_measurement_json(data: dict):
    """Process json measurement

    Args:
        data: Json measurement

    Returns:
        Flask response with status code and protobuf encoded response.
    """

    return process_measurement_dict(data)


def _is_number(value) -> bool:
    # bool is a subclass of int, but True is not a reading
    return isinstance(value, (int, float)) and not isinstance(value, bool)


def _is_timestamp(value) -> bool:
    if not _is_number(value):
        return False
    try:
        datetime.fromtimestamp(value)
    except (OverflowError, OSError, ValueError):
        return False
    return True


def find_bad_measurement_field(meas) -> str | None:
    """Find the first missing or non number field of a measurement

    Unknown measurement types are not checked, they are skipped as before.

    Args:
        meas: Decoded measurement

    Returns:
        Name of the bad field, such as "ts" or "data.humidity", or None if the
        measurement can be saved.
    """
    if not isinstance(meas, dict) or not isinstance(meas.get("type"), str):
        return "type"

    fields = MEASUREMENT_FIELDS.get(meas["type"])
    if fields is None:
        return None

    if not _is_number(meas.get("cellId")):
        return "cellId"
    if not _is_timestamp(meas.get("ts")):
        return "ts"
    if meas["type"] == "power" and not _is_number(meas.get("loggerId")):
        return "loggerId"

    data = meas.get("data")
    if not isinstance(data, dict):
        return "data"
    for field in fields:
        if not _is_number(data.get(field)):
            return f"data.{field}"

    return None


def process_measurement_dict(meas: dict):
    log_upload_decoded("measurement", meas)

    bad_field = find_bad_measurement_field(meas)
    if bad_field is not None:
        resp = Response()
        resp.status_code = 400
        resp.data = f"Error processing measurement: missing or invalid {bad_field}"
        return resp

    obj_list = []

    # power measurement
    if meas["type"] == "power":
        obj = PowerData.add_protobuf_power_data(
            meas["loggerId"],
            meas["cellId"],
            datetime.fromtimestamp(meas["ts"]),
            meas["data"]["voltage"],
            meas["data"]["current"],
        )

        obj_list.append(obj)

    # teros12 measurement
    elif meas["type"] == "teros12":
        obj = TEROSData.add_protobuf_teros_data(
            meas["cellId"],
            datetime.fromtimestamp(meas["ts"]),
            meas["data"]["vwcAdj"],
            meas["data"]["vwcRaw"],
            meas["data"]["temp"],
            meas["data"]["ec"],
            None,
        )

        obj_list.append(obj)

    elif meas["type"] == "phytos31":
        obj1 = Sensor.add_data(meas_name="voltage", meas_unit="V", meas_dict=meas)

        obj_list.append(obj1)

        obj2 = Sensor.add_data(meas_name="leafWetness", meas_unit="?", meas_dict=meas)

        obj_list.append(obj2)

    elif meas["type"] == "bme280":
        pressure_obj = Sensor.add_data(
            meas_name="pressure", meas_unit="hPa", meas_dict=meas
        )
        obj_list.append(pressure_obj)

        temperature_obj = Sensor.add_data(
            meas_name="temperature", meas_unit="C", meas_dict=meas
        )
        obj_list.append(temperature_obj)

        humidity_obj = Sensor.add_data(
            meas_name="humidity", meas_unit="%", meas_dict=meas
        )
        obj_list.append(humidity_obj)

    elif meas["type"] == "teros21":
        obj = Sensor.add_data(meas_name="matricPot", meas_unit="kPa", meas_dict=meas)

        obj_list.append(obj)

        obj = Sensor.add_data(meas_name="temp", meas_unit="C", meas_dict=meas)

        obj_list.append(obj)
    elif meas["type"] == "co2":
        obj = Sensor.add_data(meas_name="CO2", meas_unit="PPM", meas_dict=meas)

        obj_list.append(obj)

        obj = Sensor.add_data(meas_name="state", meas_unit="Boolean", meas_dict=meas)

        obj_list.append(obj)

        obj = Sensor.add_data(
            meas_name="Photoresistivity", meas_unit="Ohms", meas_dict=meas
        )

    elif meas["type"] == "pcap02":
        obj = Sensor.add_data(
            meas_name="Capacitance", meas_unit="Farads", meas_dict=meas
        )
        obj_list.append(obj)

    # sen0257 water pressure measurement
    elif meas["type"] == "sen0257":
        pressure_obj = Sensor.add_data(
            meas_name="pressure", meas_unit="kPa", meas_dict=meas
        )

        obj_list.append(pressure_obj)

        voltage_obj = Sensor.add_data(
            meas_name="voltage", meas_unit="V", meas_dict=meas
        )

        obj_list.append(voltage_obj)

    # sen0308 soil humidity measurement
    elif meas["type"] == "sen0308":
        voltage_obj = Sensor.add_data(
            meas_name="voltage", meas_unit="V", meas_dict=meas
        )

        obj_list.append(voltage_obj)

        humidity_obj = Sensor.add_data(
            meas_name="humidity", meas_unit="%", meas_dict=meas
        )

        obj_list.append(humidity_obj)

    # yfs210c water flow measurement
    elif meas["type"] == "yfs210c":
        flow_obj = Sensor.add_data(meas_name="flow", meas_unit="L/Min", meas_dict=meas)

        obj_list.append(flow_obj)

    elif meas["type"] == "D10":
        flow_obj = Sensor.add_data(meas_name="flow", meas_unit="G/Min", meas_dict=meas)

        obj_list.append(flow_obj)

    resp = Response()
    resp.content_type = "application/octet-stream"
    if None in obj_list:
        resp.status_code = 501
        resp.data = encode_response(False)
    else:
        resp.status_code = 200
        resp.data = encode_response(True)

        cell_id = meas.get("cellId")
        if cell_id:
            try:
                measurement_data = {
                    "type": meas.get("type", "unknown"),
                    "cellId": cell_id,
                    "loggerId": meas.get("loggerId"),
                    "timestamp": meas.get("ts"),
                    "data": meas.get("data", {}),
                    "obj_count": len([obj for obj in obj_list if obj is not None]),
                }
                room_name = f"cell_{cell_id}"

                socketio.emit("measurement_received", measurement_data, room=room_name)

                if DEBUG_SOCKETIO:
                    has_subscribers = socketio.server.manager.rooms.get("/", {}).get(
                        room_name
                    )
                    if has_subscribers:
                        count = len(has_subscribers)
                        print(f"[socketio] emitted to {room_name}: {count} subscribers")
            except Exception as e:
                print(f"[socketio] error emitting measurement: {e}")

    return resp
