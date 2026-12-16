"""POST /api/proto/decode — decode ENTS measurement protobuf payloads."""

import base64
import binascii
import re

from ents.proto import decode_measurement
from ents.proto.sensor import parse_sensor_measurement
from flask import request
from flask_restful import Resource
from google.protobuf.message import DecodeError

SUPPORTED_MESSAGE_TYPES = (
    "auto",
    "measurement_v2",
    "measurement_v1",
)

SUPPORTED_ENCODINGS = ("hex", "base64")

_LOG_PAYLOAD_RE = re.compile(r"payload=([0-9a-fA-F]+)")


def _extract_payload_bytes(raw_payload: str, encoding: str) -> bytes:
    """Parse hex or base64 payload text into raw bytes.

    Supports raw docker log lines containing ``payload=<hex>`` as well as
    hex strings with spaces, colons, newlines, or ``0x`` prefixes.
    """
    text = raw_payload.strip()
    if not text:
        raise ValueError("Payload cannot be empty")

    if encoding == "hex":
        match = _LOG_PAYLOAD_RE.search(text)
        if match:
            after = text[match.end() :].lstrip()
            if after.startswith("..."):
                raise ValueError(
                    "Logged payload is truncated; please provide the complete payload"
                )
            text = match.group(1)
        else:
            text = re.sub(r"0x", "", text, flags=re.IGNORECASE)
            text = re.sub(r"[\s:_-]+", "", text)

        if not text:
            raise ValueError("Hex payload cannot be empty")
        try:
            return bytes.fromhex(text)
        except ValueError as exc:
            raise ValueError(f"Invalid hex payload: {exc}") from exc

    if encoding == "base64":
        compact = re.sub(r"\s+", "", text)
        try:
            return base64.b64decode(compact, validate=True)
        except (binascii.Error, ValueError) as exc:
            raise ValueError(f"Invalid base64 payload: {exc}") from exc

    raise ValueError(
        f"Unsupported encoding '{encoding}'. "
        f"Expected one of: {', '.join(SUPPORTED_ENCODINGS)}"
    )


def _sanitize_decoded(value):
    """Convert non-JSON-serializable objects (e.g. Python type objects) to strings."""
    if isinstance(value, type):
        return value.__name__
    if isinstance(value, bytes):
        return value.hex()
    if isinstance(value, dict):
        return {k: _sanitize_decoded(v) for k, v in value.items()}
    if isinstance(value, list):
        return [_sanitize_decoded(item) for item in value]
    return value


def _decode_v2(data: bytes) -> dict:
    decoded = parse_sensor_measurement(data)
    if not decoded.get("measurements"):
        raise ValueError("No sensor measurements found in v2 payload")
    return _sanitize_decoded(decoded)


def _decode_v1(data: bytes) -> dict:
    decoded = decode_measurement(data, raw=False)
    return _sanitize_decoded(decoded)


def decode_proto_payload(
    raw_payload: str,
    encoding: str = "hex",
    message_type: str = "auto",
) -> dict:
    """Decode an ENTS measurement protobuf payload into a JSON-serializable dict."""
    if message_type not in SUPPORTED_MESSAGE_TYPES:
        raise ValueError(
            f"Unsupported message_type '{message_type}'. "
            f"Expected one of: {', '.join(SUPPORTED_MESSAGE_TYPES)}"
        )

    payload_bytes = _extract_payload_bytes(raw_payload, encoding)

    if message_type == "measurement_v2":
        return {
            "messageType": "measurement_v2",
            "byteLength": len(payload_bytes),
            "decoded": _decode_v2(payload_bytes),
        }

    if message_type == "measurement_v1":
        return {
            "messageType": "measurement_v1",
            "byteLength": len(payload_bytes),
            "decoded": _decode_v1(payload_bytes),
        }

    # Auto-detect between v1 (Measurement) and v2 (RepeatedSensorMeasurements)
    matches = {}
    errors = []
    for candidate, decoder in (
        ("measurement_v1", _decode_v1),
        ("measurement_v2", _decode_v2),
    ):
        try:
            matches[candidate] = decoder(payload_bytes)
        except (DecodeError, KeyError, ValueError, TypeError) as exc:
            errors.append(f"{candidate}: {exc}")

    if len(matches) == 1:
        candidate, decoded = next(iter(matches.items()))
        return {
            "messageType": candidate,
            "byteLength": len(payload_bytes),
            "decoded": decoded,
        }

    if len(matches) > 1:
        raise ValueError(
            "Ambiguous payload matches both v1 and v2 schemas; "
            "please select the message type explicitly"
        )

    raise ValueError(
        "Unable to auto-detect measurement protobuf message (" + "; ".join(errors) + ")"
    )


class ProtoDecode(Resource):
    def post(self):
        body = request.get_json(silent=True)
        if body is None:
            body = {}
        if not isinstance(body, dict):
            return {"error": "Request body must be a JSON object"}, 400
        payload = body.get("payload")
        if not isinstance(payload, str):
            return {"error": "payload must be a string"}, 400

        encoding = body.get("encoding", "hex")
        if not isinstance(encoding, str):
            return {"error": "encoding must be a string"}, 400

        message_type = body.get("message_type", "auto")
        if not isinstance(message_type, str):
            return {"error": "message_type must be a string"}, 400

        try:
            result = decode_proto_payload(
                raw_payload=payload,
                encoding=encoding,
                message_type=message_type,
            )
        except (DecodeError, KeyError, ValueError, TypeError) as exc:
            return {"error": str(exc)}, 400

        return result, 200
