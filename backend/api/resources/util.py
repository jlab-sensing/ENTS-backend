"""Utility functions for interacting with the database

author: John Madden <jmadden173@pm.me>
"""

import logging
import os
from datetime import datetime

from flask import Response
from ents.proto import encode_response, decode_measurement
from ents.proto.sensor import parse_sensor_measurement
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm.exc import ObjectDeletedError


from ..models.power_data import PowerData
from ..models.teros_data import TEROSData
from ..models.sensor import Sensor
from .. import db, socketio

DEBUG_SOCKETIO = os.getenv("DEBUG_SOCKETIO", "False").lower() == "true"

upload_logger = logging.getLogger("api.uploads")

# Payloads are tiny (LoRa frames), but a binary POST can be any size
MAX_LOGGED_PAYLOAD_BYTES = 512

# Largest value that fits in a 32 bit integer column
MAX_INT_VAL = 2**31 - 1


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


def get_generic_value(m: dict) -> int | float:
    """Get the value of a generic measurement

    Args:
        m: Single measurement in protojson format

    Returns:
        The measured value.

    Raises:
        ValueError: If the measurement cannot be saved.
    """
    for field in ("cellId", "ts"):
        # protojson leaves out fields that are 0
        if field not in m["meta"]:
            raise ValueError(f"missing {field}")
    if m["meta"]["cellId"] > MAX_INT_VAL:
        raise ValueError(f"cell {m['meta']['cellId']} not found")

    if "unsignedInt" in m:
        value = m["unsignedInt"]
    elif "signedInt" in m:
        value = m["signedInt"]
    elif "decimal" in m:
        value = m["decimal"]
    else:
        raise ValueError("no value")

    # protojson formats NaN and infinity as strings
    if isinstance(value, str):
        raise ValueError(f"value is {value}")
    if isinstance(value, int) and value > MAX_INT_VAL:
        raise ValueError(f"value {value} is too large")

    return value


def process_generic_measurement_json(meas: list[dict]) -> Response:
    """Process generic measurements

    New generic measurement processing. Takes the measurements of an upload and
    inserts them into the database and returns an appropriate response code.

    Measurements that cannot be saved are skipped and logged, and the response
    is a 400. The others are still saved, since the node has already removed the
    whole upload from its memory.

    Args:
        meas: List of measurement dictionaries in protojson format

    Returns:
        Flask response with status code and an error message if measurements
        were skipped.
    """

    errors = []

    for m in meas:
        try:
            value = get_generic_value(m)
        except ValueError as e:
            errors.append(f"{m['type']}: {e}")
            continue

        # format a compatible dict
        meas_dict = {
            "type": m["type"],
            "loggerId": m["meta"].get("loggerId"),
            "cellId": m["meta"]["cellId"],
            "ts": m["meta"]["ts"],
            "data": {
                m["name"]: value,
            },
            "data_type": {
                m["name"]: type(value),
            },
        }

        try:
            obj = Sensor.add_data(m["name"], m["unit"], meas_dict=meas_dict)
        except (IntegrityError, ObjectDeletedError):
            # the cell was deleted while the reading was being saved
            db.session.rollback()
            obj = None
        if not obj:
            errors.append(f"{m['type']}: cell {meas_dict['cellId']} not found")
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
    if errors:
        upload_logger.warning("upload generic skipped: %s", "; ".join(errors))
        resp.status_code = 400
        # only the first error, to keep the response small for the nodes
        resp.data = f"Skipped {len(errors)} of {len(meas)} measurements. {errors[0]}"
    else:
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


def process_measurement_dict(meas: dict):
    log_upload_decoded("measurement", meas)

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
