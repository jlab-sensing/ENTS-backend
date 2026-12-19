import json

from flask_restful import Resource
from flask import request
from ..auth.auth import authenticate_apikey_or_jwt
from ..models.cell import Cell as CellModel
from ..models.webhook import Webhook as WebhookModel
from ..models import db
from ..utils.webhooks import (
    MAX_WEBHOOKS_PER_CELL,
    is_delivered,
    is_public_host,
    is_valid_webhook_url,
    send_webhook,
)


def get_owned_cell(user, cell_id):
    """Return (cell, None) if the user owns the cell, else (None, error)"""
    cell = CellModel.get(cell_id)
    if not cell:
        return None, ({"message": "Cell not found"}, 404)
    if cell.user_id != user.id:
        return None, ({"message": "Only the cell owner can manage webhooks"}, 403)
    return cell, None


def get_json_object():
    """Return the request body if it is a JSON object, else None"""
    json_data = request.get_json(silent=True)
    if json_data is None:
        return {}
    return json_data if isinstance(json_data, dict) else None


def get_owned_webhook(user, cell_id, webhook_id):
    """Return (webhook, None) if the user owns its cell, else (None, error)"""
    cell, error = get_owned_cell(user, cell_id)
    if error:
        return None, error

    webhook = WebhookModel.get(webhook_id)
    if not webhook or webhook.cell_id != cell.id:
        return None, ({"message": "Webhook not found"}, 404)
    return webhook, None


class CellWebhooks(Resource):
    """Resource for listing and creating webhooks of a cell"""

    method_decorators = {
        "get": [authenticate_apikey_or_jwt],
        "post": [authenticate_apikey_or_jwt],
    }

    def get(self, user, cell_id):
        """List webhooks for a cell (without secrets)"""
        cell, error = get_owned_cell(user, cell_id)
        if error:
            return error

        return [w.to_dict() for w in WebhookModel.get_by_cell(cell.id)]

    def post(self, user, cell_id):
        """Create a webhook; the secret is only returned here"""
        cell, error = get_owned_cell(user, cell_id)
        if error:
            return error
        if WebhookModel.count_by_cell(cell.id) >= MAX_WEBHOOKS_PER_CELL:
            limit = MAX_WEBHOOKS_PER_CELL
            return {"message": f"a cell can have at most {limit} webhooks"}, 400

        json_data = get_json_object()
        if json_data is None:
            return {"message": "request body must be a JSON object"}, 400
        url = json_data.get("url")
        if not is_valid_webhook_url(url):
            return {"message": "url must be a valid http or https url"}, 400

        enabled = json_data.get("enabled", True)
        if not isinstance(enabled, bool):
            return {"message": "enabled must be a boolean"}, 400
        # private hosts are skipped when sending, so say so now instead
        if not is_public_host(url.strip()):
            return {"message": "url must point to a public host"}, 400

        webhook = WebhookModel(
            cell_id=cell.id, url=url.strip(), user_id=user.id, enabled=enabled
        )
        webhook.save()

        return webhook.to_dict(include_secret=True), 201


class CellWebhookDetail(Resource):
    """Resource for updating and deleting a single webhook of a cell"""

    method_decorators = {
        "put": [authenticate_apikey_or_jwt],
        "delete": [authenticate_apikey_or_jwt],
    }

    def put(self, user, cell_id, webhook_id):
        """Update the url and/or enabled flag of a webhook"""
        webhook, error = get_owned_webhook(user, cell_id, webhook_id)
        if error:
            return error

        json_data = get_json_object()
        if json_data is None:
            return {"message": "request body must be a JSON object"}, 400
        if "url" in json_data and not is_valid_webhook_url(json_data["url"]):
            return {"message": "url must be a valid http or https url"}, 400
        if "enabled" in json_data and not isinstance(json_data["enabled"], bool):
            return {"message": "enabled must be a boolean"}, 400
        if "url" in json_data and not is_public_host(json_data["url"].strip()):
            return {"message": "url must point to a public host"}, 400

        if "url" in json_data:
            webhook.url = json_data["url"].strip()
        if "enabled" in json_data:
            webhook.enabled = json_data["enabled"]

        webhook.save()
        return webhook.to_dict()

    def delete(self, user, cell_id, webhook_id):
        """Delete a webhook"""
        webhook, error = get_owned_webhook(user, cell_id, webhook_id)
        if error:
            return error

        webhook.delete()
        return {"message": "Webhook deleted successfully"}


class CellWebhookTest(Resource):
    """Resource for sending a test POST to one webhook of a cell"""

    method_decorators = {"post": [authenticate_apikey_or_jwt]}

    def post(self, user, cell_id, webhook_id):
        """Send an empty measurements list right away and report what happened

        Works on a webhook that is off too, so it can be checked before use.
        """
        webhook, error = get_owned_webhook(user, cell_id, webhook_id)
        if error:
            return error

        body = json.dumps({"cellId": webhook.cell_id, "measurements": []}).encode()
        webhook_id, url, secret = webhook.id, webhook.url, webhook.secret
        # give the db connection back before waiting on the receiver
        db.session.close()
        status, reason = send_webhook(webhook_id, url, secret, body, "test")
        ok = not reason and is_delivered(status)
        if reason:
            message = f"Not delivered: {reason}"
        elif ok:
            message = f"Delivered, your server answered {status}"
        else:
            message = f"Your server answered {status}"
        return {"ok": ok, "status": status, "message": message}
