from __future__ import annotations

from pathlib import Path

from fastapi import Request
from sqlalchemy import create_engine, event, text
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session as DbSession, sessionmaker

from backend.models import Base


def create_engine_for(db_path: Path) -> Engine:
    db_path.parent.mkdir(parents=True, exist_ok=True)
    engine = create_engine(
        f"sqlite:///{db_path.as_posix()}",
        connect_args={"check_same_thread": False},
        future=True,
    )

    @event.listens_for(engine, "connect")
    def set_sqlite_pragma(dbapi_connection, _connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.execute("PRAGMA journal_mode=WAL")
        cursor.close()

    return engine


def create_session_factory(engine: Engine) -> sessionmaker[DbSession]:
    return sessionmaker(bind=engine, autoflush=False, autocommit=False, expire_on_commit=False)


def migrate_session_states(engine: Engine) -> None:
    """Bring databases created by earlier versions onto the state machine.

    The original MVP stored ``active`` / ``prediction_ready`` / ``verified`` in
    the status column. The new lifecycle is explicit and uppercase. The update
    is idempotent, so it is safe to run on every startup.
    """
    statements = [
        "UPDATE sessions SET status = 'IN_PROGRESS' WHERE status = 'active'",
        "UPDATE sessions SET status = 'COMPLETED' WHERE status IN ('prediction_ready', 'processing')",
        "UPDATE sessions SET status = 'VERIFIED' WHERE status = 'verified'",
        "UPDATE sessions SET status = 'VERIFIED' WHERE verification_submitted_at IS NOT NULL",
        "UPDATE sessions SET status = 'COMPLETED' WHERE predictions_frozen_at IS NOT NULL AND verification_submitted_at IS NULL",
        "UPDATE sessions SET status = 'IN_PROGRESS' WHERE status = 'NOT_STARTED' AND consent_at IS NOT NULL",
    ]
    with engine.begin() as connection:
        for statement in statements:
            connection.execute(text(statement))

        # Older databases were created without the unique snapshot index. Add
        # it when the existing data allows it; the application also serialises
        # finalisation with a per-session lock.
        try:
            connection.execute(
                text(
                    "CREATE UNIQUE INDEX IF NOT EXISTS "
                    "uq_prediction_snapshot_session "
                    "ON prediction_snapshots (session_id)"
                )
            )
        except Exception:  # pragma: no cover - only legacy duplicate data
            pass

        if engine.dialect.name == "sqlite":
            _migrate_multi_participant_columns(connection)


def _migrate_multi_participant_columns(connection) -> None:
    """Add multi-participant columns to databases created by older builds."""

    additions = [
        ("sessions", "experiment_id", "INTEGER"),
        ("sessions", "participant_number", "INTEGER"),
        ("sessions", "display_name", "VARCHAR(64)"),
        ("sessions", "client_token", "VARCHAR(80)"),
        ("sessions", "invite_slot", "BOOLEAN NOT NULL DEFAULT 0"),
        ("sessions", "invite_claimed_at", "DATETIME"),
        ("events", "experiment_id", "INTEGER"),
    ]
    for table, column, ddl in additions:
        existing = {
            row[1]
            for row in connection.execute(text(f"PRAGMA table_info({table})")).all()
        }
        if column not in existing:
            connection.execute(text(f"ALTER TABLE {table} ADD COLUMN {column} {ddl}"))

    statements = [
        "CREATE INDEX IF NOT EXISTS ix_sessions_experiment_id ON sessions (experiment_id)",
        "CREATE INDEX IF NOT EXISTS ix_events_experiment_id ON events (experiment_id)",
        (
            "CREATE UNIQUE INDEX IF NOT EXISTS uq_participant_experiment_number "
            "ON sessions (experiment_id, participant_number)"
        ),
        (
            "CREATE UNIQUE INDEX IF NOT EXISTS uq_participant_experiment_token "
            "ON sessions (experiment_id, client_token)"
        ),
        (
            "UPDATE events SET experiment_id = ("
            "SELECT experiment_id FROM sessions WHERE sessions.id = events.session_id"
            ") WHERE experiment_id IS NULL"
        ),
    ]
    for statement in statements:
        try:
            connection.execute(text(statement))
        except Exception:  # pragma: no cover - only legacy duplicate data
            pass


def init_db(engine: Engine) -> None:
    Base.metadata.create_all(bind=engine)
    migrate_session_states(engine)


def get_db(request: Request):
    factory = request.app.state.session_factory
    db = factory()
    try:
        yield db
    finally:
        db.close()
