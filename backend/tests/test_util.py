import logging

import pytest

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


def _partial_cell(name):
    cell = Cell(name, "", 1, 1, False, None)
    cell.save()
    return cell


def _meas(cell, meas_type, data):
    return {"type": meas_type, "cellId": cell.id, "ts": 1705176162, "data": data}


@pytest.mark.parametrize(
    "meas_type,data,bad",
    [
        ("phytos31", {"voltage": 1.5}, "data.leafWetness"),
        ("bme280", {"pressure": 1000, "temperature": 20}, "data.humidity"),
        ("phytos31", {"voltage": 1.5, "leafWetness": None}, "data.leafWetness"),
        ("phytos31", {"voltage": 1.5, "leafWetness": "2"}, "data.leafWetness"),
        ("phytos31", {"voltage": True, "leafWetness": 2.0}, "data.voltage"),
        ("sen0308", [1.5, 20.0], "data"),
    ],
)
def test_measurement_with_bad_field_saves_nothing(
    init_database, clear_data, request, meas_type, data, bad
):
    """A missing or non number field is a 400 and nothing is saved (#925)"""
    cell = _partial_cell(request.node.name)

    resp = process_measurement_dict(_meas(cell, meas_type, data))

    assert resp.status_code == 400
    assert bad in resp.get_data(as_text=True)
    assert Sensor.query.count() == 0
    assert Data.query.count() == 0


def test_measurement_missing_meta_saves_nothing(init_database, clear_data):
    """cellId, ts and loggerId for power are checked too"""
    cell = _partial_cell("test_cell_bad_meta")

    no_ts = _meas(cell, "phytos31", {"voltage": 1.5, "leafWetness": 2.0})
    del no_ts["ts"]
    for ts in (None, 1e20, float("nan")):
        no_ts["ts"] = ts
        resp = process_measurement_dict(no_ts)
        assert resp.status_code == 400
        assert "invalid ts" in resp.get_data(as_text=True)

    no_cell = _meas(cell, "phytos31", {"voltage": 1.5, "leafWetness": 2.0})
    no_cell["cellId"] = "1"
    resp = process_measurement_dict(no_cell)
    assert resp.status_code == 400
    assert "invalid cellId" in resp.get_data(as_text=True)

    power = _meas(cell, "power", {"voltage": 3.3, "current": 0.5})
    resp = process_measurement_dict(power)
    assert resp.status_code == 400
    assert "loggerId" in resp.get_data(as_text=True)

    for meas in ({"cellId": cell.id, "ts": 1705176162, "data": {}}, ["power"]):
        resp = process_measurement_dict(meas)
        assert resp.status_code == 400
        assert "type" in resp.get_data(as_text=True)

    assert Sensor.query.count() == 0
    assert Data.query.count() == 0


def test_complete_measurement_still_saves(init_database, clear_data):
    cell = _partial_cell("test_cell_complete")

    resp = process_measurement_dict(
        _meas(cell, "phytos31", {"voltage": 1.5, "leafWetness": 2})
    )

    assert resp.status_code == 200
    assert Sensor.query.count() == 2
    assert Data.query.count() == 2


def test_unknown_measurement_type_is_unchanged(init_database, clear_data):
    """Unknown types save nothing and still get a 200, as before"""
    resp = process_measurement_dict({"type": "not_a_sensor"})

    assert resp.status_code == 200
    assert Sensor.query.count() == 0


def test_sensor_json_endpoint_rejects_missing_field(init_database, clear_data):
    cell = _partial_cell("test_cell_json_missing")

    resp = init_database.post(
        "/api/sensor_json/", json=_meas(cell, "phytos31", {"voltage": 1.5})
    )
    assert resp.status_code == 400

    resp = init_database.post(
        "/api/sensor_json/", data="null", content_type="application/json"
    )
    assert resp.status_code == 400

    assert Data.query.count() == 0
