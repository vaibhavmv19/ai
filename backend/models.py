from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy import (
    Boolean,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    JSON,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class SessionState:
    """Canonical lifecycle states for a participant session."""

    NOT_STARTED = "NOT_STARTED"
    IN_PROGRESS = "IN_PROGRESS"
    FINALIZING = "FINALIZING"
    COMPLETED = "COMPLETED"
    VERIFIED = "VERIFIED"

    ALL = (NOT_STARTED, IN_PROGRESS, FINALIZING, COMPLETED, VERIFIED)
    TERMINAL = (COMPLETED, VERIFIED)


class ExperimentState:
    """Lifecycle states for an organizer-created experiment round."""

    DRAFT = "DRAFT"
    ACTIVE = "ACTIVE"
    PAUSED = "PAUSED"
    CLOSED = "CLOSED"

    ALL = (DRAFT, ACTIVE, PAUSED, CLOSED)


class Base(DeclarativeBase):
    pass


class Experiment(Base):
    __tablename__ = "experiments"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    code: Mapped[str] = mapped_column(String(16), unique=True, index=True)
    title: Mapped[str] = mapped_column(String(120), default="Classroom Experiment")
    status: Mapped[str] = mapped_column(
        String(16), default=ExperimentState.DRAFT, index=True
    )
    participant_counter: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    closed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    participants: Mapped[list["ParticipantSession"]] = relationship(
        back_populates="experiment", cascade="all, delete-orphan"
    )


class ParticipantSession(Base):
    __tablename__ = "sessions"
    __table_args__ = (
        UniqueConstraint(
            "experiment_id", "participant_number", name="uq_participant_experiment_number"
        ),
        UniqueConstraint(
            "experiment_id", "client_token", name="uq_participant_experiment_token"
        ),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    experiment_id: Mapped[int | None] = mapped_column(
        Integer,
        ForeignKey("experiments.id", ondelete="CASCADE"),
        nullable=True,
        index=True,
    )
    participant_number: Mapped[int | None] = mapped_column(Integer, nullable=True)
    display_name: Mapped[str | None] = mapped_column(String(64), nullable=True)
    client_token: Mapped[str | None] = mapped_column(String(80), nullable=True)
    # True only for slots pre-created by the organizer's per-participant button.
    invite_slot: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    invite_claimed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    consent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    status: Mapped[str] = mapped_column(
        String(32), default=SessionState.NOT_STARTED, index=True
    )
    video_order: Mapped[list] = mapped_column(JSON, default=list)
    current_index: Mapped[int] = mapped_column(Integer, default=0)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    predictions_frozen_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    verification_submitted_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )

    experiment: Mapped[Experiment | None] = relationship(back_populates="participants")
    events: Mapped[list["Event"]] = relationship(
        back_populates="session", cascade="all, delete-orphan"
    )
    actual_preferences: Mapped[list["ActualPreference"]] = relationship(
        back_populates="session", cascade="all, delete-orphan"
    )
    prediction_snapshots: Mapped[list["PredictionSnapshot"]] = relationship(
        back_populates="session", cascade="all, delete-orphan"
    )
    feature_snapshots: Mapped[list["FeatureSnapshot"]] = relationship(
        back_populates="session", cascade="all, delete-orphan"
    )


class Video(Base):
    __tablename__ = "videos"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    filename: Mapped[str] = mapped_column(String(255), unique=True, index=True)
    category: Mapped[str] = mapped_column(String(80))
    pair_key: Mapped[str] = mapped_column(String(80), index=True)
    pair_label: Mapped[str] = mapped_column(String(120))
    side: Mapped[str] = mapped_column(String(16), default="neutral")
    available: Mapped[bool] = mapped_column(Boolean, default=False)
    duration_seconds: Mapped[float] = mapped_column(Float, default=8.0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class Event(Base):
    __tablename__ = "events"
    __table_args__ = (
        UniqueConstraint("session_id", "client_event_id", name="uq_event_session_client"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    session_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("sessions.id", ondelete="CASCADE"), index=True
    )
    experiment_id: Mapped[int | None] = mapped_column(
        Integer,
        ForeignKey("experiments.id", ondelete="CASCADE"),
        nullable=True,
        index=True,
    )
    video_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("videos.id"), nullable=True, index=True
    )
    event_type: Mapped[str] = mapped_column(String(40), index=True)
    client_event_id: Mapped[str | None] = mapped_column(String(80), nullable=True)
    payload: Mapped[dict] = mapped_column(JSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, index=True
    )

    session: Mapped[ParticipantSession] = relationship(back_populates="events")
    video: Mapped[Video | None] = relationship()


class FeatureSnapshot(Base):
    __tablename__ = "feature_snapshots"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    session_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("sessions.id", ondelete="CASCADE"), index=True
    )
    video_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    features: Mapped[dict] = mapped_column(JSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    session: Mapped[ParticipantSession] = relationship(back_populates="feature_snapshots")


class PredictionSnapshot(Base):
    __tablename__ = "prediction_snapshots"
    __table_args__ = (
        UniqueConstraint("session_id", name="uq_prediction_snapshot_session"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    session_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("sessions.id", ondelete="CASCADE"), index=True
    )
    payload: Mapped[dict] = mapped_column(JSON, default=dict)
    algorithm_version: Mapped[str] = mapped_column(String(32), default="1.0.0")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    frozen: Mapped[bool] = mapped_column(Boolean, default=True)

    session: Mapped[ParticipantSession] = relationship(back_populates="prediction_snapshots")


class ActualPreference(Base):
    __tablename__ = "actual_preferences"
    __table_args__ = (
        UniqueConstraint("session_id", "pair_key", name="uq_actual_session_pair"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    session_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("sessions.id", ondelete="CASCADE"), index=True
    )
    pair_key: Mapped[str] = mapped_column(String(80))
    choice: Mapped[str] = mapped_column(String(16))
    predicted_choice: Mapped[str | None] = mapped_column(String(32), nullable=True)
    comparison: Mapped[dict] = mapped_column(JSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    session: Mapped[ParticipantSession] = relationship(back_populates="actual_preferences")
