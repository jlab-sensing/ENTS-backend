"""Send cell webhooks after a measurement is saved

Each enabled webhook for the cell gets one POST per upload. The body lists
every measurement saved for the cell in that upload, each with the same payload
as the measurement_received socketio event. Requests are sent in a background
task so a slow or broken webhook never slows down or fails the upload.
"""

import hashlib
import hmac
import ipaddress
import json
import logging
import socket
import threading
import time
import uuid
from urllib.parse import urlparse

import gevent
import gevent.monkey
import requests
from requests.adapters import HTTPAdapter

from .. import socketio
from ..models.webhook import Webhook

logger = logging.getLogger(__name__)

WEBHOOK_TIMEOUT = 5
# limit on the whole request, since WEBHOOK_TIMEOUT only limits each read
WEBHOOK_DEADLINE = 10
EVENT_HEADER = "X-ENTS-Event"
SIGNATURE_HEADER = "X-ENTS-Signature"
DELIVERY_HEADER = "X-ENTS-Delivery"
# each one is sent in turn after every upload, so keep the fan-out small
MAX_WEBHOOKS_PER_CELL = 5
MAX_URL_LENGTH = 2048


def is_valid_webhook_url(url) -> bool:
    """Check the url is http(s) and has a host"""

    if not isinstance(url, str) or len(url) > MAX_URL_LENGTH:
        return False
    try:
        parsed = urlparse(url.strip())
        # reading the port raises ValueError if it is out of range
        parsed.port
    except ValueError:
        return False
    return parsed.scheme in ("http", "https") and bool(parsed.hostname)


def find_public_address(url: str):
    """Return an address of the url's host if every address it has is public

    Stops webhooks from reaching the server's own network (localhost, the
    database container, cloud metadata addresses). Returns None otherwise.
    """

    try:
        parsed = urlparse(url)
        if not parsed.hostname:
            return None
        infos = socket.getaddrinfo(parsed.hostname, parsed.port)
        addrs = [ipaddress.ip_address(info[4][0]) for info in infos]
    except (OSError, UnicodeError, ValueError):
        return None
    if not addrs or not all(a.is_global and not a.is_multicast for a in addrs):
        return None
    # IPv4 first, since not every server can reach IPv6 addresses
    return str(min(addrs, key=lambda a: a.version))


def is_public_host(url: str) -> bool:
    """Check every address the host resolves to is public"""

    return find_public_address(url) is not None


def pin_url(url: str, address: str):
    """Return (url with the host swapped for address, Host header value)"""

    parsed = urlparse(url)
    userinfo, at, hostport = parsed.netloc.rpartition("@")
    ip = f"[{address}]" if ":" in address else address
    port = f":{parsed.port}" if parsed.port else ""
    return parsed._replace(netloc=f"{userinfo}{at}{ip}{port}").geturl(), hostport


class PinnedHostAdapter(HTTPAdapter):
    """Checks the TLS certificate for the host while connecting to its IP"""

    def __init__(self, host: str):
        # certificates do not have the trailing dot a host can end with
        self.host = host.rstrip(".")
        super().__init__()

    def init_poolmanager(self, *args, **kwargs):
        super().init_poolmanager(
            *args, server_hostname=self.host, assert_hostname=self.host, **kwargs
        )


def is_delivered(status: int) -> bool:
    """Only a 2xx answer means the receiver got the body"""

    return 200 <= status < 300


def sign_payload(secret: str, timestamp: int, delivery_id: str, body: bytes) -> str:
    """Signature header value: t=<timestamp>,v1=<hmac>

    The HMAC-SHA256 covers "<timestamp>.<delivery_id>.<body>" so receivers can
    reject old or repeated requests, not only changed ones.
    """

    signed = f"{timestamp}.{delivery_id}.".encode() + body
    digest = hmac.new(secret.encode(), signed, hashlib.sha256).hexdigest()
    return f"t={timestamp},v1={digest}"


