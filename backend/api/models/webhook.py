import secrets

from ..models import db


class Webhook(db.Model):
    """URL that gets a POST with the measurement after each upload for a cell"""

    __tablename__ = "webhook"

    id = db.Column(db.Integer, primary_key=True)
    cell_id = db.Column(
        db.Integer,
        db.ForeignKey("cell.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    user_id = db.Column(db.Uuid(), db.ForeignKey("user.id", ondelete="CASCADE"))
    url = db.Column(db.Text(), nullable=False)
    secret = db.Column(db.Text(), nullable=False)
    enabled = db.Column(db.Boolean(), default=True, nullable=False)
    created_at = db.Column(db.DateTime, default=db.func.now())

    def __init__(self, cell_id, url, user_id=None, enabled=True, secret=None):
        self.cell_id = cell_id
        self.url = url
        self.user_id = user_id
        self.enabled = enabled
        # receivers use the secret to check the signature header
        self.secret = secret or secrets.token_hex(32)

    def __repr__(self):
        return repr(self.url)

    def to_dict(self, include_secret=False):
        data = {
            "id": self.id,
            "cell_id": self.cell_id,
            "url": self.url,
            "enabled": self.enabled,
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }
        if include_secret:
            data["secret"] = self.secret
        return data

    @staticmethod
    def get(id):
        return Webhook.query.filter_by(id=id).first()

    @staticmethod
    def get_by_cell(cell_id):
        return Webhook.query.filter_by(cell_id=cell_id).order_by(Webhook.id).all()

    @staticmethod
    def count_by_cell(cell_id):
        return Webhook.query.filter_by(cell_id=cell_id).count()

    @staticmethod
    def get_enabled_by_cell(cell_id):
        return Webhook.query.filter_by(cell_id=cell_id, enabled=True).all()

    def save(self):
        db.session.add(self)
        db.session.commit()

    def delete(self):
        db.session.delete(self)
        db.session.commit()
