from __future__ import annotations

from fastapi.testclient import TestClient

from backend.tests.conftest import (
    complete_session,
    get_video_id,
    pair_from,
    predictions_for,
    send_event,
    start_session,
    view_video,
)


def test_missing_video_files_do_not_crash(missing_client: TestClient):
    session = start_session(missing_client)
    assert all(video["available"] is False for video in session["videos"])
    cat = get_video_id(missing_client, "cat.mp4")
    dog = get_video_id(missing_client, "dog.mp4")
    view_video(
        missing_client,
        session["id"],
        cat,
        8.0,
        complete=True,
        reaction="like",
    )
    view_video(
        missing_client,
        session["id"],
        dog,
        8.0,
        complete=True,
        reaction="like",
    )
    complete_session(missing_client, session["id"])
    pair = pair_from(predictions_for(missing_client, session["id"]), "cats_dogs")
    assert pair["outcome"] == "inconclusive"
    factor_text = " ".join(
        factor["label"] for factor in pair["explanation"]["factors"]
    )
    assert "unavailable" in factor_text


def test_consent_is_required(client: TestClient):
    response = client.post("/api/session/start", json={"consent": False})
    assert response.status_code == 400


def test_session_not_found(client: TestClient):
    response = client.get("/api/session/does-not-exist")
    assert response.status_code == 404


def test_admin_analytics_and_websocket(client: TestClient):
    session = start_session(client)
    cat = get_video_id(client, "cat.mp4")
    view_video(client, session["id"], cat, 4.0, reaction="like")
    complete_session(client, session["id"])

    analytics = client.get(f"/api/session/{session['id']}/analytics")
    assert analytics.status_code == 200, analytics.text
    data = analytics.json()
    assert data["session"]["id"] == session["id"]
    assert data["session"]["state"] == "COMPLETED"
    assert data["session"]["total_videos"] == 15
    assert len(data["video_watch"]) == 15
    assert data["signals"]["likes"] == 1
    assert any(
        event["description"].startswith("Liked")
        for event in data["recent_events"]
    )

    sessions = client.get("/api/admin/sessions")
    assert sessions.status_code == 200
    assert sessions.json()["count"] == 1
    assert sessions.json()["sessions"][0]["id"] == session["id"]

    with client.websocket_connect(f"/ws/admin/{session['id']}") as websocket:
        payload = websocket.receive_json()
        assert payload["session"]["id"] == session["id"]


def test_delete_session_removes_data(client: TestClient):
    session = start_session(client)
    cat = get_video_id(client, "cat.mp4")
    view_video(client, session["id"], cat, 2.0)
    response = client.delete(f"/api/session/{session['id']}")
    assert response.status_code == 204
    assert client.get(f"/api/session/{session['id']}").status_code == 404
