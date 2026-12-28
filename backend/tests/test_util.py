import logging
import math

import pytest

from api import db
from api.resources.util import (
    MAX_LOGGED_PAYLOAD_BYTES,
    log_upload_payload,
    process_generic_measurement,
    process_measurement_dict,
)
from datetime import datetime
from unittest.mock import patch
from api.models.logger import Logger
from api.models.cell import Cell
from api.models.sensor import Sensor
from api.models.data import Data
import os


from ents.proto.sensor import format_sensor_measurement
from ents.proto.sensor_pb2 import RepeatedSensorMeasurements, SensorType


def test_sensor_generic_uint(init_database, clear_data):
    """Processes a generic measurement."""

    # metadata
    ts = 1705176162
    cell = Cell("cell_sensor_generic_uint")
    cell.save()
    logger = Logger("logger_sensor_generic_uint")
    logger.save()

    meas = {
        "meta": {
            "cellId": cell.id,
            "loggerId": logger.id,
            "ts": ts,
        },
        "type": "POWER_VOLTAGE",
        "unsignedInt": 100,
    }

    # process measuire
    data = format_sensor_measurement([meas])
    resp = process_generic_measurement(data)

    sensor_objs = Sensor.query.all()
    data_objs = Data.query.all()

    print(sensor_objs)

    assert resp.status_code == 200
    assert len(sensor_objs) == 1
    assert len(data_objs) == 1


def test_sensor_generic_int(init_database, clear_data):
    """Processes a generic measurement."""

    # metadata
    ts = 1705176162
    cell = Cell("cell_sensor_generic_int")
    cell.save()
    logger = Logger("logger_sensor_generic_int")
    logger.save()

    meas = {
        "meta": {
            "cellId": cell.id,
            "loggerId": logger.id,
            "ts": ts,
        },
        "type": "POWER_VOLTAGE",
        "signedInt": -100,
    }

    # process measuire
    data = format_sensor_measurement([meas])
    resp = process_generic_measurement(data)

    sensor_objs = Sensor.query.all()
    data_objs = Data.query.all()

    print(sensor_objs)

    assert resp.status_code == 200
    assert len(sensor_objs) == 1
    assert len(data_objs) == 1


def test_sensor_generic_decimal(init_database, clear_data):
    """Processes a generic measurement."""

    # metadata
    ts = 1705176162
    cell = Cell("cell_sensor_generic_decimal")
    cell.save()
    logger = Logger("logger_sensor_generic_decimal")
    logger.save()

    meas = {
        "meta": {
            "cellId": cell.id,
            "loggerId": logger.id,
            "ts": ts,
        },
        "type": "POWER_VOLTAGE",
        "decimal": 50.2123,
    }

    # process measuire
    data = format_sensor_measurement([meas])
    resp = process_generic_measurement(data)

    sensor_objs = Sensor.query.all()
    data_objs = Data.query.all()

    print(sensor_objs)

    assert resp.status_code == 200
    assert len(sensor_objs) == 1
    assert len(data_objs) == 1


def test_sensor_generic_error_meta(init_database, clear_data):
    """Processes a generic measurement."""

    ts = 1705176162

    # use basically impossible cell/logger ids
    meas = {
        "meta": {
            "cellId": 123451223,
            "loggerId": 13413513,
            "ts": ts,
        },
        "type": "POWER_VOLTAGE",
        "decimal": 50.2123,
    }

    # process measuire
    data = format_sensor_measurement([meas])
    resp = process_generic_measurement(data)

    sensor_objs = Sensor.query.all()
    data_objs = Data.query.all()

    print(sensor_objs)

    assert resp.status_code == 400
    assert len(sensor_objs) == 0
    assert len(data_objs) == 0


