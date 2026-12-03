from __future__ import annotations

import uuid
from concurrent.futures import ThreadPoolExecutor

from fastapi.testclient import TestClient
from sqlalchemy import func, select

from backend.experiment_service import register_participant
from backend.models import Event, Experiment, ParticipantSession, PredictionSnapshot


def active_experiment(client: TestClient) -> dict:
    response = client.get("/api/admin/experiments")
    assert response.status_code == 200, response.text
    data = response.json()
    active = data["active_experiment"]
    assert active is not None
    return active


def join(client: TestClient, code: str, token: str):
    return client.post(f"/api/join/{code}", json={"client_token": token})


def start(client: TestClient, session_id: str, token: str):
    return client.post(
        f"/api/session/{session_id}/start",
        json={"consent": True},
        headers={"X-Participant-Token": token},
    )


def token_headers(token: str) -> dict:
    return {"X-Participant-Token": token}


def send_event(
    client: TestClient,
    session_id: str,
    token: str,
    video_id: int | None,
    event_type: str,
    payload: dict | None = None,
):
    return client.post(
        "/api/events",
        json={
            "session_id": session_id,
            "video_id": video_id,
            "event_type": event_type,
            "payload": payload or {},
            "client_event_id": str(uuid.uuid4()),
        },
        headers=token_headers(token),
    )


def record_view(
    client: TestClient,
    session_id: str,
    token: str,
    video_id: int,
    watched_seconds: float,
    *,
    order_index: int,
    reaction: str | None = None,
    complete: bool = False,
):
    assert (
        send_event(
            client,
            session_id,
            token,
            video_id,
            "view",
            {"order_index": order_index, "duration": 8.0},
        ).status_code
        == 201
    )
    assert (
        send_event(
            client,
            session_id,
            token,
            video_id,
            "heartbeat",
            {
                "watched_delta": watched_seconds,
                "position": watched_seconds,
                "playing": True,
                "visible": True,
            },
        ).status_code
        == 201
    )
    if reaction:
        assert (
            send_event(
                client,
                session_id,
                token,
                video_id,
                "reaction",
                {"value": reaction},
            ).status_code
            == 201
        )
    if complete:
        assert (
            send_event(
                client,
                session_id,
                token,
                video_id,
                "ended",
                {"position": 8.0},
            ).status_code
            == 201
        )


def finish(client: TestClient, session: dict, token: str, reason: str = "user_finished"):
    last_index = len(session["videos"]) - 1
    response = send_event(
        client,
        session["id"],
        token,
        None,
        "scroll",
        {
            "from_index": 0,
            "to_index": last_index,
            "dwell_ms": 1000,
            "direction": "down",
        },
    )
    assert response.status_code == 201, response.text
    return client.post(
        f"/api/session/{session['id']}/complete",
        json={"reason": reason},
        headers=token_headers(token),
    )


def test_join_is_idempotent_and_numbers_participants(client: TestClient):
    experiment = active_experiment(client)
    code = experiment["code"]
    token = f"browser-token-{uuid.uuid4()}"

    first = join(client, code, token)
    assert first.status_code == 200, first.text
    payload = first.json()
    assert payload["newly_registered"] is True
    assert payload["participant"]["display_name"] == "Participant 01"
    assert payload["participant"]["state"] == "NOT_STARTED"
    assert payload["experiment"]["code"] == code
    assert payload["experiment"]["title"]

    second = join(client, code, token)
    assert second.status_code == 200
    assert second.json()["participant"]["id"] == payload["participant"]["id"]
    assert second.json()["newly_registered"] is False

    other = join(client, code, f"browser-token-{uuid.uuid4()}").json()
    assert other["participant"]["participant_number"] == 2
    assert other["participant"]["display_name"] == "Participant 02"


def test_five_simultaneous_joins_allocate_unique_slots(client: TestClient):
    experiment = active_experiment(client)
    factory = client.app.state.session_factory

    def worker(index: int):
        db = factory()
        try:
            current = db.get(Experiment, experiment["id"])
            participant, _token, created = register_participant(
                db,
                current,
                client_token=f"simultaneous-browser-{index}-{uuid.uuid4()}",
            )
            return participant.participant_number, participant.display_name, created
        finally:
            db.close()

    with ThreadPoolExecutor(max_workers=5) as pool:
        results = list(pool.map(worker, range(5)))

    numbers = sorted(number for number, _name, _created in results)
    assert numbers == [1, 2, 3, 4, 5]
    assert all(created for _number, _name, created in results)
    assert [name for _number, name, _created in sorted(results)] == [
        f"Participant {number:02d}" for number in range(1, 6)
    ]

    snapshot = client.get(f"/api/admin/experiments/{experiment['id']}").json()
    assert snapshot["counts"]["joined"] == 5
    assert snapshot["counts"]["not_started"] == 5
    assert [row["participant_number"] for row in snapshot["participants"]] == [
        1,
        2,
        3,
        4,
        5,
    ]
    assert len({row["id"] for row in snapshot["participants"]}) == 5


