import json
import math
import socket
import threading
import time
from datetime import datetime, timedelta
from http.server import BaseHTTPRequestHandler, HTTPServer

import pytest
import requests
from ents.proto.sensor import format_sensor_measurement

from api.models import db
from api.models.alert import ALERT_COOLDOWN, Alert
from api.models.cell import Cell
from api.models.data import Data
from api.models.logger import Logger
from api.models.sensor import Sensor
from api.models.user import User
from api.utils import alerts

TS = datetime(2026, 1, 1, 12)
URL = "https://example.com/hook"
OWNER = {"X-API-Key": "alerts-owner-key"}
OTHER = {"X-API-Key": "alerts-other-key"}
RealThread = threading.Thread


class InlineThread:
    """Runs the target right away so tests do not have to wait for it"""

    def __init__(self, target, args, daemon):
        self.run = lambda: target(*args)

    def start(self):
        self.run()


@pytest.fixture(scope="module")
def ids(init_database):
    for headers, email in ((OWNER, "owner@x.com"), (OTHER, "other@x.com")):
        user = User(first_name="A", last_name="B", email=email, password="")
        user.api_key = headers["X-API-Key"]
        user.save()
    cell = Cell("alerts_cell")
    cell.save()
    logger = Logger("alerts_logger")
    logger.save()
    Sensor(
        cell_id=cell.id,
        name="bme280",
        measurement="temperature",
        data_type="float",
        unit="C",
    ).save()
    owner = User.get_user_by_email("owner@x.com")
    return {"cell": cell.id, "logger": logger.id, "owner": owner.id}


@pytest.fixture
def sent(monkeypatch):
    """Payloads of the alerts sent during a test"""
    payloads = []
    monkeypatch.setattr(alerts.threading, "Thread", InlineThread)
    monkeypatch.setattr(alerts, "send_alert", lambda url, p: payloads.append(p))
    yield payloads
    db.session.rollback()
    Alert.query.delete()
    db.session.commit()


@pytest.fixture
def public_url(monkeypatch):
    """Resolve every host to a public address without using the network"""
    monkeypatch.setattr(
        alerts.socket, "getaddrinfo", lambda *_: [(0, 0, 0, "", ("8.8.8.8", 443))]
    )


def add_alert(ids, sensor="bme280", measurement="temperature", **kwargs):
    args = {"condition": "above", "threshold": 30, "url": URL, **kwargs}
    alert = Alert(
        user_id=ids["owner"],
        cell_id=ids["cell"],
        sensor=sensor,
        measurement=measurement,
        **args,
    )
    alert.save()
    return alert


def read(ids, value, minutes=0):
    alerts.check_alerts(
        ids["cell"], "bme280", {"temperature": value}, TS + timedelta(minutes=minutes)
    )


def body(ids, **kwargs):
    return {
        "cell_id": ids["cell"],
        "sensor": "bme280",
        "measurement": "temperature",
        "condition": "above",
        "threshold": 30,
        "url": URL,
        **kwargs,
    }


# --- when an alert fires ---


def test_fires_once_until_value_recovers(ids, sent):
    add_alert(ids)
    for minutes, value in ((0, 20), (20, 31), (40, 35), (60, 25), (80, 32)):
        read(ids, value, minutes)
    assert [p["value"] for p in sent] == [31, 32]


def test_below(ids, sent):
    add_alert(ids, condition="below")
    for minutes, value in ((0, 35), (20, 30), (40, 29)):
        read(ids, value, minutes)
    assert [p["value"] for p in sent] == [29]


def test_first_reading_past_threshold_fires(ids, sent):
    alert_id = add_alert(ids).id
    read(ids, 31)
    assert sent == [
        {
            "type": "alert_triggered",
            "alertId": alert_id,
            "cellId": ids["cell"],
            "sensor": "bme280",
            "measurement": "temperature",
            "condition": "above",
            "threshold": 30,
            "value": 31,
            "timestamp": TS.timestamp(),
        }
    ]


def test_cooldown_delays_but_does_not_lose_a_crossing(ids, sent):
    add_alert(ids)
    cooldown = ALERT_COOLDOWN.total_seconds() / 60
    read(ids, 31, 0)
    read(ids, 29, 1)
    read(ids, 32, 2)
    assert [p["value"] for p in sent] == [31]
    read(ids, 33, cooldown)
    assert [p["value"] for p in sent] == [31, 33]


