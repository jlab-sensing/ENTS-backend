import base64
import logging

import pytest

from ents.proto.soil_power_sensor_pb2 import Measurement


def missing_data_measurement() -> bytes:
    """Encodes a Measurement that has metadata but no measurement data."""

    meas = Measurement()
    meas.meta.cell_id = 1
    meas.meta.logger_id = 1
    meas.meta.ts = 1705176162
    return meas.SerializeToString()


def test_upload_binary_missing_data(init_database):
    """Binary upload without measurement data returns 400 instead of 500."""

    resp = init_database.post(
        "/api/sensor/",
        data=missing_data_measurement(),
        headers={"Content-Type": "application/octet-stream"},
    )

    assert resp.status_code == 400
    assert b"Measurement missing data" in resp.data


def test_upload_binary_garbage(init_database):
    """Binary upload that is not a valid protobuf message returns 400."""

    resp = init_database.post(
        "/api/sensor/",
        data=b"\xff\xff\xff\xff",
        headers={"Content-Type": "application/octet-stream"},
    )

    assert resp.status_code == 400


def test_upload_ttn_missing_data(init_database):
    """TTN uplink (f_port 1) without measurement data returns 400."""

    uplink = {
        "uplink_message": {
            "f_port": 1,
            "frm_payload": base64.b64encode(missing_data_measurement()).decode(),
        }
    }

    resp = init_database.post("/api/sensor/", json=uplink)

    assert resp.status_code == 400
    assert b"Measurement missing data" in resp.data


def test_upload_ttn_invalid_base64(init_database):
    """TTN uplink with a payload that is not valid base64 returns 400."""

    uplink = {
        "uplink_message": {
            "f_port": 1,
            "frm_payload": "AAAA!",
        }
    }

    resp = init_database.post("/api/sensor/", json=uplink)

    assert resp.status_code == 400
    assert b"Error decoding payload" in resp.data


def test_upload_ttn_generic_invalid_base64(init_database):
    """TTN generic uplink (f_port 2) with invalid base64 returns 400."""

    uplink = {
        "uplink_message": {
            "f_port": 2,
            "frm_payload": "AAAA!",
        }
    }

    resp = init_database.post("/api/sensor/", json=uplink)

    assert resp.status_code == 400
    assert b"Error decoding payload" in resp.data


def upload_warnings(caplog) -> list:
    """Messages of the warnings logged for uploads."""

    return [
        r.getMessage()
        for r in caplog.records
        if r.name == "api.uploads" and r.levelno == logging.WARNING
    ]


def test_upload_binary_decode_error_logged(init_database, caplog):
    """Request from issue #365 returns 400 and logs the decode error."""

    resp = init_database.post(
        "/api/sensor/",
        data=b"test",
        headers={"Content-Type": "application/octet-stream"},
    )

    assert resp.status_code == 400
    assert b"Error decoding measurement" in resp.data
    (warning,) = upload_warnings(caplog)
    assert "upload measurement decode failed" in warning
    assert "payload length: 4" in warning


@pytest.mark.parametrize("content_type", ["text/plain", None])
def test_upload_invalid_content_type(init_database, caplog, content_type):
    """Unexpected or missing Content-Type returns 400 and is logged."""

    resp = init_database.post(
        "/api/sensor/",
        data=b"test",
        content_type=content_type,
        headers={"Authorization": "Bearer secret"},
    )

    assert resp.status_code == 400
    assert b"Invalid Content-Type" in resp.data
    assert resp.mimetype == "text/plain"
    (warning,) = upload_warnings(caplog)
    assert f"Content-Type: {content_type or ''!r}, payload length: 4" in warning
    assert "secret" not in caplog.text


def test_upload_binary_content_type_parameters(init_database):
    """Parameters in the Content-Type of a binary upload are ignored."""

    resp = init_database.post(
        "/api/sensor/",
        data=missing_data_measurement(),
        headers={"Content-Type": "application/octet-stream; charset=binary"},
    )

    assert resp.status_code == 400
    assert b"Measurement missing data" in resp.data


def test_upload_json_content_type_parameters(init_database):
    """Parameters in the Content-Type of a TTN uplink are ignored."""

    resp = init_database.post(
        "/api/sensor/",
        data='{"uplink_message": {"f_port": 202}}',
        headers={"Content-Type": "application/json; charset=utf-8"},
    )

    assert resp.status_code == 200
    assert b"Ignoring timesync request." in resp.data


@pytest.mark.parametrize("f_port", [1, 2])
@pytest.mark.parametrize(
    "payload", [{}, {"frm_payload": None}, {"frm_payload": ""}, {"frm_payload": 5}]
)
def test_upload_ttn_missing_payload(init_database, caplog, f_port, payload):
    """TTN uplink without a usable frm_payload returns 400 and is logged."""

    uplink = {"uplink_message": {"f_port": f_port, **payload}}

    resp = init_database.post("/api/sensor/", json=uplink)

    assert resp.status_code == 400
    assert b"Missing or invalid frm_payload" in resp.data
    (warning,) = upload_warnings(caplog)
    assert "upload ttn rejected: Missing or invalid frm_payload" in warning


@pytest.mark.parametrize(
    "f_port,message",
    [(1, b"Error decoding measurement"), (2, b"Error parsing sensor measurements")],
)
def test_upload_ttn_undecodable_payload(init_database, f_port, message):
    """The f_port selects which decoder handles the payload."""

    payload = base64.b64encode(b"\xff\xff\xff\xff").decode()
    uplink = {"uplink_message": {"f_port": f_port, "frm_payload": payload}}

    resp = init_database.post("/api/sensor/", json=uplink)

    assert resp.status_code == 400
    assert message in resp.data


@pytest.mark.parametrize("f_port", [1, 2])
def test_upload_ttn_invalid_base64_logged(init_database, caplog, f_port):
    """TTN uplink with invalid base64 is logged."""

    uplink = {"uplink_message": {"f_port": f_port, "frm_payload": "AAAA!"}}

    resp = init_database.post("/api/sensor/", json=uplink)

    assert resp.status_code == 400
    (warning,) = upload_warnings(caplog)
    assert "upload ttn rejected: Error decoding payload" in warning
    assert "payload length: 5" in warning


@pytest.mark.parametrize(
    "body",
    [
        "",
        "{bad",
        "null",
        "[]",
        "5",
        '"uplink_message"',
        '{"uplink_message": null}',
        '{"uplink_message": "f_port"}',
    ],
)
def test_upload_ttn_not_an_object(init_database, caplog, body):
    """Invalid JSON, or a body or uplink_message that is not an object, returns 400."""

    resp = init_database.post(
        "/api/sensor/", data=body, headers={"Content-Type": "application/json"}
    )

    assert resp.status_code == 400
    assert b"must be a JSON object" in resp.data
    (warning,) = upload_warnings(caplog)
    assert "must be a JSON object" in warning


@pytest.mark.parametrize("f_port", [True, 1.0, 2.0])
def test_upload_ttn_non_integer_f_port(init_database, f_port):
    """Only integer ports are decoded."""

    uplink = {"uplink_message": {"f_port": f_port, "frm_payload": "AAAA"}}

    resp = init_database.post("/api/sensor/", json=uplink)

    assert resp.status_code == 404
    assert b"f_port not recognized." in resp.data


def test_upload_ttn_without_uplink_message(init_database):
    """Other TTN messages, such as join accepts, are still accepted."""

    resp = init_database.post("/api/sensor/", json={"join_accept": {}})

    assert resp.status_code == 200
    assert b"Missing uplink_message or f_port." in resp.data
