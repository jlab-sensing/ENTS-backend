"""Send cell webhooks after a measurement is saved

Each enabled webhook for the cell gets a POST with the same payload as the
measurement_received socketio event. Requests are sent in a background task so
a slow or broken webhook never slows down or fails the upload.
"""

import hashlib
import hmac
import ipaddress
import json
import logging
import socket
from urllib.parse import urlparse

import requests

from .. import socketio
from ..models.webhook import Webhook

logger = logging.getLogger(__name__)

WEBHOOK_TIMEOUT = 5
EVENT_HEADER = "X-ENTS-Event"
SIGNATURE_HEADER = "X-ENTS-Signature"


def is_valid_webhook_url(url) -> bool:
    """Check the url is http(s) and has a host"""

    if not isinstance(url, str):
        return False
    parsed = urlparse(url.strip())
    return parsed.scheme in ("http", "https") and bool(parsed.hostname)


def is_public_host(url: str) -> bool:
    """Check every address the host resolves to is public

    Stops webhooks from reaching the server's own network (localhost, the
    database container, cloud metadata addresses).
    """

    host = urlparse(url).hostname
    if not host:
        return False
    try:
        infos = socket.getaddrinfo(host, None)
    except (socket.gaierror, UnicodeError):
        return False
    for info in infos:
        addr = ipaddress.ip_address(info[4][0])
        if not addr.is_global:
            return False
    return True


def sign_payload(secret: str, body: bytes) -> str:
    """HMAC-SHA256 of the body with the webhook secret"""

    digest = hmac.new(secret.encode(), body, hashlib.sha256).hexdigest()
    return f"sha256={digest}"


def post_webhooks(targets, body: bytes, event: str) -> None:
    """POST the body to every (url, signature) target, logging failures"""

    for url, signature in targets:
        if not is_public_host(url):
            logger.warning("webhook skipped, host is not public: %s", url)
            continue
        try:
            resp = requests.post(
                url,
                data=body,
                headers={
                    "Content-Type": "application/json",
                    EVENT_HEADER: event,
                    SIGNATURE_HEADER: signature,
                },
                timeout=WEBHOOK_TIMEOUT,
                allow_redirects=False,
            )
            if resp.status_code >= 400:
                logger.warning("webhook %s returned %s", url, resp.status_code)
        except requests.RequestException as e:
            logger.warning("webhook %s failed: %s", url, e)


def send_measurement_webhooks(cell_id, measurement_data: dict) -> None:
    """Queue webhooks for a cell after a measurement is saved

    Never raises, so the upload response is not affected.
    """

    try:
        webhooks = Webhook.get_enabled_by_cell(cell_id)
        if not webhooks:
            return
        body = json.dumps(measurement_data, default=str).encode()
        targets = [(w.url, sign_payload(w.secret, body)) for w in webhooks]
        socketio.start_background_task(
            post_webhooks, targets, body, "measurement_received"
        )
    except Exception as e:
        logger.error("error queueing webhooks for cell %s: %s", cell_id, e)