def test_late_reading_is_ignored(ids, sent):
    add_alert(ids)
    read(ids, 31, 60)
    read(ids, 20, 30)
    read(ids, 32, 90)
    assert [p["value"] for p in sent] == [31]


def test_reading_from_the_future_does_not_block_later_ones(ids, sent):
    add_alert(ids)
    alerts.check_alerts(
        ids["cell"],
        "bme280",
        {"temperature": 31},
        datetime.now() + timedelta(days=365),
    )
    assert sent == []
    read(ids, 32)
    assert [p["value"] for p in sent] == [32]


@pytest.mark.parametrize("value", [None, "31", True, math.nan, math.inf])
def test_value_that_is_not_a_number_is_ignored(ids, sent, value):
    add_alert(ids)
    read(ids, value)
    assert sent == []


def test_disabled_alert_does_not_fire(ids, sent):
    add_alert(ids, enabled=False)
    read(ids, 31)
    assert sent == []


def test_two_uploads_at_once_fire_once(ids, sent, init_database):
    alert_id = add_alert(ids).id
    app = init_database.application
    real_thread = threading._start_new_thread
    start = threading.Barrier(8)
    done = threading.Semaphore(0)

    def upload():
        try:
            with app.app_context():
                start.wait(timeout=10)
                read(ids, 31)
        finally:
            done.release()

    for _ in range(8):
        real_thread(upload, ())
    for _ in range(8):
        assert done.acquire(timeout=20)
    assert [p["alertId"] for p in sent] == [alert_id]


# --- uploads ---


def test_generic_upload(ids, sent, init_database):
    add_alert(ids, "POWER_VOLTAGE", "Voltage", threshold=50)
    meta = {"cellId": ids["cell"], "loggerId": ids["logger"], "ts": 1705176162}
    data = format_sensor_measurement(
        [{"meta": meta, "type": "POWER_VOLTAGE", "decimal": 100.0}]
    )
    resp = init_database.post(
        "/api/sensor/",
        data=data,
        headers={"Content-Type": "application/octet-stream", "SensorVersion": "2"},
    )
    assert resp.status_code == 200
    # an alert has to match the names the measurement is saved under
    saved = Sensor.query.filter(Sensor.name != "bme280").one()
    assert (saved.name, saved.measurement) == ("POWER_VOLTAGE", "Voltage")
    assert [p["value"] for p in sent] == [100]


@pytest.mark.parametrize(
    "sensor, measurement, threshold, data, value",
    [
        ("power", "voltage", 400, {"voltage": 0.5, "current": 1e-5}, 500),
        ("power", "current", 5, {"voltage": 0.5, "current": 1e-5}, 10),
        (
            "teros12",
            "vwc",
            30,
            {"vwcAdj": 0.4, "vwcRaw": 2000, "temp": 20, "ec": 1},
            40,
        ),
        (
            "bme280",
            "temperature",
            30,
            {"pressure": 1.0, "temperature": 31.0, "humidity": 1.0},
            31,
        ),
    ],
)
def test_json_upload(
    ids, sent, init_database, sensor, measurement, threshold, data, value
):
    add_alert(ids, sensor, measurement, threshold=threshold)
    resp = init_database.post(
        "/api/sensor_json/",
        json={
            "type": sensor,
            "cellId": ids["cell"],
            "loggerId": ids["logger"],
            "ts": 1705176162,
            "data": data,
        },
    )
    assert resp.status_code == 200
    assert [p["value"] for p in sent] == [pytest.approx(value)]


def test_power_and_teros_endpoints(ids, sent, init_database):
    add_alert(ids, "power", "voltage", threshold=400)
    add_alert(ids, "teros12", "vwc", threshold=30)
    common = {"cell": "alerts_cell", "ts": 1705176162}
    power = {**common, "type": "power", "logger": "alerts_logger", "v": 0.5, "i": 0.1}
    teros = {
        **common,
        "type": "teros12",
        "vwc": 40,
        "raw_vwc": 2000,
        "temp": 20,
        "ec": 1,
    }
    assert init_database.post("/api/power/", json=power).status_code == 200
    assert init_database.post("/api/teros/", json=teros).status_code == 200
    assert [p["value"] for p in sent] == [500, 40]


