import hashlib
import hmac
import json
import socket
import threading
from contextlib import contextmanager
from datetime import datetime
from unittest.mock import MagicMock, patch

import gevent
import jwt
import requests

from api import db
from api.auth.auth import config
from api.models.cell import Cell
from api.models.user import User
from api.models.webhook import Webhook
from api.utils import webhooks as webhook_utils


def make_user(email):
    user = User(first_name="Hook", last_name="User", email=email, password="")
    user.save()
    return user


def auth_header(user):
    config["accessToken"] = "test_access_token_secret_32_characters"
    token = jwt.encode({"uid": str(user.id)}, config["accessToken"], algorithm="HS256")
    return {"Authorization": f"Bearer {token}"}


def make_cell(name, owner):
    cell = Cell(name=name, location="field", user_id=owner.id)
    cell.save()
    return cell


def run_now(func, *args):
    """Stand-in for run_in_background that runs right away"""
    func(*args)


def public_dns(host, port):
    return [(socket.AF_INET, socket.SOCK_STREAM, 6, "", ("93.184.216.34", 0))]


@contextmanager
def sending(**post_kwargs):
    """Send webhooks right away to a public address with Session.post mocked"""
    post_kwargs.setdefault("return_value", MagicMock(status_code=200))
    with patch.object(webhook_utils, "run_in_background", run_now):
        with patch.object(webhook_utils.socket, "getaddrinfo", public_dns):
            with patch.object(
                webhook_utils.requests.Session, "post", **post_kwargs
            ) as post:
                yield post


@patch.object(webhook_utils.socket, "getaddrinfo", public_dns)
def test_owner_can_create_list_update_delete_webhook(init_database):
    owner = make_user("hook-owner@example.com")
    cell = make_cell("hook_cell_crud", owner)
    headers = auth_header(owner)
    base = f"/api/cell/{cell.id}/webhooks"

    resp = init_database.post(
        base, json={"url": "https://example.com/hook"}, headers=headers
    )
    assert resp.status_code == 201
    created = resp.get_json()
    assert created["url"] == "https://example.com/hook"
    assert created["enabled"] is True
    assert len(created["secret"]) == 64

    resp = init_database.get(base, headers=headers)
    assert resp.status_code == 200
    listed = resp.get_json()
    assert [w["id"] for w in listed] == [created["id"]]
    assert "secret" not in listed[0]

    resp = init_database.put(
        f"{base}/{created['id']}",
        json={"url": "https://example.com/new", "enabled": False},
        headers=headers,
    )
    assert resp.status_code == 200
    assert resp.get_json()["url"] == "https://example.com/new"
    assert resp.get_json()["enabled"] is False

    resp = init_database.delete(f"{base}/{created['id']}", headers=headers)
    assert resp.status_code == 200
    assert Webhook.get(created["id"]) is None


def test_non_owner_cannot_manage_webhooks(init_database):
    owner = make_user("hook-owner2@example.com")
    other = make_user("hook-other@example.com")
    cell = make_cell("hook_cell_403", owner)
    webhook = Webhook(cell_id=cell.id, url="https://example.com/a", user_id=owner.id)
    webhook.save()

    # sharing the cell is not enough, only the owner manages webhooks
    cell.users.append(other)
    cell.save()

    headers = auth_header(other)
    base = f"/api/cell/{cell.id}/webhooks"
    assert init_database.get(base, headers=headers).status_code == 403
    assert (
        init_database.post(
            base, json={"url": "https://example.com/b"}, headers=headers
        ).status_code
        == 403
    )
    assert (
        init_database.put(
            f"{base}/{webhook.id}", json={"enabled": False}, headers=headers
        ).status_code
        == 403
    )
    assert (
        init_database.delete(f"{base}/{webhook.id}", headers=headers).status_code == 403
    )
    assert Webhook.get(webhook.id).enabled is True


