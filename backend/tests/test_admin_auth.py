from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from backend.config import Settings
from backend.main import create_app
from backend.video_discovery import VIDEO_CATALOG


def _client(tmp_path: Path, token: str | None) -> TestClient:
    videos_dir = tmp_path / "videos"
    videos_dir.mkdir(parents=True, exist_ok=True)
    for meta in VIDEO_CATALOG:
        (videos_dir / str(meta["filename"])).write_bytes(b"demo video placeholder")
    settings = Settings(
        db_path=tmp_path / "test.db",
        videos_dir=videos_dir,
        frontend_dist=tmp_path / "dist",
        admin_token=token,
    )
    return TestClient(create_app(settings))


def test_admin_requires_token_when_configured(tmp_path: Path):
    with _client(tmp_path, "organizer-secret") as client:
        assert client.get("/api/admin/experiments").status_code == 401
        assert (
            client.get(
                "/api/admin/experiments",
                headers={"X-Admin-Token": "wrong"},
            ).status_code
            == 401
        )
        assert (
            client.get(
                "/api/admin/experiments",
                headers={"X-Admin-Token": "organizer-secret"},
            ).status_code
            == 200
        )
        assert (
            client.get("/api/admin/experiments?token=organizer-secret").status_code
            == 200
        )
        # Participant endpoints stay public.
        assert (
            client.get("/api/join/not-a-real-code").status_code == 404
        )


def test_admin_is_open_when_no_token_is_configured(tmp_path: Path):
    with _client(tmp_path, None) as client:
        assert client.get("/api/admin/experiments").status_code == 200


def test_admin_socket_rejects_missing_token(tmp_path: Path):
    with _client(tmp_path, "organizer-secret") as client:
        experiments = client.get(
            "/api/admin/experiments",
            headers={"X-Admin-Token": "organizer-secret"},
        ).json()
        experiment_id = experiments["experiments"][0]["id"]
        with client.websocket_connect(
            f"/ws/admin/experiments/{experiment_id}"
        ) as socket:
            payload = socket.receive_json()
            assert payload["error"] == "Organizer key required."
