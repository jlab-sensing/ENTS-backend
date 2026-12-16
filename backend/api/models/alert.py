from datetime import timedelta

from ..models import db

# Shortest time between two notifications of one alert, so a value that hovers
# around the threshold does not send one on every upload
ALERT_COOLDOWN = timedelta(minutes=15)

# Measurements kept in the power_data and teros_data tables, with the units
# shown on the dashboard. All others are looked up in the sensor table.
BUILTIN_UNITS = {
    "power": {"voltage": "mV", "current": "µA"},
    "teros12": {"vwc": "%", "temp": "C", "ec": "µS/cm"},
}


class Alert(db.Model):
    """Notifies a url when a measurement of a cell crosses a threshold"""

    __tablename__ = "alert"
    __table_args__ = (
        db.Index("idx_alert_cell_id", "cell_id"),
        db.Index("idx_alert_user_id", "user_id"),
    )

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(
        db.Uuid(), db.ForeignKey("user.id", ondelete="CASCADE"), nullable=False
    )
    cell_id = db.Column(
        db.Integer, db.ForeignKey("cell.id", ondelete="CASCADE"), nullable=False
    )
    sensor = db.Column(db.Text(), nullable=False)
    measurement = db.Column(db.Text(), nullable=False)
    condition = db.Column(db.Text(), nullable=False)
    threshold = db.Column(db.Float(), nullable=False)
    url = db.Column(db.Text(), nullable=False)
    enabled = db.Column(db.Boolean(), default=True, nullable=False)
    # True from when a notification is sent until the value recovers
    triggered = db.Column(db.Boolean(), default=False, nullable=False)
    last_reading_ts = db.Column(db.DateTime)
    last_triggered_ts = db.Column(db.DateTime)

    cell = db.relationship("Cell")

    def __repr__(self):
        return f"Alert(id={self.id!r}, cell_id={self.cell_id!r})"

    def save(self):
        db.session.add(self)
        db.session.commit()

    def delete(self):
        db.session.delete(self)
        db.session.commit()

    def update_state(self, value, ts) -> bool:
        """Record a reading and return whether a notification should be sent

        A crossing during the cooldown is not marked as triggered, so it is
        still reported if the value is past the threshold once it ends.
        """
        if self.last_reading_ts is not None and ts < self.last_reading_ts:
            return False
        self.last_reading_ts = ts

        if self.condition == "above":
            past_threshold = value > self.threshold
        else:
            past_threshold = value < self.threshold

        if not past_threshold:
            self.triggered = False
            return False
        if self.triggered:
            return False
        if (
            self.last_triggered_ts is not None
            and ts - self.last_triggered_ts < ALERT_COOLDOWN
        ):
            return False

        self.triggered = True
        self.last_triggered_ts = ts
        return True