def test_webhooks_require_auth(init_database):
    owner = make_user("hook-noauth@example.com")
    cell = make_cell("hook_cell_401", owner)

    resp = init_database.get(f"/api/cell/{cell.id}/webhooks")
    assert resp.status_code == 401


def test_webhook_not_found_cases(init_database):
    owner = make_user("hook-404@example.com")
    cell = make_cell("hook_cell_404", owner)
    other_cell = make_cell("hook_cell_404_other", owner)
    webhook = Webhook(cell_id=other_cell.id, url="https://example.com/x")
    webhook.save()
    headers = auth_header(owner)

    assert (
        init_database.get("/api/cell/999999/webhooks", headers=headers).status_code
        == 404
    )
    # a webhook of another cell is not reachable through this cell
    resp = init_database.delete(
        f"/api/cell/{cell.id}/webhooks/{webhook.id}", headers=headers
    )
    assert resp.status_code == 404
    resp = init_database.put(
        f"/api/cell/{cell.id}/webhooks/999999", json={}, headers=headers
    )
    assert resp.status_code == 404


def test_webhook_validation(init_database):
    owner = make_user("hook-400@example.com")
    cell = make_cell("hook_cell_400", owner)
    headers = auth_header(owner)
    base = f"/api/cell/{cell.id}/webhooks"

    for body in [
        {},
        {"url": "ftp://example.com"},
        {"url": "not a url"},
        {"url": 5},
        {"url": "http://[::1"},
        {"url": "https://example.com/" + "a" * 2048},
        {"url": "https://example.com", "enabled": "yes"},
        ["https://example.com"],
        "https://example.com",
    ]:
        assert init_database.post(base, json=body, headers=headers).status_code == 400
    assert init_database.post(base, headers=headers).status_code == 400

    webhook = Webhook(cell_id=cell.id, url="https://example.com/keep")
    webhook.save()
    resp = init_database.put(
        f"{base}/{webhook.id}",
        json={"url": "https://example.com/changed", "enabled": "no"},
        headers=headers,
    )
    assert resp.status_code == 400
    resp = init_database.put(
        f"{base}/{webhook.id}", json={"url": "nope"}, headers=headers
    )
    assert resp.status_code == 400
    resp = init_database.put(f"{base}/{webhook.id}", json=["url"], headers=headers)
    assert resp.status_code == 400
    assert Webhook.get(webhook.id).url == "https://example.com/keep"


@patch.object(webhook_utils.socket, "getaddrinfo", public_dns)
def test_webhooks_per_cell_are_limited(init_database):
    owner = make_user("hook-limit@example.com")
    cell = make_cell("hook_cell_limit", owner)
    base = f"/api/cell/{cell.id}/webhooks"
    headers = auth_header(owner)
    for i in range(webhook_utils.MAX_WEBHOOKS_PER_CELL):
        body = {"url": f"https://example.com/{i}"}
        assert init_database.post(base, json=body, headers=headers).status_code == 201

    body = {"url": "https://example.com/one-more"}
    resp = init_database.post(base, json=body, headers=headers)
    assert resp.status_code == 400
    assert resp.get_json()["message"] == "a cell can have at most 5 webhooks"
    assert Webhook.count_by_cell(cell.id) == 5


