from __future__ import annotations

import uuid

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


PAIR = "cats_dogs"


def test_both_cat_and_dog_strong_engagement_returns_both(client: TestClient):
    session = start_session(client)
    cat = get_video_id(client, "cat.mp4")
    dog = get_video_id(client, "dog.mp4")
    view_video(
        client, session["id"], cat, 8.0, complete=True, reaction="like"
    )
    view_video(
        client, session["id"], dog, 8.0, complete=True, reaction="like"
    )
    complete_session(client, session["id"])
    pair = pair_from(predictions_for(client, session["id"]), PAIR)
    assert pair["outcome"] == "both"
    assert pair["predicted_choice"] == "both"


def test_cat_stronger_engagement_returns_cat(client: TestClient):
    session = start_session(client)
    cat = get_video_id(client, "cat.mp4")
    dog = get_video_id(client, "dog.mp4")
    view_video(client, session["id"], cat, 8.0, complete=True, reaction="like")
    view_video(client, session["id"], dog, 1.2)
    complete_session(client, session["id"])
    pair = pair_from(predictions_for(client, session["id"]), PAIR)
    assert pair["predicted_choice"] == "left"
    assert pair["outcome"] in {"strong", "moderate"}


def test_dog_stronger_engagement_returns_dog(client: TestClient):
    session = start_session(client)
    cat = get_video_id(client, "cat.mp4")
    dog = get_video_id(client, "dog.mp4")
    view_video(client, session["id"], cat, 1.2)
    view_video(client, session["id"], dog, 8.0, complete=True, reaction="like")
    complete_session(client, session["id"])
    pair = pair_from(predictions_for(client, session["id"]), PAIR)
    assert pair["predicted_choice"] == "right"
    assert pair["outcome"] in {"strong", "moderate"}


def test_both_weak_engagement_is_inconclusive(client: TestClient):
    session = start_session(client)
    cat = get_video_id(client, "cat.mp4")
    dog = get_video_id(client, "dog.mp4")
    view_video(client, session["id"], cat, 1.0)
    view_video(client, session["id"], dog, 1.0)
    complete_session(client, session["id"])
    pair = pair_from(predictions_for(client, session["id"]), PAIR)
    assert pair["outcome"] == "inconclusive"


def test_user_skips_almost_everything_is_inconclusive(client: TestClient):
    session = start_session(client)
    for index, video in enumerate(session["videos"]):
        view_video(
            client,
            session["id"],
            video["id"],
            0.3,
            order_index=index,
            duration=video["duration_seconds"],
        )
    complete_session(client, session["id"])
    predictions = predictions_for(client, session["id"])
    assert all(pair["outcome"] == "inconclusive" for pair in predictions["pairs"])


def test_likes_but_barely_watches_does_not_create_strong_prediction(client: TestClient):
    session = start_session(client)
    cat = get_video_id(client, "cat.mp4")
    dog = get_video_id(client, "dog.mp4")
    view_video(client, session["id"], cat, 0.8, reaction="like")
    view_video(client, session["id"], dog, 0.8, reaction="like")
    complete_session(client, session["id"])
    pair = pair_from(predictions_for(client, session["id"]), PAIR)
    assert pair["outcome"] not in {"strong", "both"}


def test_watches_without_likes_still_produces_evidence(client: TestClient):
    session = start_session(client)
    cat = get_video_id(client, "cat.mp4")
    dog = get_video_id(client, "dog.mp4")
    view_video(client, session["id"], cat, 8.0, complete=True)
    view_video(client, session["id"], dog, 1.0)
    complete_session(client, session["id"])
    pair = pair_from(predictions_for(client, session["id"]), PAIR)
    assert pair["predicted_choice"] == "left"
    assert pair["explanation"]["relevant_videos"][0]["reaction"] == "none"


def test_replays_are_counted_and_affect_evidence(client: TestClient):
    session = start_session(client)
    cat = get_video_id(client, "cat.mp4")
    dog = get_video_id(client, "dog.mp4")
    view_video(
        client,
        session["id"],
        cat,
        8.0,
        complete=True,
        reaction="like",
        replays=3,
    )
    view_video(client, session["id"], dog, 4.0)
    complete_session(client, session["id"])
    pair = pair_from(predictions_for(client, session["id"]), PAIR)
    cat_video = next(
        video
        for video in pair["explanation"]["relevant_videos"]
        if video["category"] == "Cats"
    )
    assert cat_video["replays"] == 3
    assert pair["predicted_choice"] == "left"