def send_webhook(webhook_id, url: str, secret: str, body: bytes, event: str):
    """POST the body to one webhook and log any failure

    Logs name the webhook id, never the url, since some urls hold a secret.
    Returns (status code, None) if the receiver answered, else (None, reason).
    """

    address = find_public_address(url)
    if address is None:
        logger.warning("webhook %s skipped, host is not public", webhook_id)
        return None, "the host is not public"
    # connect to the checked address, since a second lookup could give a private one
    pinned_url, host_header = pin_url(url, address)
    # signed at send time, so the timestamp is when it actually left
    delivery_id = uuid.uuid4().hex
    signature = sign_payload(secret, int(time.time()), delivery_id, body)
    try:
        with gevent.Timeout(WEBHOOK_DEADLINE), requests.Session() as session:
            # a proxy from the environment would look the host up again
            session.trust_env = False
            session.mount("https://", PinnedHostAdapter(urlparse(url).hostname))
            # stream=True so the response body is never downloaded
            resp = session.post(
                pinned_url,
                data=body,
                headers={
                    "Host": host_header,
                    "Content-Type": "application/json",
                    EVENT_HEADER: event,
                    SIGNATURE_HEADER: signature,
                    DELIVERY_HEADER: delivery_id,
                },
                timeout=WEBHOOK_TIMEOUT,
                allow_redirects=False,
                stream=True,
            )
            resp.close()
    except gevent.Timeout:
        logger.warning("webhook %s took longer than %ss", webhook_id, WEBHOOK_DEADLINE)
        return None, f"no answer within {WEBHOOK_DEADLINE}s"
    except requests.Timeout as e:
        logger.warning("webhook %s failed: %s", webhook_id, type(e).__name__)
        return None, f"no answer within {WEBHOOK_TIMEOUT}s"
    except requests.ConnectionError as e:
        logger.warning("webhook %s failed: %s", webhook_id, type(e).__name__)
        return None, "could not connect"
    except requests.RequestException as e:
        logger.warning("webhook %s failed: %s", webhook_id, type(e).__name__)
        return None, "the request failed"
    # redirects are not followed, so a 3xx did not reach the receiver either
    if not is_delivered(resp.status_code):
        logger.warning("webhook %s returned %s", webhook_id, resp.status_code)
    return resp.status_code, None


def post_webhooks(targets, body: bytes, event: str) -> None:
    """POST the body to every (webhook id, url, secret) target"""

    for webhook_id, url, secret in targets:
        send_webhook(webhook_id, url, secret, body, event)


def run_in_background(func, *args) -> None:
    """Run func without holding up the upload request

    gunicorn's gevent worker patches threading, so a socketio background task
    (a greenlet) runs. flask --debug run does not patch, and a greenlet started
    from its request thread never runs, so a thread is used there instead. In a
    thread WEBHOOK_DEADLINE is not enforced, only WEBHOOK_TIMEOUT per read.
    """

    if gevent.monkey.is_module_patched("threading"):
        socketio.start_background_task(func, *args)
    else:
        threading.Thread(target=func, args=args, daemon=True).start()


def send_measurement_webhooks(cell_id, measurements: list) -> None:
    """Queue webhooks for a cell after an upload is saved

    Args:
        cell_id: Cell the measurements belong to
        measurements: measurement_received payloads saved in this upload

    Never raises, so the upload response is not affected.
    """

    try:
        webhooks = Webhook.get_enabled_by_cell(cell_id)
        if not webhooks:
            return
        payload = {"cellId": cell_id, "measurements": measurements}
        body = json.dumps(payload, default=str).encode()
        targets = [(w.id, w.url, w.secret) for w in webhooks]
        run_in_background(post_webhooks, targets, body, "measurement_received")
    except Exception as e:
        logger.error("error queueing webhooks for cell %s: %s", cell_id, e)