def test_error_in_alerts_does_not_fail_the_upload(
    ids, sent, init_database, monkeypatch
):
    add_alert(ids)

    def fail(*_):
        raise RuntimeError("broken")

    monkeypatch.setattr(Alert, "update_state", fail)
    before = Data.query.count()
    resp = init_database.post(
        "/api/sensor_json/",
        json={
            "type": "bme280",
            "cellId": ids["cell"],
            "loggerId": ids["logger"],
            "ts": 1705176162,
            "data": {"pressure": 1.0, "temperature": 31.0, "humidity": 1.0},
        },
    )
    assert resp.status_code == 200
    assert Data.query.count() == before + 3


# --- sending ---


@pytest.mark.parametrize(
    "url",
    [
        "ftp://8.8.8.8",
        "not a url",
        "https://",
        "https://8.8.8.8:99999",
        "http://127.0.0.1:8000",
        "http://localhost",
        "http://10.0.0.1",
        "http://169.254.169.254/latest/meta-data",
        "http://[::1]",
        "http://[::ffff:127.0.0.1]",
    ],
)
def test_url_that_is_not_public(url):
    assert not alerts.is_public_url(url)


def test_public_url():
    assert alerts.is_public_url("https://8.8.8.8/hook")


def test_private_url_is_not_requested(monkeypatch):
    monkeypatch.setattr(
        requests.Session, "send", lambda *a, **k: pytest.fail("requested")
    )
    alerts.send_alert("http://127.0.0.1", {"alertId": 1})


def test_failed_request_does_not_raise(monkeypatch, public_url):
    def fail(*_, **__):
        raise requests.ConnectionError

    monkeypatch.setattr(requests.Session, "send", fail)
    alerts.send_alert(URL, {"alertId": 1})


@pytest.mark.parametrize("scheme, port", [("http", 80), ("https", 443)])
def test_connects_to_the_address_that_was_checked(monkeypatch, scheme, port):
    """A host that changes its DNS after the check cannot reach a private one"""
    answers = iter(["8.8.8.8"])
    connected = []

    def getaddrinfo(host, *_, **__):
        address = next(answers, "127.0.0.1") if host == "example.com" else host
        return [(socket.AF_INET, socket.SOCK_STREAM, 6, "", (address, port))]

    def connect(_, address):
        connected.append(address)
        raise OSError

    monkeypatch.setattr(socket, "getaddrinfo", getaddrinfo)
    monkeypatch.setattr(socket.socket, "connect", connect)
    alerts.send_alert(f"{scheme}://example.com/hook", {"alertId": 1})
    assert connected == [("8.8.8.8", port)]


def test_certificate_is_checked_without_a_trailing_dot():
    adapter = alerts.PinnedHostAdapter("example.com.")
    kwargs = adapter.poolmanager.connection_pool_kw
    assert kwargs["assert_hostname"] == "example.com"
    assert kwargs["server_hostname"] == "example.com"


def test_request_keeps_the_host_and_path(monkeypatch):
    received = []

    class Handler(BaseHTTPRequestHandler):
        def do_POST(self):
            body = self.rfile.read(int(self.headers["Content-Length"]))
            received.append((self.headers["Host"], self.path, json.loads(body)))
            self.send_response(200)
            self.end_headers()

    server = HTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=server.handle_request, daemon=True).start()
    monkeypatch.setattr(alerts, "find_public_address", lambda _: "127.0.0.1")
    host = f"example.com:{server.server_port}"
    alerts.send_alert(f"http://{host}/hook?key=1", {"alertId": 1})
    server.server_close()
    assert received == [(host, "/hook?key=1", {"alertId": 1})]


# --- api ---


@pytest.mark.parametrize(
    "method, path",
    [
        ("get", "/api/alerts/"),
        ("post", "/api/alerts/"),
        ("put", "/api/alerts/1"),
        ("delete", "/api/alerts/1"),
    ],
)
def test_requires_auth(init_database, method, path):
    assert getattr(init_database, method)(path, json={}).status_code == 401


def test_add_list_and_delete(ids, sent, public_url, init_database):
    resp = init_database.post("/api/alerts/", json=body(ids), headers=OWNER)
    assert resp.status_code == 201
    assert resp.json["cell_name"] == "alerts_cell"
    assert resp.json["enabled"] is True

    listed = init_database.get("/api/alerts/", headers=OWNER).json
    assert listed == [resp.json]

    url = f"/api/alerts/{resp.json['id']}"
    assert init_database.delete(url, headers=OWNER).status_code == 200
    assert init_database.get("/api/alerts/", headers=OWNER).json == []