def test_private_webhook_url_is_rejected(init_database):
    owner = make_user("hook-private@example.com")
    cell = make_cell("hook_cell_private", owner)
    headers = auth_header(owner)
    base = f"/api/cell/{cell.id}/webhooks"
    private = [(socket.AF_INET, socket.SOCK_STREAM, 6, "", ("127.0.0.1", 0))]

    with patch.object(webhook_utils.socket, "getaddrinfo", return_value=private):
        resp = init_database.post(
            base, json={"url": "http://localhost/hook"}, headers=headers
        )
    assert resp.status_code == 400
    assert resp.get_json()["message"] == "url must point to a public host"
    assert Webhook.get_by_cell(cell.id) == []

    with patch.object(webhook_utils.socket, "getaddrinfo", side_effect=socket.gaierror):
        resp = init_database.post(
            base, json={"url": "http://nope.invalid/hook"}, headers=headers
        )
    assert resp.status_code == 400

    webhook = Webhook(cell_id=cell.id, url="https://example.com/keep")
    webhook.save()
    with patch.object(webhook_utils.socket, "getaddrinfo", return_value=private):
        resp = init_database.put(
            f"{base}/{webhook.id}", json={"url": "http://10.0.0.5/x"}, headers=headers
        )
        assert resp.status_code == 400
        # changing only enabled does not look up the saved url
        resp = init_database.put(
            f"{base}/{webhook.id}", json={"enabled": False}, headers=headers
        )
        assert resp.status_code == 200
    assert Webhook.get(webhook.id).url == "https://example.com/keep"


def test_upload_sends_signed_webhook(init_database):
    owner = make_user("hook-send@example.com")
    cell = make_cell("hook_cell_send", owner)
    active = Webhook(cell_id=cell.id, url="https://example.com/on")
    active.save()
    Webhook(cell_id=cell.id, url="https://example.com/off", enabled=False).save()

    from api.resources.util import process_measurement_dict

    measurement = {
        "type": "power",
        "loggerId": 1,
        "cellId": cell.id,
        "ts": datetime.now().timestamp(),
        "data": {"voltage": 3.3, "current": 0.5},
    }

    with patch("api.models.power_data.PowerData.add_protobuf_power_data") as save:
        save.return_value = MagicMock()
        with sending() as post:
            with patch.object(webhook_utils.time, "time", return_value=1700000000):
                resp = process_measurement_dict(measurement)

    assert resp.status_code == 200
    post.assert_called_once()
    url = post.call_args.args[0]
    kwargs = post.call_args.kwargs
    # sent to the address that was checked, with the real host in the header
    assert url == "https://93.184.216.34/on"
    assert kwargs["headers"]["Host"] == "example.com"
    assert kwargs["timeout"] == webhook_utils.WEBHOOK_TIMEOUT
    assert kwargs["allow_redirects"] is False
    assert kwargs["stream"] is True
    post.return_value.close.assert_called_once()

    body = kwargs["data"]
    payload = json.loads(body)
    assert payload["cellId"] == cell.id
    assert len(payload["measurements"]) == 1
    assert payload["measurements"][0]["data"] == {"voltage": 3.3, "current": 0.5}
    assert kwargs["headers"]["X-ENTS-Event"] == "measurement_received"

    delivery_id = kwargs["headers"]["X-ENTS-Delivery"]
    signed = f"1700000000.{delivery_id}.".encode() + body
    expected = hmac.new(active.secret.encode(), signed, hashlib.sha256).hexdigest()
    assert kwargs["headers"]["X-ENTS-Signature"] == f"t=1700000000,v1={expected}"


def test_each_post_gets_its_own_delivery_id_and_send_time():
    targets = [(1, "https://example.com/a", "s1"), (2, "https://example.com/b", "s2")]
    with patch.object(webhook_utils.socket, "getaddrinfo", public_dns):
        with patch.object(webhook_utils.requests.Session, "post") as post:
            post.return_value = MagicMock(status_code=200)
            with patch.object(webhook_utils.time, "time", side_effect=[100.5, 200.9]):
                webhook_utils.post_webhooks(targets, b"{}", "e")

    first, second = [c.kwargs["headers"] for c in post.call_args_list]
    assert first["X-ENTS-Delivery"] != second["X-ENTS-Delivery"]
    assert first["X-ENTS-Signature"].startswith("t=100,v1=")
    assert second["X-ENTS-Signature"].startswith("t=200,v1=")