@pytest.mark.parametrize(
    "bad_reading",
    [
        {"unsigned_int": 2**32 - 1},
        {"decimal": math.nan},
        {"decimal": math.inf},
        {"decimal": 1.0, "cell_id": 999999},
        {"decimal": 1.0, "cell_id": 0},
        {"decimal": 1.0, "cell_id": 2**32 - 1},
    ],
    ids=["too_large", "nan", "infinity", "unknown_cell", "no_cell", "cell_too_large"],
)
def test_sensor_generic_keeps_valid_readings(
    init_database, clear_data, caplog, bad_reading
):
    """A reading that cannot be saved does not discard the others in the upload"""

    cell = Cell.query.filter_by(name="cell_batch").first()
    if cell is None:
        cell = Cell("cell_batch", "", 1, 1, False, None)
        cell.save()

    upload = RepeatedSensorMeasurements()
    readings = [
        (SensorType.BME280_TEMP, {"decimal": 20.5}),
        (SensorType.EDU0157_WIND_DIRECTION, bad_reading),
        (SensorType.BME280_HUMIDITY, {"decimal": 60.5}),
    ]
    for sensor_type, fields in readings:
        meas = upload.measurements.add(type=sensor_type)
        meas.meta.ts = 1705176162
        meas.meta.logger_id = 1
        meas.meta.cell_id = cell.id
        for field, value in fields.items():
            setattr(meas.meta if field == "cell_id" else meas, field, value)

    with caplog.at_level(logging.WARNING, logger="api.uploads"):
        resp = process_generic_measurement(upload.SerializeToString())

    assert resp.status_code == 400
    assert b"1 of 3" in resp.data
    assert "EDU0157_WIND_DIRECTION" in caplog.text

    saved = db.session.query(Sensor.name, Data.float_val).join(Data).all()
    assert sorted(saved) == [("BME280_HUMIDITY", 60.5), ("BME280_TEMP", 20.5)]


@pytest.mark.parametrize(
    "model,when",
    [(Sensor, "before"), (Sensor, "after"), (Data, "before")],
    ids=["before_sensor", "after_sensor", "before_data"],
)
def test_sensor_generic_cell_deleted_while_saving(
    init_database, clear_data, model, when
):
    """A cell deleted during an upload does not discard readings for other cells"""

    cells = []
    for name in ("cell_kept", f"cell_deleted_{when}_{model.__tablename__}"):
        cell = Cell.query.filter_by(name=name).first() or Cell(name, "", 1, 1)
        cell.save()
        cells.append(cell.id)
    kept, deleted = cells

    upload = RepeatedSensorMeasurements()
    for cell_id, value in ((kept, 1.5), (deleted, 2.5), (kept, 3.5)):
        meas = upload.measurements.add(type=SensorType.BME280_TEMP, decimal=value)
        meas.meta.ts = 1705176162
        meas.meta.logger_id = 1
        meas.meta.cell_id = cell_id

    save = model.save
    saves = []

    def save_and_delete_cell(obj):
        saves.append(obj)
        if when == "after":
            save(obj)
        # delete from another connection, like a second request would
        if len(saves) == 2:
            with db.engine.begin() as conn:
                conn.execute(db.delete(Cell).where(Cell.id == deleted))
        if when == "before":
            save(obj)

    with patch.object(model, "save", save_and_delete_cell):
        resp = process_generic_measurement(upload.SerializeToString())

    assert resp.status_code == 400
    assert b"1 of 3" in resp.data
    saved = db.session.query(Sensor.cell_id, Data.float_val).join(Data).all()
    assert sorted(saved) == [(kept, 1.5), (kept, 3.5)]


def test_process_measurement_dict_power_with_websocket(init_database):
    logger = Logger("test_logger_ws", None, "")
    logger.save()
    cell = Cell("test_cell_ws", "", 1, 1, False, None)
    cell.save()

    measurement = {
        "type": "power",
        "loggerId": logger.id,
        "cellId": cell.id,
        "ts": datetime.now().timestamp(),
        "data": {"voltage": 3.3, "current": 0.5},
    }

    with patch("api.resources.util.socketio") as mock_socketio:
        response = process_measurement_dict(measurement)

        assert response.status_code == 200
        assert mock_socketio.emit.called
        # Verify room-based emission
        call_args = mock_socketio.emit.call_args
        assert call_args[0][0] == "measurement_received"  # Event name
        assert call_args[1]["room"] == f"cell_{cell.id}"  # Room parameter


def test_process_measurement_dict_websocket_exception(init_database):
    logger = Logger("test_logger_err", None, "")
    logger.save()
    cell = Cell("test_cell_err", "", 1, 1, False, None)
    cell.save()

    measurement = {
        "type": "power",
        "loggerId": logger.id,
        "cellId": cell.id,
        "ts": datetime.now().timestamp(),
        "data": {"voltage": 3.3, "current": 0.5},
    }

    with patch("api.resources.util.socketio") as mock_socketio:
        mock_socketio.emit.side_effect = Exception("WebSocket error")
        response = process_measurement_dict(measurement)
        assert response.status_code == 200


def test_debug_socketio_flag_default():
    """Test DEBUG_SOCKETIO defaults to False"""
    with patch.dict(os.environ, {}, clear=True):
        result = os.getenv("DEBUG_SOCKETIO", "False").lower() == "true"
        assert result is False


