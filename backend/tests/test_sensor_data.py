import base64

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