def test_any_user_can_add_but_only_sees_their_own(ids, sent, public_url, init_database):
    """No user owns the cell, and alerts of others look like they do not exist"""
    resp = init_database.post("/api/alerts/", json=body(ids), headers=OTHER)
    assert resp.status_code == 201
    url = f"/api/alerts/{resp.json['id']}"

    assert init_database.get("/api/alerts/", headers=OWNER).json == []
    change = init_database.put(url, json={"enabled": False}, headers=OWNER)
    assert change.status_code == 404
    assert init_database.delete(url, headers=OWNER).status_code == 404
    assert len(init_database.get("/api/alerts/", headers=OTHER).json) == 1


@pytest.mark.parametrize(
    "change, status",
    [
        ({"condition": "equal"}, 400),
        ({"threshold": "hot"}, 400),
        ({"threshold": None}, 400),
        ({"url": "http://127.0.0.1"}, 400),
        ({"user_id": "someone"}, 400),
        ({"measurement": "missing"}, 400),
        ({"sensor": "power", "measurement": "power"}, 400),
        ({"cell_id": 999999}, 404),
    ],
)
def test_add_invalid(ids, sent, init_database, change, status):
    data = {**body(ids, url="https://8.8.8.8"), **change}
    resp = init_database.post("/api/alerts/", json=data, headers=OWNER)
    assert resp.status_code == status
    assert Alert.query.count() == 0


@pytest.mark.parametrize("data", [None, [], "text"])
def test_body_that_is_not_an_object(ids, init_database, data):
    resp = init_database.post("/api/alerts/", json=data, headers=OWNER)
    assert resp.status_code == 400


def test_changing_the_threshold_checks_it_again(ids, sent, init_database):
    url = f"/api/alerts/{add_alert(ids).id}"
    read(ids, 35, 0)
    resp = init_database.put(url, json={"threshold": 33}, headers=OWNER)
    assert resp.status_code == 200
    assert resp.json["threshold"] == 33
    assert resp.json["triggered"] is False
    assert resp.json["last_triggered_ts"] == TS.timestamp()
    read(ids, 35, 20)
    assert [p["threshold"] for p in sent] == [30, 33]
    listed = init_database.get("/api/alerts/", headers=OWNER).json
    assert listed[0]["last_triggered_ts"] == sent[1]["timestamp"]


@pytest.mark.parametrize(
    "change", [{"enabled": True}, {"threshold": 30}, {"condition": "above"}]
)
def test_saving_the_same_values_does_not_send_again(ids, sent, init_database, change):
    url = f"/api/alerts/{add_alert(ids).id}"
    read(ids, 35, 0)
    resp = init_database.put(url, json=change, headers=OWNER)
    assert resp.json["triggered"] is True
    read(ids, 35, 20)
    assert len(sent) == 1


def test_change_during_an_upload(ids, sent, init_database):
    """The upload marks the alert as sent while the threshold is changed"""
    alert_id = add_alert(ids).id
    app = init_database.application
    status = []

    def change():
        with app.test_client() as client:
            resp = client.put(
                f"/api/alerts/{alert_id}", json={"threshold": 33}, headers=OWNER
            )
            status.append(resp.status_code)

    with db.engine.connect() as upload:
        upload.execute(
            db.update(Alert).where(Alert.id == alert_id).values(triggered=True)
        )
        # the sent fixture replaces threading.Thread
        thread = RealThread(target=change)
        thread.start()
        time.sleep(0.5)
        upload.commit()
    thread.join(timeout=10)

    assert status == [200]
    db.session.expire_all()
    assert db.session.get(Alert, alert_id).triggered is False


def test_changing_the_url_keeps_the_state(ids, sent, public_url, init_database):
    url = f"/api/alerts/{add_alert(ids).id}"
    read(ids, 35, 0)
    resp = init_database.put(url, json={"url": f"{URL}/2"}, headers=OWNER)
    assert resp.status_code == 200
    assert resp.json["triggered"] is True


def test_watched_measurement_cannot_be_changed(ids, sent, init_database):
    url = f"/api/alerts/{add_alert(ids).id}"
    resp = init_database.put(url, json={"measurement": "humidity"}, headers=OWNER)
    assert resp.status_code == 400


def test_deleting_the_cell_deletes_its_alerts(ids, sent):
    cell = Cell("alerts_deleted_cell")
    cell.save()
    add_alert({**ids, "cell": cell.id})
    db.session.delete(cell)
    db.session.commit()
    assert Alert.query.count() == 0