def test_conflicting_signals_are_explained_not_hidden(client: TestClient):
    session = start_session(client)
    cat = get_video_id(client, "cat.mp4")
    dog = get_video_id(client, "dog.mp4")
    view_video(
        client,
        session["id"],
        cat,
        8.0,
        complete=True,
        reaction="dislike",
    )
    view_video(client, session["id"], dog, 1.5, reaction="like")
    complete_session(client, session["id"])
    pair = pair_from(predictions_for(client, session["id"]), PAIR)
    assert pair["outcome"] in {"strong", "moderate", "both", "inconclusive"}
    labels = " ".join(factor["label"] for factor in pair["explanation"]["factors"])
    assert "Disliked Cats" in labels
    assert "Liked Dogs" in labels


def test_two_sessions_are_independent(client: TestClient):
    first = start_session(client)
    second = start_session(client)
    assert first["id"] != second["id"]

    cat = get_video_id(client, "cat.mp4")
    dog = get_video_id(client, "dog.mp4")
    view_video(
        client, first["id"], cat, 8.0, complete=True, reaction="like"
    )
    view_video(
        client, first["id"], dog, 8.0, complete=True, reaction="like"
    )
    complete_session(client, first["id"])
    complete_session(client, second["id"])

    first_pair = pair_from(predictions_for(client, first["id"]), PAIR)
    second_pair = pair_from(predictions_for(client, second["id"]), PAIR)
    assert first_pair["outcome"] == "both"
    assert second_pair["outcome"] == "inconclusive"

    second_session = client.get(f"/api/session/{second['id']}").json()
    assert second_session["progress"]["videos_observed"] == 0


def test_duplicate_event_submission_is_idempotent(client: TestClient):
    session = start_session(client)
    cat = get_video_id(client, "cat.mp4")
    client_event_id = str(uuid.uuid4())
    first = send_event(
        client,
        session["id"],
        cat,
        "view",
        {"order_index": 0, "duration": 8.0},
        client_event_id=client_event_id,
    )
    second = send_event(
        client,
        session["id"],
        cat,
        "view",
        {"order_index": 0, "duration": 8.0},
        client_event_id=client_event_id,
    )
    assert first.status_code == 201
    assert second.status_code == 201
    assert second.json()["duplicate"] is True
    from backend.tests.conftest import get_event_count

    assert get_event_count(client, session["id"]) == 1


def test_prediction_freeze_and_verification_are_immutable(client: TestClient):
    session = start_session(client)
    pair_videos = [
        "cat.mp4",
        "dog.mp4",
        "mountain.mp4",
        "beach.mp4",
        "gaming.mp4",
        "reading.mp4",
        "city.mp4",
        "nature.mp4",
        "adventure.mp4",
        "relaxation.mp4",
        "technology.mp4",
        "art.mp4",
    ]
    for filename in pair_videos:
        view_video(
            client,
            session["id"],
            get_video_id(client, filename),
            8.0,
            complete=True,
            reaction="like",
        )
    complete_session(client, session["id"])
    frozen = predictions_for(client, session["id"])
    assert frozen["frozen"] is True
    frozen_pair = pair_from(frozen, PAIR)

    verify = client.post(
        f"/api/session/{session['id']}/verify",
        json={
            "choices": {
                pair["pair_key"]: "both" for pair in frozen["pairs"]
            }
        },
    )
    assert verify.status_code == 200, verify.text
    summary = verify.json()["verification"]
    assert summary["matches"] == 6
    assert summary["agreement_rate"] == 1.0

    after = predictions_for(client, session["id"])
    assert pair_from(after, PAIR)["outcome"] == frozen_pair["outcome"]
    assert after["verification"]["matches"] == 6

    late_event = send_event(
        client,
        session["id"],
        get_video_id(client, "cat.mp4"),
        "heartbeat",
        {"watched_delta": 1},
    )
    assert late_event.status_code == 409

    changed = client.post(
        f"/api/session/{session['id']}/verify",
        json={
            "choices": {
                pair["pair_key"]: "left" for pair in frozen["pairs"]
            }
        },
    )
    assert changed.status_code == 409