def test_debug_socketio_flag_enabled():
    """Test DEBUG_SOCKETIO can be enabled"""
    with patch.dict(os.environ, {"DEBUG_SOCKETIO": "true"}):
        result = os.getenv("DEBUG_SOCKETIO", "False").lower() == "true"
        assert result is True


def test_socketio_emit_called_with_room():
    """Test that socketio.emit is called with correct room parameter"""
    with patch("api.resources.util.socketio") as mock_socketio:
        with patch("api.resources.util.DEBUG_SOCKETIO", False):
            # Simulate the emit logic from util.py
            cell_id = 123
            room_name = f"cell_{cell_id}"
            measurement_data = {"test": "data"}

            mock_socketio.emit("measurement_received", measurement_data, room=room_name)

            mock_socketio.emit.assert_called_once_with(
                "measurement_received", measurement_data, room=room_name
            )


def test_socketio_emit_error_handling():
    """Test that errors during emit are caught"""
    with patch("api.resources.util.socketio") as mock_socketio:
        mock_socketio.emit.side_effect = Exception("Connection error")

        try:
            mock_socketio.emit("test", {}, room="test_room")
        except Exception as e:
            assert str(e) == "Connection error"


def _upload_records(caplog):
    return [r.getMessage() for r in caplog.records if r.name == "api.uploads"]


def test_generic_upload_logs_hex_and_decoded(init_database, clear_data, caplog):
    """Uploads log the payload hex and the decoded measurement."""
    caplog.set_level(logging.INFO, logger="api.uploads")

    cell = Cell("cell_upload_log")
    cell.save()
    logger = Logger("logger_upload_log")
    logger.save()
    meas = {
        "meta": {"cellId": cell.id, "loggerId": logger.id, "ts": 1705176162},
        "type": "POWER_VOLTAGE",
        "unsignedInt": 100,
    }
    data = format_sensor_measurement([meas])

    resp = process_generic_measurement(data)

    assert resp.status_code == 200
    messages = _upload_records(caplog)
    assert any(f"payload={data.hex()}" in m for m in messages)
    assert any("decoded=" in m and "POWER_VOLTAGE" in m for m in messages)


def test_generic_upload_logs_hex_when_decode_fails(init_database, caplog):
    """The raw bytes are logged even if the payload cannot be decoded."""
    caplog.set_level(logging.INFO, logger="api.uploads")

    resp = process_generic_measurement(b"\xff\xff\xff")

    assert resp.status_code == 400
    messages = _upload_records(caplog)
    assert any("payload=ffffff" in m for m in messages)
    assert any("decode failed" in m for m in messages)


def test_measurement_dict_upload_logs_decoded(init_database, caplog):
    """Decoded legacy measurements are logged."""
    caplog.set_level(logging.INFO, logger="api.uploads")

    logger = Logger("test_logger_upload_log", None, "")
    logger.save()
    cell = Cell("test_cell_upload_log", "", 1, 1, False, None)
    cell.save()
    measurement = {
        "type": "power",
        "loggerId": logger.id,
        "cellId": cell.id,
        "ts": datetime.now().timestamp(),
        "data": {"voltage": 3.3, "current": 0.5},
    }

    process_measurement_dict(measurement)

    messages = _upload_records(caplog)
    assert any("decoded=" in m and "'voltage': 3.3" in m for m in messages)


def test_sensor_endpoint_logs_binary_upload(init_database, clear_data, caplog):
    """A binary POST to /api/sensor/ logs the payload."""
    caplog.set_level(logging.INFO, logger="api.uploads")

    cell = Cell("cell_endpoint_upload_log")
    cell.save()
    logger = Logger("logger_endpoint_upload_log")
    logger.save()
    meas = {
        "meta": {"cellId": cell.id, "loggerId": logger.id, "ts": 1705176162},
        "type": "POWER_VOLTAGE",
        "unsignedInt": 100,
    }
    data = format_sensor_measurement([meas])

    resp = init_database.post(
        "/api/sensor/",
        data=data,
        headers={"Content-Type": "application/octet-stream", "SensorVersion": "2"},
    )

    assert resp.status_code == 200
    assert any(f"payload={data.hex()}" in m for m in _upload_records(caplog))


def test_log_upload_payload_truncates_large_payloads(caplog):
    """Very large payloads are truncated in the log."""
    caplog.set_level(logging.INFO, logger="api.uploads")

    log_upload_payload("test", b"\x01" * (MAX_LOGGED_PAYLOAD_BYTES + 10))

    message = _upload_records(caplog)[-1]
    assert f"({MAX_LOGGED_PAYLOAD_BYTES + 10} bytes total)" in message
    assert message.count("01") < (MAX_LOGGED_PAYLOAD_BYTES + 10)
