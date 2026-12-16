"""Check threshold alerts after a measurement is saved"""

import ipaddress
import logging
import math
import socket
import threading
from datetime import datetime, timedelta
from urllib.parse import urlsplit

import requests
from requests.adapters import HTTPAdapter

from ..models import db
from ..models.alert import Alert

logger = logging.getLogger(__name__)

REQUEST_TIMEOUT = 5
# Readings further ahead than this come from a logger with a wrong clock. Using
# one would make every correct reading after it look old.
MAX_CLOCK_AHEAD = timedelta(hours=1)


class PinnedHostAdapter(HTTPAdapter):
    """Checks the certificate for a host when the URL has its IP address"""

    def __init__(self, host):
        # certificates do not have the trailing dot a host can end with
        self.host = host.rstrip(".")
        super().__init__()

    def init_poolmanager(self, *args, **kwargs):
        super().init_poolmanager(
            *args, server_hostname=self.host, assert_hostname=self.host, **kwargs
        )


def find_public_address(url: str) -> str | None:
    """Resolve the host of an http(s) url to a public IP address

    Stops alerts from reaching the server's own network, such as localhost, the
    database or cloud metadata addresses.

    Returns:
        The address, or None if the url is invalid or any address of the host is
        not public.
    """
    try:
        parsed = urlsplit(url)
        if parsed.scheme not in ("http", "https") or not parsed.hostname:
            return None
        infos = socket.getaddrinfo(parsed.hostname, parsed.port)
    except (ValueError, OSError):
        return None
    addresses = [ipaddress.ip_address(info[4][0]) for info in infos]
    if not all(addr.is_global and not addr.is_multicast for addr in addresses):
        return None
    # IPv4 first, since not every server can reach IPv6 addresses
    return str(min(addresses, key=lambda addr: addr.version))


def is_public_url(url: str) -> bool:
    return find_public_address(url) is not None


def send_alert(url: str, payload: dict) -> None:
    """POST an alert. Failures are logged and not retried."""
    try:
        request = requests.Request("POST", url, json=payload).prepare()
        address = find_public_address(request.url)
        if address is None:
            logger.warning("alert %s not sent, url is not public", payload["alertId"])
            return

        # Connect to the address that was checked. Looking up the host again
        # could give a private one.
        parsed = urlsplit(request.url)
        port = f":{parsed.port}" if parsed.port else ""
        ip = f"[{address}]" if ":" in address else address
        request.headers["Host"] = parsed.netloc.rpartition("@")[2]
        request.url = parsed._replace(netloc=f"{ip}{port}").geturl()

        with requests.Session() as session:
            # a proxy from the environment would do its own lookup
            session.trust_env = False
            session.mount("https://", PinnedHostAdapter(parsed.hostname))
            with session.send(
                request, timeout=REQUEST_TIMEOUT, allow_redirects=False, stream=True
            ) as resp:
                if not resp.ok:
                    logger.warning(
                        "alert %s got status %s", payload["alertId"], resp.status_code
                    )
    except requests.RequestException as e:
        logger.warning("alert %s failed: %s", payload["alertId"], type(e).__name__)


def _is_number(value) -> bool:
    return (
        isinstance(value, (int, float))
        and not isinstance(value, bool)
        and math.isfinite(value)
    )


def check_alerts(cell_id: int, sensor: str, data: dict, ts: datetime) -> None:
    """Send the alerts of a cell that are crossed by a saved measurement

    Never raises, since the measurement is already saved and an error would make
    the logger upload it again.

    Args:
        cell_id: Cell the measurement belongs to
        sensor: Sensor name, see BUILTIN_UNITS and Sensor.name
        data: Value of each measurement
        ts: Time of the measurement
    """
    try:
        values = {name: value for name, value in data.items() if _is_number(value)}
        if not values or ts > datetime.now() + MAX_CLOCK_AHEAD:
            return

        # Locked so two uploads at once cannot both see the same crossing
        alerts = (
            Alert.query.filter_by(cell_id=cell_id, sensor=sensor, enabled=True)
            .filter(Alert.measurement.in_(values))
            .order_by(Alert.id)
            .with_for_update()
            .all()
        )
        if not alerts:
            return

        crossed = []
        for alert in alerts:
            value = values[alert.measurement]
            if alert.update_state(value, ts):
                payload = {
                    "type": "alert_triggered",
                    "alertId": alert.id,
                    "cellId": alert.cell_id,
                    "sensor": alert.sensor,
                    "measurement": alert.measurement,
                    "condition": alert.condition,
                    "threshold": alert.threshold,
                    "value": value,
                    "timestamp": ts.timestamp(),
                }
                crossed.append((alert.url, payload))
        db.session.commit()

        # In the background so a slow url does not hold up the upload
        for args in crossed:
            threading.Thread(target=send_alert, args=args, daemon=True).start()
    except Exception:
        db.session.rollback()
        logger.exception("error checking alerts for cell %s", cell_id)


def check_power_alerts(power_data) -> None:
    """Check alerts for a saved PowerData row, in the units of the dashboard"""
    data = {}
    if power_data.voltage is not None:
        data["voltage"] = power_data.voltage * 1e3
    if power_data.current is not None:
        data["current"] = power_data.current * 1e6
    check_alerts(power_data.cell_id, "power", data, power_data.ts)


def check_teros_alerts(teros_data) -> None:
    """Check alerts for a saved TEROSData row, in the units of the dashboard"""
    data = {
        "vwc": teros_data._to_percent_if_fraction(teros_data.vwc),
        "temp": teros_data.temp,
        "ec": teros_data.ec,
    }
    check_alerts(teros_data.cell_id, "teros12", data, teros_data.ts)