def test_participant_token_isolates_sessions(client: TestClient):
    experiment = active_experiment(client)
    code = experiment["code"]
    token_a = f"token-a-{uuid.uuid4()}"
    token_b = f"token-b-{uuid.uuid4()}"
    a = join(client, code, token_a).json()["participant"]
    b = join(client, code, token_b).json()["participant"]

    assert start(client, a["id"], token_a).status_code == 200
    started_b = start(client, b["id"], token_b)
    assert started_b.status_code == 200
    b_session = started_b.json()

    assert client.get(f"/api/session/{b['id']}").status_code == 403
    assert (
        client.get(
            f"/api/session/{b['id']}", headers=token_headers(token_a)
        ).status_code
        == 403
    )
    assert (
        client.get(
            f"/api/session/{b['id']}", headers=token_headers(token_b)
        ).status_code
        == 200
    )

    video_id = b_session["videos"][0]["id"]
    forged = send_event(
        client, b["id"], token_a, video_id, "view", {"order_index": 0}
    )
    assert forged.status_code == 403
    assert (
        client.post(
            f"/api/session/{b['id']}/complete",
            json={"reason": "user_finished"},
            headers=token_headers(token_a),
        ).status_code
        == 403
    )

    admin_result = client.get(f"/api/admin/participants/{b['id']}/result")
    assert admin_result.status_code == 409


def test_experiment_controls_block_or_allow_joins(client: TestClient):
    created = client.post("/api/admin/experiments", json={})
    assert created.status_code == 201, created.text
    experiment = created.json()
    assert experiment["status"] == "DRAFT"
    code = experiment["code"]

    blocked = join(client, code, f"draft-{uuid.uuid4()}")
    assert blocked.status_code == 409
    assert "not accepting" in blocked.text.lower()

    started = client.post(f"/api/admin/experiments/{experiment['id']}/start")
    assert started.status_code == 200, started.text
    assert started.json()["experiment"]["status"] == "ACTIVE"

    joined = join(client, code, f"active-{uuid.uuid4()}")
    assert joined.status_code == 200

    paused = client.post(f"/api/admin/experiments/{experiment['id']}/pause")
    assert paused.status_code == 200
    assert paused.json()["experiment"]["status"] == "PAUSED"
    assert join(client, code, f"paused-{uuid.uuid4()}").status_code == 409

    resumed = client.post(f"/api/admin/experiments/{experiment['id']}/start")
    assert resumed.status_code == 200
    assert resumed.json()["experiment"]["status"] == "ACTIVE"
    assert join(client, code, f"resumed-{uuid.uuid4()}").status_code == 200

    closed = client.post(f"/api/admin/experiments/{experiment['id']}/close")
    assert closed.status_code == 200
    assert closed.json()["experiment"]["status"] == "CLOSED"
    assert join(client, code, f"closed-{uuid.uuid4()}").status_code == 409

    no_confirm = client.post(
        f"/api/admin/experiments/{experiment['id']}/reset",
        json={"confirm": False},
    )
    assert no_confirm.status_code == 400

    reset = client.post(
        f"/api/admin/experiments/{experiment['id']}/reset",
        json={"confirm": True},
    )
    assert reset.status_code == 200, reset.text
    data = reset.json()
    assert data["experiment"]["status"] == "ACTIVE"
    assert data["counts"]["joined"] == 0
    assert data["participants"] == []


