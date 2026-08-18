"""Initial anonymous session and attempt tables."""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0001_initial"
down_revision: str | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "sessions",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("max_progress", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("downvote_streak", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("perfect_reached", sa.Boolean(), nullable=False, server_default=sa.false()),
    )
    op.create_table(
        "attempts",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("session_id", sa.String(36), sa.ForeignKey("sessions.id", ondelete="CASCADE"), nullable=False),
        sa.Column("joke_id", sa.String(80), nullable=False),
        sa.Column("round_number", sa.Integer(), nullable=False),
        sa.Column("state", sa.String(24), nullable=False),
        sa.Column("selection_reason", sa.Text(), nullable=False),
        sa.Column("rating", sa.String(8), nullable=True),
        sa.Column("rating_source", sa.String(16), nullable=True),
        sa.Column("gesture_confidence", sa.Float(), nullable=True),
        sa.Column("rating_request_id", sa.String(36), nullable=True),
        sa.Column("reaction", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("rated_at", sa.DateTime(timezone=True), nullable=True),
        sa.UniqueConstraint("session_id", "joke_id", name="uq_attempt_session_joke"),
        sa.UniqueConstraint("session_id", "round_number", name="uq_attempt_session_round"),
        sa.UniqueConstraint("rating_request_id", name="uq_attempt_rating_request"),
    )
    op.create_index("ix_attempts_session_id", "attempts", ["session_id"])


def downgrade() -> None:
    op.drop_index("ix_attempts_session_id", table_name="attempts")
    op.drop_table("attempts")
    op.drop_table("sessions")

