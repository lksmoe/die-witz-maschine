from datetime import UTC, datetime

from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship


def utc_now() -> datetime:
    return datetime.now(UTC)


class Base(DeclarativeBase):
    pass


class JokeSession(Base):
    __tablename__ = "sessions"

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)
    max_progress: Mapped[int] = mapped_column(Integer, default=0)
    downvote_streak: Mapped[int] = mapped_column(Integer, default=0)
    perfect_reached: Mapped[bool] = mapped_column(Boolean, default=False)
    attempts: Mapped[list["Attempt"]] = relationship(
        back_populates="session", cascade="all, delete-orphan", order_by="Attempt.round_number"
    )


class Attempt(Base):
    __tablename__ = "attempts"
    __table_args__ = (
        UniqueConstraint("session_id", "joke_id", name="uq_attempt_session_joke"),
        UniqueConstraint("session_id", "round_number", name="uq_attempt_session_round"),
        UniqueConstraint("rating_request_id", name="uq_attempt_rating_request"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    session_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("sessions.id", ondelete="CASCADE"), index=True
    )
    joke_id: Mapped[str] = mapped_column(String(80))
    round_number: Mapped[int] = mapped_column(Integer)
    state: Mapped[str] = mapped_column(String(24), default="pending")
    selection_reason: Mapped[str] = mapped_column(Text)
    rating: Mapped[str | None] = mapped_column(String(8), nullable=True)
    rating_source: Mapped[str | None] = mapped_column(String(16), nullable=True)
    gesture_confidence: Mapped[float | None] = mapped_column(Float, nullable=True)
    rating_request_id: Mapped[str | None] = mapped_column(String(36), nullable=True)
    reaction: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    rated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    session: Mapped[JokeSession] = relationship(back_populates="attempts")
