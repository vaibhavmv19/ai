from __future__ import annotations

import uuid
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select

from backend.config import Settings
from backend.main import create_app
from backend.models import Event, ParticipantSession, Video
from backend.video_discovery import VIDEO_CATALOG


def _write_dummy_videos(videos_dir: Path) -> None:
    videos_dir.mkdir(parents=True, exist_ok=True)
    for meta in VIDEO_CATALOG:
        (videos_dir / str(meta["filename"])).write_bytes(b"demo video placeholder")


@pytest.fixture
def client(tmp_path: Path):
    videos_dir = tmp_path / "videos"
    _write_dummy_videos(videos_dir)
    settings = Settings(
        db_path=tmp_path / "test.db",
        videos_dir=videos_dir,
        frontend_dist=tmp_path / "dist",
    )
    app = create_app(settings)
    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture
def missing_client(tmp_path: Path):
    videos_dir = tmp_path / "videos"
    videos_dir.mkdir(parents=True, exist_ok=True)
    settings = Settings(
        db_path=tmp_path / "missing.db",
        videos_dir=videos_dir,
        frontend_dist=tmp_path / "dist",
    )
    app = create_app(settings)
    with TestClient(app) as test_client:
        yield test_client


def start_session(client: TestClient) -> dict:
    response = client.post("/api/session/start", json={"consent": True})
    assert response.status_code == 201, response.text
    return response.json()


def get_video_id(client: TestClient, filename: str) -> int:
    factory = client.app.state.session_factory
    db = factory()
    try:
        video = db.scalars(select(Video).where(Video.filename == filename)).one()
        return video.id
    finally:
        db.close()


def get_event_count(client: TestClient, session_id: str) -> int:
    factory = client.app.state.session_factory
    db = factory()
    try:
        return len(
            db.scalars(
                select(Event).where(Event.session_id == session_id)
            ).all()
        )
    finally:
        db.close()


def send_event(
    client: TestClient,
    session_id: str,
    video_id: int,
    event_type: str,
    payload: dict | None = None,
    client_event_id: str | None = None,
):
    return client.post(
        "/api/events",
        json={
            "session_id": session_id,
            "video_id": video_id,
            "event_type": event_type,
            "payload": payload or {},
            "client_event_id": client_event_id or str(uuid.uuid4()),
        },
    )


def view_video(
    client: TestClient,
    session_id: str,
    video_id: int,
    watched_seconds: float,
    *,
    order_index: int = 0,
    duration: float = 8.0,
    reaction: str | None = None,
    replays: int = 0,
    complete: bool = False,
) -> None:
    assert send_event(
        client,
        session_id,
        video_id,
        "view",
        {"order_index": order_index, "duration": duration},
    ).status_code == 201
    if watched_seconds > 0:
        assert send_event(
            client,
            session_id,
            video_id,
            "heartbeat",
            {
                "watched_delta": watched_seconds,
                "position": watched_seconds,
                "playing": True,
                "visible": True,
            },
        ).status_code == 201
    if complete:
        assert send_event(
            client,
            session_id,
            video_id,
            "ended",
            {"position": duration},
        ).status_code == 201
    if reaction:
        assert send_event(
            client,
            session_id,
            video_id,
            "reaction",
            {"value": reaction},
        ).status_code == 201
    for _ in range(replays):
        assert send_event(
            client,
            session_id,
            video_id,
            "replay",
            {},
        ).status_code == 201


def reach_final_clip(client: TestClient, session_id: str) -> None:
    session = client.get(f"/api/session/{session_id}").json()
    last_index = max(0, len(session.get("videos", [])) - 1)
    response = client.post(
        "/api/events",
        json={
            "session_id": session_id,
            "video_id": None,
            "event_type": "scroll",
            "payload": {
                "from_index": 0,
                "to_index": last_index,
                "dwell_ms": 1000,
                "direction": "down",
            },
            "client_event_id": str(uuid.uuid4()),
        },
    )
    assert response.status_code == 201, response.text


def complete_session(
    client: TestClient,
    session_id: str,
    reason: str = "user_finished",
) -> dict:
    reach_final_clip(client, session_id)
    response = client.post(
        f"/api/session/{session_id}/complete",
        json={"reason": reason},
    )
    assert response.status_code == 200, response.text
    return response.json()


def predictions_for(client: TestClient, session_id: str) -> dict:
    response = client.get(f"/api/session/{session_id}/predictions")
    assert response.status_code == 200, response.text
    return response.json()


def pair_from(predictions: dict, pair_key: str) -> dict:
    return next(pair for pair in predictions["pairs"] if pair["pair_key"] == pair_key)


def verify_all(client: TestClient, session_id: str, choice: str = "both"):
    predictions = predictions_for(client, session_id)
    choices = {pair["pair_key"]: choice for pair in predictions["pairs"]}
    return client.post(
        f"/api/session/{session_id}/verify",
        json={"choices": choices},
    )