def test_signature_changes_with_timestamp_and_delivery_id():
    base = webhook_utils.sign_payload("secret", 100, "abc", b"{}")
    assert base != webhook_utils.sign_payload("secret", 101, "abc", b"{}")
    assert base != webhook_utils.sign_payload("secret", 100, "abd", b"{}")
    assert base != webhook_utils.sign_payload("secret", 100, "abc", b"{ }")


def generic_value(cell_id, name, value):
    return {
        "type": "sen0308",
        "name": name,
        "unit": "%",
        "decimal": value,
        "meta": {"loggerId": 1, "cellId": cell_id, "ts": 1700000000},
    }


def test_generic_upload_sends_one_webhook_per_upload(init_database):
    owner = make_user("hook-generic@example.com")
    cell = make_cell("hook_cell_generic", owner)
    Webhook(cell_id=cell.id, url="https://example.com/generic").save()

    from api.resources.util import process_generic_measurement_json

    meas = [
        generic_value(cell.id, "humidity", 41.5),
        generic_value(cell.id, "temperature", 20.1),
        generic_value(cell.id, "pressure", 101.3),
    ]

    with patch("api.resources.util.Sensor.add_data") as add_data:
        add_data.return_value = MagicMock()
        with sending() as post:
            resp = process_generic_measurement_json(meas)

    assert resp.status_code == 200
    post.assert_called_once()
    payload = json.loads(post.call_args.kwargs["data"])
    assert payload["cellId"] == cell.id
    assert [m["data"] for m in payload["measurements"]] == [
        {"humidity": 41.5},
        {"temperature": 20.1},
        {"pressure": 101.3},
    ]


def test_generic_upload_with_two_cells_sends_one_post_each(init_database):
    owner = make_user("hook-two-cells@example.com")
    cell_a = make_cell("hook_cell_a", owner)
    cell_b = make_cell("hook_cell_b", owner)
    Webhook(cell_id=cell_a.id, url="https://example.com/a").save()
    Webhook(cell_id=cell_b.id, url="https://example.com/b").save()

    from api.resources.util import process_generic_measurement_json

    meas = [
        generic_value(cell_a.id, "humidity", 1),
        generic_value(cell_b.id, "humidity", 2),
        generic_value(cell_a.id, "temperature", 3),
    ]

    with patch("api.resources.util.Sensor.add_data") as add_data:
        add_data.return_value = MagicMock()
        with sending() as post:
            resp = process_generic_measurement_json(meas)

    assert resp.status_code == 200
    sent = {
        c.args[0]: json.loads(c.kwargs["data"])["measurements"]
        for c in post.call_args_list
    }
    assert len(post.call_args_list) == 2
    assert [m["data"] for m in sent["https://93.184.216.34/a"]] == [
        {"humidity": 1},
        {"temperature": 3},
    ]
    assert [m["data"] for m in sent["https://93.184.216.34/b"]] == [{"humidity": 2}]


def test_generic_upload_error_still_sends_saved_values(init_database):
    owner = make_user("hook-generic-err@example.com")
    cell = make_cell("hook_cell_generic_err", owner)
    Webhook(cell_id=cell.id, url="https://example.com/err").save()

    from api.resources.util import process_generic_measurement_json

    meas = [
        generic_value(cell.id, "humidity", 41.5),
        generic_value(cell.id, "temperature", 20.1),
    ]

    with patch("api.resources.util.Sensor.add_data") as add_data:
        # first value saves, second fails
        add_data.side_effect = [MagicMock(), None]
        with sending() as post:
            resp = process_generic_measurement_json(meas)

    assert resp.status_code == 400
    post.assert_called_once()
    payload = json.loads(post.call_args.kwargs["data"])
    assert [m["data"] for m in payload["measurements"]] == [{"humidity": 41.5}]


