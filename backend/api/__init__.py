"""API module

Configures endpoints for DB

"""

import logging
import os
from flask import Flask
from flask_sqlalchemy import SQLAlchemy
from flask_marshmallow import Marshmallow
from flask_cors import CORS
from flask_migrate import Migrate
from flask_restful import Api
from flask_bcrypt import Bcrypt
from flask_session import Session
from authlib.integrations.flask_client import OAuth
from .config import DevelopmentConfig, ProductionConfig, TestingConfig
from .conn import dburl
from flask_socketio import SocketIO
import click

db = SQLAlchemy()
ma = Marshmallow()
migrate = Migrate()
bcrypt = Bcrypt()
server_session = Session()
oauth = OAuth()
socketio = SocketIO(
    async_mode="gevent",
    cors_allowed_origins="*",
    ping_timeout=60,
    ping_interval=25,
    logger=os.getenv("SOCKETIO_LOGGER", "False").lower() == "true",
    engineio_logger=os.getenv("SOCKETIO_LOGGER", "False").lower() == "true",
)


def configure_upload_logging() -> None:
    """Show uploaded measurements in the server output

    Uploads are logged at INFO under "api.uploads" in every environment. A
    handler is only added when nothing else has configured logging, so the
    output is not duplicated when a handler already exists.
    """
    upload_logger = logging.getLogger("api.uploads")
    upload_logger.setLevel(logging.INFO)
    if not upload_logger.hasHandlers():
        handler = logging.StreamHandler()
        handler.setFormatter(logging.Formatter("[%(asctime)s] %(name)s: %(message)s"))
        upload_logger.addHandler(handler)


