"""Tests for POST /api/proto/decode."""

import base64

import pytest
from ents.proto import encode_power_measurement
from ents.proto.sensor import format_sensor_measurement
from ents.proto.sensor_pb2 import SensorType
from ents.proto.soil_power_sensor_pb2 import Measurement
from flask import Flask
from flask_restful import Api

from api.resources.proto_decode import ProtoDecode, decode_proto_payload


@pytest.fixture()
def proto_client():
    app = Flask(__name__)
    api = Api(app, prefix="/api")
    api.add_resource(ProtoDecode, "/proto/decode")
    return app.test_client()


def _sample_v2_bytes() -> bytes:
    return format_sensor_measurement(
        [
            {
                "type": SensorType.POWER_VOLTAGE,
                "meta": {"cellId": 12, "loggerId": 3, "ts": 1705176162},
                "decimal": 3.31,
            },
            {
                "type": SensorType.POWER_CURRENT,
                "meta": {"cellId": 12, "loggerId": 3, "ts": 1705176162},
                "decimal": 125.5,
            },
        ]
    )


def _sample_v1_bme280_bytes() -> bytes:
    meas = Measurement()
    meas.meta.cell_id = 5
    meas.meta.logger_id = 2
    meas.meta.ts = 1705176162
    meas.bme280.pressure = 10132
    meas.bme280.temperature = 2345
    meas.bme280.humidity = 45600
    return meas.SerializeToString()


def test_decode_v2_hex_and_docker_log_line():
    raw_hex = _sample_v2_bytes().hex()
    log_line = f"2026-01-01 INFO api.uploads: upload generic payload={raw_hex}"

    res = decode_proto_payload(log_line, encoding="hex", message_type="auto")
    assert res["messageType"] == "measurement_v2"
    assert res["byteLength"] == len(_sample_v2_bytes())
    measurements = res["decoded"]["measurements"]
    assert len(measurements) == 2
    assert measurements[0]["name"] == "Voltage"
    assert measurements[0]["unit"] == "mV"
    assert measurements[0]["meta"]["cellId"] == 12


def test_decode_v2_base64():
    b64 = base64.b64encode(_sample_v2_bytes()).decode("ascii")
    res = decode_proto_payload(b64, encoding="base64", message_type="measurement_v2")
    assert res["messageType"] == "measurement_v2"
    assert len(res["decoded"]["measurements"]) == 2


def test_decode_v1_power_and_bme280():
    power_bytes = encode_power_measurement(1705176162, 4, 9, 3.25, 10.5)
    spaced_hex = " ".join(f"0x{b:02x}" for b in power_bytes)
    res_power = decode_proto_payload(spaced_hex, encoding="hex", message_type="auto")
    assert res_power["messageType"] == "measurement_v1"
    assert res_power["decoded"]["type"] == "power"
    assert res_power["decoded"]["cellId"] == 4
    assert res_power["decoded"]["loggerId"] == 9
    assert res_power["decoded"]["data_type"]["voltage"] == "float"

    bme_hex = _sample_v1_bme280_bytes().hex()
    adjusted = decode_proto_payload(
        bme_hex, encoding="hex", message_type="measurement_v1"
    )
    assert adjusted["decoded"]["data"]["pressure"] == pytest.approx(1013.2)


def test_decode_endpoint_http_responses(proto_client):
    res = proto_client.post(
        "/api/proto/decode",
        json={
            "payload": _sample_v2_bytes().hex(),
            "encoding": "hex",
            "message_type": "auto",
        },
    )
    assert res.status_code == 200
    assert res.get_json()["messageType"] == "measurement_v2"

    bad_hex = proto_client.post(
        "/api/proto/decode",
        json={"payload": "zzzz", "encoding": "hex"},
    )
    assert bad_hex.status_code == 400
    assert "error" in bad_hex.get_json()

    bad_type = proto_client.post(
        "/api/proto/decode",
        json={"payload": "0a00", "message_type": "unknown"},
    )
    assert bad_type.status_code == 400

    non_dict = proto_client.post(
        "/api/proto/decode",
        json=["not", "a", "dict"],
    )
    assert non_dict.status_code == 400
    assert "JSON object" in non_dict.get_json()["error"]


def test_decode_rejects_truncated_log_payload():
    raw_hex = _sample_v2_bytes().hex()
    truncated_log = f"upload generic payload={raw_hex}... (600 bytes total)"
    with pytest.raises(ValueError, match="truncated"):
        decode_proto_payload(truncated_log, encoding="hex", message_type="auto")


def test_decode_rejects_ambiguous_auto_payload():
    combined_hex = (
        encode_power_measurement(1705176162, 4, 9, 3.25, 10.5) + _sample_v2_bytes()
    ).hex()
    with pytest.raises(ValueError, match="Ambiguous"):
        decode_proto_payload(combined_hex, encoding="hex", message_type="auto")

    assert (
        decode_proto_payload(
            combined_hex, encoding="hex", message_type="measurement_v1"
        )["messageType"]
        == "measurement_v1"
    )
    assert (
        decode_proto_payload(
            combined_hex, encoding="hex", message_type="measurement_v2"
        )["messageType"]
        == "measurement_v2"
    )