def test_broken_webhook_does_not_fail_upload(init_database):
    owner = make_user("hook-broken@example.com")
    cell = make_cell("hook_cell_broken", owner)
    Webhook(cell_id=cell.id, url="https://example.com/down").save()

    from api.resources.util import process_measurement_dict

    measurement = {
        "type": "power",
        "loggerId": 1,
        "cellId": cell.id,
        "ts": datetime.now().timestamp(),
        "data": {"voltage": 3.3, "current": 0.5},
    }

    with patch("api.models.power_data.PowerData.add_protobuf_power_data") as save:
        save.return_value = MagicMock()
        with sending(side_effect=requests.ConnectionError("down")) as post:
            resp = process_measurement_dict(measurement)

    assert resp.status_code == 200
    post.assert_called_once()


def test_queue_error_is_swallowed(init_database):
    owner = make_user("hook-queue@example.com")
    cell = make_cell("hook_cell_queue", owner)
    Webhook(cell_id=cell.id, url="https://example.com/q").save()

    with patch.object(
        webhook_utils, "run_in_background", side_effect=RuntimeError("no loop")
    ):
        # must not raise
        webhook_utils.send_measurement_webhooks(cell.id, [{"cellId": cell.id}])


def test_no_webhooks_means_nothing_queued(init_database):
    owner = make_user("hook-none@example.com")
    cell = make_cell("hook_cell_none", owner)

    with patch.object(webhook_utils, "run_in_background") as task:
        webhook_utils.send_measurement_webhooks(cell.id, [{"cellId": cell.id}])

    task.assert_not_called()


def test_deleting_cell_deletes_its_webhooks(init_database):
    owner = make_user("hook-cascade@example.com")
    cell = make_cell("hook_cell_cascade", owner)
    webhook = Webhook(cell_id=cell.id, url="https://example.com/c")
    webhook.save()
    webhook_id = webhook.id
    assert repr(webhook) == "'https://example.com/c'"

    cell.delete()

    assert Webhook.get(webhook_id) is None


def test_post_webhooks_skips_private_and_unresolvable_hosts():
    private = [(socket.AF_INET, socket.SOCK_STREAM, 6, "", ("127.0.0.1", 0))]
    with patch.object(webhook_utils.socket, "getaddrinfo", return_value=private):
        with patch.object(webhook_utils.requests.Session, "post") as post:
            webhook_utils.post_webhooks([(1, "http://localhost/x", "sig")], b"{}", "e")
    post.assert_not_called()

    unresolvable = patch.object(
        webhook_utils.socket, "getaddrinfo", side_effect=socket.gaierror
    )
    with unresolvable:
        with patch.object(webhook_utils.requests.Session, "post") as post:
            webhook_utils.post_webhooks(
                [(1, "http://nope.invalid/x", "sig")], b"{}", "e"
            )
    post.assert_not_called()


def test_post_webhooks_logs_error_status(caplog):
    with patch.object(webhook_utils.socket, "getaddrinfo", public_dns):
        error = MagicMock(status_code=500)
        with patch.object(webhook_utils.requests.Session, "post", return_value=error):
            webhook_utils.post_webhooks(
                [(1, "https://example.com/x", "sig")], b"{}", "e"
            )
    assert "returned 500" in caplog.text


def test_post_webhooks_logs_id_not_url(caplog):
    # urls like Slack's carry a secret in the path, so logs only name the id
    url = "https://example.com/services/T0/B0/secrettoken"
    private = [(socket.AF_INET, socket.SOCK_STREAM, 6, "", ("10.0.0.5", 0))]
    cases = [
        ({"return_value": MagicMock(status_code=302)}, "webhook 7 returned 302"),
        ({"side_effect": gevent.Timeout}, "webhook 7 took longer than 10s"),
        ({"side_effect": requests.Timeout(url)}, "webhook 7 failed: Timeout"),
        (
            {"side_effect": requests.ConnectionError(url)},
            "webhook 7 failed: ConnectionError",
        ),
        (
            {"side_effect": requests.RequestException(url)},
            "webhook 7 failed: RequestException",
        ),
    ]
    for post_kwargs, line in cases:
        caplog.clear()
        with patch.object(webhook_utils.socket, "getaddrinfo", public_dns):
            with patch.object(webhook_utils.requests.Session, "post", **post_kwargs):
                webhook_utils.post_webhooks([(7, url, "sig")], b"{}", "e")
        assert line in caplog.text
        assert "secrettoken" not in caplog.text

    caplog.clear()
    with patch.object(webhook_utils.socket, "getaddrinfo", return_value=private):
        webhook_utils.post_webhooks([(7, url, "sig")], b"{}", "e")
    assert "webhook 7 skipped, host is not public" in caplog.text
    assert "secrettoken" not in caplog.text


