"""Uptime rules and durable transition events for cells."""

from ..models import db


class UptimeAlert(db.Model):
    __tablename__ = "uptime_alert"
    __table_args__ = (
        db.UniqueConstraint("user_id", "cell_id", name="uq_uptime_alert_user_cell"),
        db.CheckConstraint("threshold_hours > 0", name="ck_uptime_threshold_positive"),
        db.CheckConstraint(
            "state IN ('unknown', 'healthy', 'overdue')",
            name="ck_uptime_alert_state",
        ),
    )

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(
        db.Uuid(), db.ForeignKey("user.id", ondelete="CASCADE"), nullable=False
    )
    cell_id = db.Column(
        db.Integer,
        db.ForeignKey("cell.id", ondelete="CASCADE"),
        nullable=False,
    )
    threshold_hours = db.Column(db.Integer, nullable=False, default=24)
    state = db.Column(db.String(16), nullable=False, default="unknown")
    enabled = db.Column(db.Boolean, nullable=False, default=True)
    last_transition_at = db.Column(db.DateTime)


class UptimeEvent(db.Model):
    __tablename__ = "uptime_event"
    __table_args__ = (
        db.CheckConstraint(
            "kind IN ('overdue', 'recovered')", name="ck_uptime_event_kind"
        ),
    )

    id = db.Column(db.Integer, primary_key=True)
    alert_id = db.Column(
        db.Integer, db.ForeignKey("uptime_alert.id", ondelete="CASCADE"), nullable=False
    )
    kind = db.Column(db.String(16), nullable=False)
    created_at = db.Column(db.DateTime, nullable=False)
    delivered_at = db.Column(db.DateTime)
