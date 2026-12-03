from __future__ import annotations

from fastapi.testclient import TestClient
from sqlalchemy import select

from backend.models import PredictionSnapshot
from backend.tests.conftest import (
    complete_session,
    get_video_id,
    predictions_for,
    reach_final_clip,
    send_event,
    start_session,
    view_video,
)


def test_dashboard_and_predictions_locked_while_in_progress(client: TestClient):
    session = start_session(client)
    assert session["state"] == "IN_PROGRESS"
    assert session["dashboard_unlocked"] is False

    cat = get_video_id(client, "cat.mp4")
    view_video(client, session["id"], cat, 4.0, reaction="like")

    predictions = client.get(f"/api/session/{session['id']}/predictions")
    assert predictions.status_code == 409
    assert predictions.json()["detail"]["state"] == "IN_PROGRESS"

    analytics = client.get(f"/api/session/{session['id']}/analytics")
    assert analytics.status_code == 403

    live = client.get(f"/api/admin/live/{session['id']}")
    assert live.status_code == 403

    sessions = client.get("/api/admin/sessions")
    assert sessions.status_code == 200
    assert sessions.json()["count"] == 0
    assert sessions.json()["sessions"] == []


def test_scrolling_to_last_clip_does_not_complete_experiment(client: TestClient):
    session = start_session(client)
    last = session["videos"][-1]
    response = send_event(
        client,
        session["id"],
        last["id"],
        "scroll",
        {"from_index": 0, "to_index": 14, "dwell_ms": 900},
    )
    assert response.status_code == 201

    refreshed = client.get(f"/api/session/{session['id']}").json()
    assert refreshed["state"] == "IN_PROGRESS"
    assert refreshed["progress"]["current_index"] == 14
    assert refreshed["final_clip_reached"] is True
    assert refreshed["final_video_ended"] is False

    predictions = client.get(f"/api/session/{session['id']}/predictions")
    assert predictions.status_code == 409
    assert client.get(f"/api/session/{session['id']}/analytics").status_code == 403


def test_explicit_finish_requires_reaching_final_clip(client: TestClient):
    session = start_session(client)
    cat = get_video_id(client, "cat.mp4")
    view_video(client, session["id"], cat, 3.0)

    early = client.post(
        f"/api/session/{session['id']}/complete",
        json={"reason": "user_finished"},
    )
    assert early.status_code == 409
    assert "final clip" in early.text.lower()

    reach_final_clip(client, session["id"])
    completed = client.post(
        f"/api/session/{session['id']}/complete",
        json={"reason": "user_finished"},
    )
    assert completed.status_code == 200, completed.text
    data = completed.json()
    assert data["state"] == "COMPLETED"
    assert data["session"]["dashboard_unlocked"] is True
    assert data["predictions"]["frozen"] is True
    assert data["already_frozen"] is False


def test_final_video_ended_can_complete_the_experiment(client: TestClient):
    session = start_session(client)
    last = session["videos"][-1]

    not_ended = client.post(
        f"/api/session/{session['id']}/complete",
        json={"reason": "final_video_ended"},
    )
    assert not_ended.status_code == 409

    assert send_event(
        client,
        session["id"],
        last["id"],
        "view",
        {"order_index": 14, "duration": last["duration_seconds"]},
    ).status_code == 201
    assert send_event(
        client,
        session["id"],
        last["id"],
        "ended",
        {"position": last["duration_seconds"]},
    ).status_code == 201

    completed = client.post(
        f"/api/session/{session['id']}/complete",
        json={"reason": "final_video_ended"},
    )
    assert completed.status_code == 200, completed.text
    assert completed.json()["state"] == "COMPLETED"
    assert completed.json()["session"]["final_video_ended"] is True


def test_finalization_is_idempotent_and_persists_after_refresh(client: TestClient):
    session = start_session(client)
    cat = get_video_id(client, "cat.mp4")
    view_video(client, session["id"], cat, 8.0, complete=True, reaction="like")

    first = complete_session(client, session["id"])
    first_frozen_at = first["frozen_at"]

    second = client.post(
        f"/api/session/{session['id']}/complete",
        json={"reason": "user_finished"},
    )
    assert second.status_code == 200
    assert second.json()["already_frozen"] is True
    assert second.json()["frozen_at"] == first_frozen_at

    refreshed = client.get(f"/api/session/{session['id']}").json()
    assert refreshed["state"] == "COMPLETED"
    assert refreshed["prediction_status"] == "frozen"
    assert refreshed["progress"]["total_videos"] == 15

    factory = client.app.state.session_factory
    db = factory()
    try:
        snapshots = db.scalars(
            select(PredictionSnapshot).where(
                PredictionSnapshot.session_id == session["id"]
            )
        ).all()
    finally:
        db.close()
    assert len(snapshots) == 1

    predictions = predictions_for(client, session["id"])
    assert predictions["dashboard_unlocked"] is True
    assert predictions["session_summary"]["total_videos"] == 15
    assert "dashboard" in predictions


def test_progress_survives_refresh(client: TestClient):
    session = start_session(client)
    video = session["videos"][4]
    assert send_event(
        client,
        session["id"],
        video["id"],
        "view",
        {"order_index": 4, "duration": video["duration_seconds"]},
    ).status_code == 201

    first = client.get(f"/api/session/{session['id']}").json()
    second = client.get(f"/api/session/{session['id']}").json()
    assert first["progress"]["current_index"] == 4
    assert second["progress"]["current_index"] == 4
    assert first["state"] == "IN_PROGRESS"


def test_verification_transitions_to_verified_without_changing_predictions(
    client: TestClient,
):
    session = start_session(client)
    complete_session(client, session["id"])
    frozen = predictions_for(client, session["id"])
    frozen_pair = frozen["pairs"][0]

    choices = {pair["pair_key"]: "both" for pair in frozen["pairs"] if pair["pair_key"] != frozen_pair["pair_key"]}
    choices[frozen_pair["pair_key"]] = frozen_pair["predicted_choice"] if frozen_pair["predicted_choice"] in {"left", "right", "both"} else "neither"
    response = client.post(
        f"/api/session/{session['id']}/verify",
        json={"choices": choices},
    )
    assert response.status_code == 200, response.text
    assert response.json()["state"] == "VERIFIED"

    after = predictions_for(client, session["id"])
    assert after["state"] == "VERIFIED"
    after_pair = next(
        pair for pair in after["pairs"] if pair["pair_key"] == frozen_pair["pair_key"]
    )
    assert after_pair["outcome"] == frozen_pair["outcome"]
    assert after["verification"]["total"] == 6


def test_admin_websocket_rejects_active_session(client: TestClient):
    session = start_session(client)
    with client.websocket_connect(f"/ws/admin/{session['id']}") as websocket:
        payload = websocket.receive_json()
        assert payload["state"] == "IN_PROGRESS"
        assert "locked" in payload["error"].lower()


def test_missing_media_still_completes_gracefully(missing_client: TestClient):
    session = start_session(missing_client)
    assert all(video["available"] is False for video in session["videos"])
    reach_final_clip(missing_client, session["id"])
    completed = missing_client.post(
        f"/api/session/{session['id']}/complete",
        json={"reason": "user_finished"},
    )
    assert completed.status_code == 200, completed.text
    predictions = predictions_for(missing_client, session["id"])
    assert predictions["dashboard_unlocked"] is True
    assert len(predictions["dashboard"]["unavailable_videos"]) == 15
    assert all(pair["outcome"] == "inconclusive" for pair in predictions["pairs"])