def test_post_webhooks_stops_slow_receiver(caplog):
    def slow_post(*args, **kwargs):
        gevent.sleep(1)

    with patch.object(webhook_utils, "WEBHOOK_DEADLINE", 0.01):
        with patch.object(webhook_utils.socket, "getaddrinfo", public_dns):
            with patch.object(webhook_utils.requests.Session, "post", slow_post):
                webhook_utils.post_webhooks(
                    [(1, "https://example.com/x", "sig")], b"{}", "e"
                )
    assert "took longer than" in caplog.text


def test_post_webhooks_logs_deadline(caplog):
    # coverage loses track after a gevent switch, so raise the timeout directly
    with patch.object(webhook_utils.socket, "getaddrinfo", public_dns):
        timeout = patch.object(
            webhook_utils.requests.Session, "post", side_effect=gevent.Timeout
        )
        with timeout:
            webhook_utils.post_webhooks(
                [(1, "https://example.com/x", "sig")], b"{}", "e"
            )
    assert "took longer than" in caplog.text


def test_unknown_sensor_type_sends_no_webhook(init_database):
    owner = make_user("hook-unknown@example.com")
    cell = make_cell("hook_cell_unknown", owner)
    Webhook(cell_id=cell.id, url="https://example.com/unknown").save()

    from api.resources.util import process_measurement_dict

    measurement = {
        "type": "unknown_sensor",
        "loggerId": 1,
        "cellId": cell.id,
        "ts": 1700000000,
        "data": {"value": 1},
    }

    with sending() as post:
        resp = process_measurement_dict(measurement)

    assert resp.status_code == 200
    post.assert_not_called()


def test_is_valid_webhook_url():
    assert webhook_utils.is_valid_webhook_url("https://example.com/hook")
    assert webhook_utils.is_valid_webhook_url("http://example.com")
    assert not webhook_utils.is_valid_webhook_url("ftp://example.com")
    assert not webhook_utils.is_valid_webhook_url("https://")
    assert not webhook_utils.is_valid_webhook_url(None)
    assert not webhook_utils.is_valid_webhook_url("http://[::1")
    assert not webhook_utils.is_valid_webhook_url("http://example.com:99999")
    assert webhook_utils.is_valid_webhook_url("https://[2001:db8::1]:8443/hook")


def test_is_public_host_without_hostname():
    assert webhook_utils.is_public_host("not a url") is False
    assert webhook_utils.is_public_host("http://example.com:99999") is False


def addresses(*ips):
    return [
        (socket.AF_INET6 if ":" in ip else socket.AF_INET, 1, 6, "", (ip, 0))
        for ip in ips
    ]


def test_find_public_address():
    find = webhook_utils.find_public_address
    with patch.object(webhook_utils.socket, "getaddrinfo") as dns:
        dns.return_value = addresses("2606:2800:220:1::1", "93.184.216.34")
        # IPv4 first, since not every server can reach IPv6
        assert find("https://example.com") == "93.184.216.34"
        dns.return_value = addresses("2606:2800:220:1::1")
        assert find("https://example.com") == "2606:2800:220:1::1"
        for bad in ["224.0.1.1", "::ffff:127.0.0.1", "169.254.169.254", "100.64.0.1"]:
            dns.return_value = addresses("93.184.216.34", bad)
            assert find("https://example.com") is None, bad
        dns.return_value = []
        assert find("https://example.com") is None