def create_app(debug: bool = False) -> Flask:
    """init flask app"""
    configure_upload_logging()
    app = Flask(__name__)
    app.secret_key = os.getenv("APP_SECRET_KEY")
    # handle config type
    config_type_str = os.getenv("CONFIG_TYPE", default="Development")
    if config_type_str == "Development":
        config_type = DevelopmentConfig
    elif config_type_str == "Production":
        config_type = ProductionConfig
    elif config_type_str == "Testing":
        config_type = TestingConfig
    else:
        raise ValueError(f"Invalid config type: {config_type_str}")
    app.config.from_object(config_type)
    app.config["SQLALCHEMY_DATABASE_URI"] = (
        os.getenv("TEST_SQLALCHEMY_DATABASE_URI")
        if os.getenv("TEST_SQLALCHEMY_DATABASE_URI")
        else dburl
    )
    db.init_app(app)
    ma.init_app(app)
    migrate.init_app(app, db)
    oauth.init_app(app)
    bcrypt.init_app(app)

    CORS(app, resources={r"/*": {"methods": "*"}})
    socketio.init_app(app)

    DEBUG_SOCKETIO = os.getenv("DEBUG_SOCKETIO", "False").lower() == "true"

    @socketio.on("connect")
    def handle_connect():
        if DEBUG_SOCKETIO:
            from flask import request

            print(f"[socketio] client connected: {request.sid}")

    @socketio.on("disconnect")
    def handle_disconnect():
        if DEBUG_SOCKETIO:
            from flask import request

            print(f"[socketio] client disconnected: {request.sid}")

    @socketio.on("subscribe_cells")
    def handle_subscribe_cells(data):
        from flask_socketio import join_room

        cell_ids = data.get("cellIds", [])
        if DEBUG_SOCKETIO:
            from flask import request

            print(f"[socketio] {request.sid} subscribed to {len(cell_ids)} cells")
        for cell_id in cell_ids:
            join_room(f"cell_{cell_id}")

    @socketio.on("unsubscribe_cells")
    def handle_unsubscribe_cells(data):
        from flask_socketio import leave_room

        cell_ids = data.get("cellIds", [])
        if DEBUG_SOCKETIO:
            from flask import request

            print(f"[socketio] {request.sid} unsubscribed from {len(cell_ids)} cells")
        for cell_id in cell_ids:
            leave_room(f"cell_{cell_id}")

    api = Api(app, prefix="/api")
    server_session.init_app(app)
    app.config.from_prefixed_env()

    """-routing-"""
    app.app_context().push()
    from .resources.health_check import Health_Check
    from .resources.cell_id import Cell_Id
    from .resources.power_data import Power_Data
    from .resources.teros_data import Teros_Data
    from .resources.sensor_data import SensorData
    from .resources.sensor_data_json import SensorData_Json
    from .resources.cell import Cell
    from .resources.session import Session_r
    from .resources.users_data import User_Data
    from .resources.data_availability import DataAvailability
    from .resources.sensor_catalog import SensorCatalog
    from .resources.equation_validate import EquationValidate
    from .resources.proto_decode import ProtoDecode
    from .resources.cell_sensors import Cell_Sensors
    from .resources.cell_statistics import Cell_Statistics
    from .resources.tag import Tag, TagDetail
    from .resources.cell_tags import CellTags, CellTagDetail, CellsByTag
    from .resources.cell_users import CellUsers, CellUserDetail, CellByUser, CellShare
    from .resources.logger import Logger
    from .resources.apikey import ApiKey
    from .resources.statistics import Statistics
    from .resources.logger_downlink import LoggerDownlink
    from .resources.cell_uptime_alert import CellUptimeAlert

    from .auth.routes import auth

    api.add_resource(Health_Check, "/")
    api.add_resource(Statistics, "/statistics/", "/stats/")
    api.add_resource(Cell, "/cell/", "/cell/<int:cellId>")
    api.add_resource(Cell_Id, "/cell/id")
    api.add_resource(Cell_Sensors, "/cell/<int:cell_id>/sensors")
    api.add_resource(Cell_Statistics, "/cell/<int:cell_id>/statistics")
    api.add_resource(Logger, "/logger/", "/logger/<int:logger_id>")
    api.add_resource(Power_Data, "/power/", "/power/<int:cell_id>")
    api.add_resource(Teros_Data, "/teros/", "/teros/<int:cell_id>")
    api.add_resource(SensorData, "/sensor/")
    api.add_resource(SensorData_Json, "/sensor_json/")
    api.add_resource(DataAvailability, "/data-availability/")
    api.add_resource(SensorCatalog, "/catalog/sensors")
    api.add_resource(EquationValidate, "/equations/validate")
    api.add_resource(ProtoDecode, "/proto/decode")
    api.add_resource(Session_r, "/session")
    api.add_resource(User_Data, "/user")
    api.add_resource(ApiKey, "/apikey/")
    api.add_resource(LoggerDownlink, "/logger/<int:logger_id>/downlink")
    api.add_resource(CellUptimeAlert, "/cell/<int:cell_id>/uptime-alert")

    # Tag management endpoints
    api.add_resource(Tag, "/tag/")
    api.add_resource(TagDetail, "/tag/<int:tag_id>")

    # Cell-Tag relationship endpoints
    api.add_resource(CellTags, "/cell/<int:cell_id>/tags")
    api.add_resource(CellTagDetail, "/cell/<int:cell_id>/tags/<int:tag_id>")
    api.add_resource(CellsByTag, "/tags/<int:tag_id>/cells")

    # Cell-User relationship endpoints
    api.add_resource(CellUsers, "/cell/<int:cell_id>/users")
    api.add_resource(CellUserDetail, "/cell/<int:cell_id>/users/<int:user_id>")
    api.add_resource(CellByUser, "/users/<int:user_id>/cells")
    api.add_resource(CellShare, "/cell/<int:cell_id>/share")

    app.register_blueprint(auth, url_prefix="/api")

    @app.cli.command("check-uptime")
    def check_uptime_command():
        """Check configured cell uptime rules once; suitable for cron."""
        from .utils.uptime import check_uptime_alerts

        events = check_uptime_alerts()
        click.echo(f"Recorded {len(events)} uptime transition(s)")

    return app
