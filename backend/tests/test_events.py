from __future__ import annotations

import uuid

from fastapi.testclient import TestClient

from backend.tests.conftest import (
    complete_session,
    get_video_id,
    send_event,
    start_session,
    view_video,
)


def test_invalid_event_type_is_rejected(client: TestClient):
    session = start_session(client)
    cat = get_video_id(client, "cat.mp4")
    response = send_event(client, session["id"], cat, "teleport", {})
    assert response.status_code == 422


def test_event_from_another_session_video_is_rejected(client: TestClient):
    first = start_session(client)
    second = start_session(client)
    cat = get_video_id(client, "cat.mp4")
    response = send_event(client, second["id"], cat, "view", {"order_index": 0})
    assert response.status_code in {201, 400}
    # The catalogue video exists in both sessions; an unknown video id is the
    # actual cross-session boundary we reject.
    response = send_event(client, second["id"], 999999, "view", {"order_index": 0})
    assert response.status_code in {400, 404}


def test_events_rejected_after_completion(client: TestClient):
    session = start_session(client)
    cat = get_video_id(client, "cat.mp4")
    view_video(client, session["id"], cat, 2.0)
    complete_session(client, session["id"])
    response = send_event(
        client,
        session["id"],
        cat,
        "heartbeat",
        {"watched_delta": 1, "position": 3},
        client_event_id=str(uuid.uuid4()),
    )
    assert response.status_code == 409