def test_pin_url():
    pin = webhook_utils.pin_url
    assert pin("https://Example.com/x?y=1", "93.184.216.34") == (
        "https://93.184.216.34/x?y=1",
        "Example.com",
    )
    assert pin("http://u:p@example.com:8080/x", "2606:2800:220:1::1") == (
        "http://u:p@[2606:2800:220:1::1]:8080/x",
        "example.com:8080",
    )


def test_pinned_adapter_checks_the_certificate_for_the_host():
    adapter = webhook_utils.PinnedHostAdapter("example.com.")
    pool_kw = adapter.poolmanager.connection_pool_kw
    assert pool_kw["server_hostname"] == "example.com"
    assert pool_kw["assert_hostname"] == "example.com"


def test_send_uses_the_first_lookup_and_ignores_env_proxies():
    # a second lookup giving 127.0.0.1 (DNS rebinding) must not be used
    dns = [addresses("93.184.216.34"), addresses("127.0.0.1")]
    with patch.object(webhook_utils.socket, "getaddrinfo", side_effect=dns):
        with patch.object(
            webhook_utils.requests.Session, "post", autospec=True
        ) as post:
            post.return_value = MagicMock(status_code=200)
            webhook_utils.send_webhook(1, "https://example.com/x", "s", b"{}", "e")

    session, url = post.call_args.args
    assert url == "https://93.184.216.34/x"
    assert session.trust_env is False
    adapter = session.get_adapter("https://93.184.216.34/x")
    assert adapter.poolmanager.connection_pool_kw["server_hostname"] == "example.com"


def test_background_uses_socketio_when_gevent_is_patched():
    """gunicorn's gevent worker patches threading, so a greenlet runs"""
    with patch.object(
        webhook_utils.gevent.monkey, "is_module_patched", return_value=True
    ):
        with patch.object(webhook_utils.socketio, "start_background_task") as task:
            with patch.object(webhook_utils.threading, "Thread") as thread:
                webhook_utils.run_in_background(print, "x")

    task.assert_called_once_with(print, "x")
    thread.assert_not_called()


def test_background_uses_a_thread_on_the_dev_server():
    """flask --debug run does not patch gevent, so a greenlet would never run"""
    done = threading.Event()

    with patch.object(
        webhook_utils.gevent.monkey, "is_module_patched", return_value=False
    ):
        with patch.object(webhook_utils.socketio, "start_background_task") as task:
            webhook_utils.run_in_background(done.set)

    assert done.wait(2)
    task.assert_not_called()


def test_post_webhooks_works_in_a_plain_thread():
    """The dev server path runs post_webhooks outside gevent"""
    with patch.object(webhook_utils.socket, "getaddrinfo", public_dns):
        with patch.object(
            webhook_utils.requests.Session,
            "post",
            return_value=MagicMock(status_code=200),
        ) as post:
            t = threading.Thread(
                target=webhook_utils.post_webhooks,
                args=(
                    [(1, "https://example.com/t", "sig")],
                    b"{}",
                    "measurement_received",
                ),
            )
            t.start()
            t.join(5)

    post.assert_called_once()


def make_test_webhook(email, cell_name, **kwargs):
    owner = make_user(email)
    cell = make_cell(cell_name, owner)
    webhook = Webhook(
        cell_id=cell.id, url="https://example.com/t", user_id=owner.id, **kwargs
    )
    webhook.save()
    return owner, cell, webhook


