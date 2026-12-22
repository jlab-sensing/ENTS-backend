"""Add cell uptime rules and durable transition events.

Revision ID: 1b4a7c9d5550
Revises: 8f2c3d1e9a5b
"""

from alembic import op
import sqlalchemy as sa

revision = "1b4a7c9d5550"
down_revision = "8f2c3d1e9a5b"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "uptime_alert",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("cell_id", sa.Integer(), nullable=False),
        sa.Column("threshold_hours", sa.Integer(), nullable=False),
        sa.Column("state", sa.String(length=16), nullable=False),
        sa.Column("enabled", sa.Boolean(), nullable=False),
        sa.Column("last_transition_at", sa.DateTime()),
        sa.ForeignKeyConstraint(["user_id"], ["user.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["cell_id"], ["cell.id"], ondelete="CASCADE"),
        sa.UniqueConstraint("user_id", "cell_id", name="uq_uptime_alert_user_cell"),
        sa.CheckConstraint("threshold_hours > 0", name="ck_uptime_threshold_positive"),
        sa.CheckConstraint(
            "state IN ('unknown', 'healthy', 'overdue')",
            name="ck_uptime_alert_state",
        ),
    )
    op.create_table(
        "uptime_event",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("alert_id", sa.Integer(), nullable=False),
        sa.Column("kind", sa.String(length=16), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("delivered_at", sa.DateTime()),
        sa.ForeignKeyConstraint(["alert_id"], ["uptime_alert.id"], ondelete="CASCADE"),
        sa.CheckConstraint(
            "kind IN ('overdue', 'recovered')", name="ck_uptime_event_kind"
        ),
    )
    op.create_index("idx_uptime_event_pending", "uptime_event", ["delivered_at"])


def downgrade():
    op.drop_index("idx_uptime_event_pending", table_name="uptime_event")
    op.drop_table("uptime_event")
    op.drop_table("uptime_alert")