def test_five_participants_complete_independently_and_aggregate(client: TestClient):
    experiment = active_experiment(client)
    code = experiment["code"]
    expected_completed = 5
    sessions = []
    tokens = []

    for index in range(expected_completed + 1):
        token = f"sim-{index}-{uuid.uuid4()}"
        joined = join(client, code, token)
        assert joined.status_code == 200, joined.text
        participant = joined.json()["participant"]
        started = start(client, participant["id"], token)
        assert started.status_code == 200, started.text
        session = started.json()
        if index == expected_completed:
            # A sixth participant starts but stays unfinished. Aggregates must
            # never include this session.
            sessions.append(("unfinished", session, token))
            continue

        for order_index, video in enumerate(session["videos"]):
            watch = 8.0 if order_index % (index + 2) == 0 else 2.0
            reaction = "like" if (order_index + index) % 4 == 0 else None
            record_view(
                client,
                session["id"],
                token,
                video["id"],
                watch,
                order_index=order_index,
                reaction=reaction,
                complete=order_index % 3 == 0,
            )
        completed = finish(client, session, token)
        assert completed.status_code == 200, completed.text
        assert completed.json()["state"] == "COMPLETED"
        sessions.append(("completed", session, token))
        tokens.append(token)

    # Exactly five frozen, independent snapshots.
    factory = client.app.state.session_factory
    db = factory()
    try:
        snapshot_count = db.scalar(select(func.count(PredictionSnapshot.id)))
        participant_count = db.scalar(
            select(func.count(ParticipantSession.id)).where(
                ParticipantSession.experiment_id == experiment["id"]
            )
        )
        event_experiments = db.scalars(
            select(Event.experiment_id).where(Event.session_id.is_not(None))
        ).all()
    finally:
        db.close()
    assert participant_count == 6
    assert snapshot_count == expected_completed
    assert all(value == experiment["id"] for value in event_experiments)

    results = client.get(f"/api/admin/experiments/{experiment['id']}/results")
    assert results.status_code == 200, results.text
    aggregate = results.json()
    assert aggregate["participants_completed"] == expected_completed
    assert len(aggregate["pair_stats"]) == 6
    assert all(
        pair["participants"] == expected_completed
        for pair in aggregate["pair_stats"]
    )
    assert sum(aggregate["outcome_totals"].values()) == 6 * expected_completed

    live = client.get(f"/api/admin/experiments/{experiment['id']}")
    assert live.status_code == 200
    snapshot = live.json()
    assert snapshot["counts"]["joined"] == 6
    assert snapshot["counts"]["completed"] == expected_completed
    assert snapshot["counts"]["watching"] == 1
    ready = [row for row in snapshot["participants"] if row["result_ready"]]
    assert len(ready) == expected_completed
    assert all(row["outcome_counts"] for row in ready)
    assert all(row["videos_watched"] > 0 for row in ready)

    # Individual results remain separate. Each frozen prediction is stable.
    first_session = sessions[0][1]
    first_token = sessions[0][2]
    first_predictions = client.get(
        f"/api/session/{first_session['id']}/predictions",
        headers=token_headers(first_token),
    )
    assert first_predictions.status_code == 200
    first_payload = first_predictions.json()
    assert len(first_payload["pairs"]) == 6
    assert first_payload["frozen"] is True

    # Verification is stored separately and cannot alter the snapshot.
    choices = {
        pair["pair_key"]: "both" for pair in first_payload["pairs"]
    }
    verified = client.post(
        f"/api/session/{first_session['id']}/verify",
        json={"choices": choices},
        headers=token_headers(first_token),
    )
    assert verified.status_code == 200, verified.text
    after = client.get(
        f"/api/session/{first_session['id']}/predictions",
        headers=token_headers(first_token),
    ).json()
    assert [pair["outcome"] for pair in after["pairs"]] == [
        pair["outcome"] for pair in first_payload["pairs"]
    ]
    assert after["verification"]["total"] == 6

    admin_individual = client.get(
        f"/api/admin/participants/{first_session['id']}/result"
    )
    assert admin_individual.status_code == 200
    assert admin_individual.json()["verification"]["total"] == 6

    csv_response = client.get(
        f"/api/admin/experiments/{experiment['id']}/export.csv"
    )
    assert csv_response.status_code == 200
    assert "text/csv" in csv_response.headers["content-type"]
    csv_text = csv_response.text
    assert "Participant 01" in csv_text
    assert "Participant 06" in csv_text
    assert csv_text.count("\n") >= 6


def test_experiment_websocket_streams_live_snapshot(client: TestClient):
    experiment = active_experiment(client)
    with client.websocket_connect(
        f"/ws/admin/experiments/{experiment['id']}"
    ) as websocket:
        payload = websocket.receive_json()
        assert payload["experiment"]["id"] == experiment["id"]
        assert payload["counts"]["joined"] >= 0
        assert "participants" in payload