def test_send_test_webhook(init_database):
    # works on a webhook that is off, so it can be checked before turning it on
    owner, cell, webhook = make_test_webhook(
        "hook-test@example.com", "hook_cell_test", enabled=False
    )
    url = f"/api/cell/{cell.id}/webhooks/{webhook.id}/test"

    with sending() as post:
        resp = init_database.post(url, headers=auth_header(owner))

    assert resp.status_code == 200
    assert resp.get_json() == {
        "ok": True,
        "status": 200,
        "message": "Delivered, your server answered 200",
    }
    body = post.call_args.kwargs["data"]
    assert json.loads(body) == {"cellId": cell.id, "measurements": []}
    headers = post.call_args.kwargs["headers"]
    assert headers["X-ENTS-Event"] == "test"
    t, v1 = headers["X-ENTS-Signature"].split(",")
    signed = f"{t[2:]}.{headers['X-ENTS-Delivery']}.".encode() + body
    expected = hmac.new(webhook.secret.encode(), signed, hashlib.sha256).hexdigest()
    assert v1 == f"v1={expected}"


def test_send_test_webhook_reports_failures(init_database):
    owner, cell, webhook = make_test_webhook("hook-testfail@example.com", "hook_tf")
    url = f"/api/cell/{cell.id}/webhooks/{webhook.id}/test"
    headers = auth_header(owner)
    cases = [
        ({"return_value": MagicMock(status_code=500)}, 500, "Your server answered 500"),
        # redirects are not followed, so the data never reached the final url
        ({"return_value": MagicMock(status_code=302)}, 302, "Your server answered 302"),
        (
            {"side_effect": requests.ConnectionError},
            None,
            "Not delivered: could not connect",
        ),
        ({"side_effect": requests.Timeout}, None, "Not delivered: no answer within 5s"),
        (
            {"side_effect": requests.RequestException},
            None,
            "Not delivered: the request failed",
        ),
        ({"side_effect": gevent.Timeout}, None, "Not delivered: no answer within 10s"),
    ]
    for post_kwargs, status, message in cases:
        with sending(**post_kwargs):
            resp = init_database.post(url, headers=headers)
        assert resp.get_json() == {"ok": False, "status": status, "message": message}


def test_send_test_webhook_frees_db_connection(init_database):
    # a slow receiver must not keep a pooled db connection checked out
    owner, cell, webhook = make_test_webhook("hook-testdb@example.com", "hook_tdb")
    in_transaction = []

    def receiver(*args, **kwargs):
        in_transaction.append(db.session().in_transaction())
        return MagicMock(status_code=200)

    with sending(side_effect=receiver):
        resp = init_database.post(
            f"/api/cell/{cell.id}/webhooks/{webhook.id}/test",
            headers=auth_header(owner),
        )

    assert resp.get_json()["ok"] is True
    assert in_transaction == [False]


def test_send_test_webhook_skips_private_host(init_database):
    owner, cell, webhook = make_test_webhook("hook-testpriv@example.com", "hook_tp")
    private = [(socket.AF_INET, socket.SOCK_STREAM, 6, "", ("10.0.0.5", 0))]

    with patch.object(webhook_utils.socket, "getaddrinfo", return_value=private):
        with patch.object(webhook_utils.requests.Session, "post") as post:
            resp = init_database.post(
                f"/api/cell/{cell.id}/webhooks/{webhook.id}/test",
                headers=auth_header(owner),
            )

    post.assert_not_called()
    assert resp.get_json()["message"] == "Not delivered: the host is not public"


def test_send_test_webhook_owner_only(init_database):
    owner, cell, webhook = make_test_webhook("hook-testown@example.com", "hook_to")
    other = make_user("hook-testother@example.com")
    url = f"/api/cell/{cell.id}/webhooks/{webhook.id}/test"

    with sending() as post:
        assert init_database.post(url).status_code == 401
        assert init_database.post(url, headers=auth_header(other)).status_code == 403
        missing = f"/api/cell/{cell.id}/webhooks/{webhook.id + 1000}/test"
        resp = init_database.post(missing, headers=auth_header(owner))
        assert resp.status_code == 404
    post.assert_not_called()
