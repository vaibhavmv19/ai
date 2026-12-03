from __future__ import annotations

import csv
import io
import secrets
import socket
import threading
import uuid
from urllib.parse import urlsplit

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session as DbSession

from backend.intelligence.engine import PAIR_ORDER
from backend.intelligence.feature_engineering import build_features
from backend.intelligence.signal_extractor import extract_signals
from backend.models import (
    ActualPreference,
    Event,
    Experiment,
    ExperimentState,
    ParticipantSession,
    SessionState,
    Video,
)
from backend.session_service import (
    build_dashboard_summary,
    build_verification_summary,
    get_events,
    get_prediction_snapshot,
    get_session_videos,
    iso,
    session_state,
    utcnow,
)

_JOIN_LOCK = threading.Lock()
_JOIN_LOCKS: dict[int, threading.Lock] = {}
_JOIN_LOCKS_GUARD = threading.Lock()

CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"

STATE_LABELS = {
    SessionState.NOT_STARTED: "Not started",
    SessionState.IN_PROGRESS: "Watching",
    SessionState.FINALIZING: "Finalizing",
    SessionState.COMPLETED: "Completed",
    SessionState.VERIFIED: "Verified",
}


def _join_lock(experiment_id: int) -> threading.Lock:
    with _JOIN_LOCKS_GUARD:
        lock = _JOIN_LOCKS.get(experiment_id)
        if lock is None:
            lock = threading.Lock()
            _JOIN_LOCKS[experiment_id] = lock
        return lock


def lan_address() -> str | None:
    """Best-effort LAN IPv4 address of this machine, or None offline."""
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as probe:
            probe.settimeout(0.3)
            probe.connect(("8.8.8.8", 80))
            address = probe.getsockname()[0]
    except OSError:
        return None
    if not address or address.startswith("127.") or address == "0.0.0.0":
        return None
    return address


def _promote_loopback(base: str) -> str:
    """Replace a loopback origin with the machine's LAN address.

    Phones cannot open ``127.0.0.1``: that points at the phone itself. When the
    organizer opens the console on localhost, QR/join links must still resolve
    for the room, so the loopback host is swapped for the LAN IP.
    """
    if not base:
        return base
    parsed = urlsplit(base)
    if (parsed.hostname or "").lower() not in {"localhost", "127.0.0.1", "::1"}:
        return base
    lan = lan_address()
    if not lan:
        return base
    netloc = f"{lan}:{parsed.port}" if parsed.port else lan
    return f"{parsed.scheme or 'http'}://{netloc}"


def resolve_public_base(
    headers,
    base_url: str,
    configured: str | None = None,
) -> str:
    """Resolve the public application origin without hardcoding localhost.

    Deployment order of preference:
    1. ``BEHAVIORAL_PUBLIC_URL`` (reverse proxy / hosted deployment).
    2. ``X-Forwarded-Proto`` + ``X-Forwarded-Host`` (proxy-terminated TLS).
    3. The browser ``Origin`` / ``Referer`` (works for the Vite dev server and
       same-origin production builds).
    4. The request's own base URL.

    Loopback origins are promoted to the LAN address so a QR rendered from a
    localhost tab still works on participant phones.
    """

    if configured:
        return configured.rstrip("/")

    forwarded_host = (headers.get("x-forwarded-host") or "").split(",")[0].strip()
    if forwarded_host:
        proto = (
            (headers.get("x-forwarded-proto") or "").split(",")[0].strip()
            or "https"
        )
        return _promote_loopback(f"{proto}://{forwarded_host}".rstrip("/"))

    for header in ("origin", "referer"):
        value = headers.get(header)
        if not value:
            continue
        parsed = urlsplit(value)
        if parsed.scheme and parsed.netloc:
            return _promote_loopback(f"{parsed.scheme}://{parsed.netloc}".rstrip("/"))

    return _promote_loopback((base_url or "").rstrip("/"))


def generate_code(db: DbSession, length: int = 6) -> str:
    for _ in range(40):
        code = "".join(secrets.choice(CODE_ALPHABET) for _ in range(length))
        exists = db.scalar(select(Experiment.id).where(Experiment.code == code))
        if exists is None:
            return code
    raise RuntimeError("Could not allocate a unique experiment code.")


def ensure_default_experiment(db: DbSession) -> Experiment:
    """Make sure a fresh install has a ready-to-project experiment."""
    existing = db.scalar(select(Experiment).order_by(Experiment.id.asc()))
    if existing is not None:
        return existing
    now = utcnow()
    experiment = Experiment(
        code=generate_code(db),
        title="Classroom Experiment",
        status=ExperimentState.ACTIVE,
        created_at=now,
        started_at=now,
    )
    db.add(experiment)
    db.commit()
    db.refresh(experiment)
    return experiment


def get_experiment_or_404(db: DbSession, experiment_id: int) -> Experiment:
    experiment = db.get(Experiment, experiment_id)
    if experiment is None:
        raise HTTPException(status_code=404, detail="Experiment not found.")
    return experiment


def get_experiment_by_code_or_404(db: DbSession, code: str) -> Experiment:
    experiment = db.scalar(
        select(Experiment).where(Experiment.code == code.strip().upper())
    )
    if experiment is None:
        raise HTTPException(status_code=404, detail="Experiment code not found.")
    return experiment


def get_participant_or_404(db: DbSession, participant_id: str) -> ParticipantSession:
    participant = db.get(ParticipantSession, participant_id)
    if participant is None:
        raise HTTPException(status_code=404, detail="Participant not found.")
    return participant


def experiment_participants(
    db: DbSession, experiment_id: int
) -> list[ParticipantSession]:
    return list(
        db.scalars(
            select(ParticipantSession)
            .where(ParticipantSession.experiment_id == experiment_id)
            .order_by(
                ParticipantSession.participant_number.asc().nulls_last(),
                ParticipantSession.created_at.asc(),
            )
        ).all()
    )


def _total_video_count(db: DbSession) -> int:
    return int(db.scalar(select(func.count(Video.id))) or 0)


def _next_participant_number(db: DbSession, experiment: Experiment) -> int:
    highest = int(
        db.scalar(
            select(func.max(ParticipantSession.participant_number)).where(
                ParticipantSession.experiment_id == experiment.id
            )
        )
        or 0
    )
    return max(highest, int(experiment.participant_counter or 0)) + 1


def _allocate_participant(
    db: DbSession,
    experiment: Experiment,
    token: str,
    *,
    invite_slot: bool = False,
) -> ParticipantSession | None:
    """Insert one participant slot. The caller holds the per-round join lock."""

    for _ in range(3):
        number = _next_participant_number(db, experiment)
        participant = ParticipantSession(
            id=str(uuid.uuid4()),
            experiment_id=experiment.id,
            participant_number=number,
            display_name=f"Participant {number:02d}",
            client_token=token,
            invite_slot=invite_slot,
            created_at=utcnow(),
            status=SessionState.NOT_STARTED,
            video_order=[],
            current_index=0,
        )
        experiment.participant_counter = number
        db.add(participant)
        try:
            db.commit()
        except IntegrityError:
            db.rollback()
            db.refresh(experiment)
            continue
        db.refresh(participant)
        return participant
    return None


def create_participant_slot(
    db: DbSession, experiment: Experiment
) -> ParticipantSession:
    """Pre-create a fresh NOT_STARTED slot for its own per-participant QR code.

    The round status is ignored on purpose: organizers must be able to print or
    hand out participant QR codes while the round is still a draft, paused or
    closed. The slot only becomes a live session once the round is active.
    """

    token = secrets.token_urlsafe(32)
    with _join_lock(experiment.id):
        db.refresh(experiment)
        participant = _allocate_participant(
            db, experiment, token, invite_slot=True
        )
    if participant is None:
        raise HTTPException(
            status_code=503,
            detail="Could not allocate a participant slot. Please try again.",
        )
    return participant


def _claim_invite_slot(db: DbSession, participant: ParticipantSession) -> None:
    """Mark a pre-created slot as scanned so it stops being handed out again."""

    if not participant.invite_slot or participant.invite_claimed_at is not None:
        return
    participant.invite_claimed_at = utcnow()
    db.commit()
    db.refresh(participant)


def register_participant(
    db: DbSession,
    experiment: Experiment,
    *,
    client_token: str | None = None,
) -> tuple[ParticipantSession, str, bool]:
    """Register or resume one anonymous participant.

    The same browser token is idempotent inside an experiment, so refreshing
    the join page never creates a second participant. Participant numbers are
    allocated under a per-experiment lock and backed by a unique constraint.
    """

    token = (client_token or "").strip() or secrets.token_urlsafe(32)
    existing = db.scalar(
        select(ParticipantSession).where(
            ParticipantSession.experiment_id == experiment.id,
            ParticipantSession.client_token == token,
        )
    )
    if existing is not None:
        _claim_invite_slot(db, existing)
        return existing, token, False

    if experiment.status != ExperimentState.ACTIVE:
        raise HTTPException(
            status_code=409,
            detail={
                "message": (
                    "This experiment is not accepting new participants."
                    if experiment.status != ExperimentState.PAUSED
                    else "The organizer has paused this experiment."
                ),
                "experiment_state": experiment.status,
            },
        )

    with _join_lock(experiment.id):
        db.refresh(experiment)
        existing = db.scalar(
            select(ParticipantSession).where(
                ParticipantSession.experiment_id == experiment.id,
                ParticipantSession.client_token == token,
            )
        )
        if existing is not None:
            return existing, token, False
        if experiment.status != ExperimentState.ACTIVE:
            raise HTTPException(
                status_code=409,
                detail={
                    "message": "This experiment stopped accepting participants.",
                    "experiment_state": experiment.status,
                },
            )

        participant = _allocate_participant(db, experiment, token)
        if participant is not None:
            return participant, token, True

    raise HTTPException(
        status_code=503,
        detail="Could not allocate a participant slot. Please try again.",
    )


def participant_join_payload(
    db: DbSession,
    experiment: Experiment,
    participant: ParticipantSession,
    token: str,
) -> dict:
    state = session_state(participant)
    total = len(participant.video_order or []) or _total_video_count(db)
    observed = completed = 0
    if participant.video_order:
        events = get_events(db, participant.id)
        videos = get_session_videos(db, participant)
        signals = extract_signals(events, videos)
        features = build_features(signals)
        observed = sum(1 for video in features.videos if video.observed)
        completed = sum(1 for video in features.videos if video.completed)

    resume_path = {
        SessionState.NOT_STARTED: f"/join/{experiment.code}",
        SessionState.IN_PROGRESS: f"/feed/{participant.id}",
        SessionState.FINALIZING: f"/learning/{participant.id}",
        SessionState.COMPLETED: f"/results/{participant.id}",
        SessionState.VERIFIED: f"/verify/{participant.id}",
    }.get(state, f"/join/{experiment.code}")

    return {
        "experiment": experiment_payload(experiment),
        "participant": {
            "id": participant.id,
            "participant_number": participant.participant_number,
            "display_name": participant.display_name
            or f"Participant {participant.participant_number or 0:02d}",
            "state": state,
            "status": state.lower(),
            "consent_at": iso(participant.consent_at),
            "completed_at": iso(participant.completed_at),
            "verification_submitted_at": iso(participant.verification_submitted_at),
            "total_videos": total,
            "videos_watched": observed,
            "videos_completed": completed,
            "current_video_number": (
                min(total, participant.current_index + 1)
                if participant.video_order
                else 0
            ),
            "resume_path": resume_path,
            "result_ready": state in SessionState.TERMINAL,
        },
        "client_token": token,
        "started": participant.consent_at is not None,
    }


def public_experiment_info(db: DbSession, experiment: Experiment) -> dict:
    return {
        "experiment": experiment_payload(experiment),
        "total_videos": _total_video_count(db),
        "purpose": (
            "A short behavioural preference experiment. Fifteen anonymous "
            "clips, six independent preference estimates, and an explicit "
            "uncertainty check — no account and no personal profile required."
        ),
        "accepting_participants": experiment.status == ExperimentState.ACTIVE,
    }


def _participant_row(
    db: DbSession,
    participant: ParticipantSession,
    *,
    total_videos: int,
) -> dict:
    state = session_state(participant)
    videos = get_session_videos(db, participant)
    events = get_events(db, participant.id)
    total = len(videos) if videos else total_videos
    observed = completed = likes = dislikes = replays = pause_events = 0
    pause_seconds = 0.0
    watch_seconds = 0.0
    if videos:
        signals = extract_signals(events, videos)
        features = build_features(signals)
        observed = sum(1 for video in features.videos if video.observed)
        completed = sum(1 for video in features.videos if video.completed)
        likes = sum(1 for video in features.videos if video.reaction == "like")
        dislikes = sum(
            1 for video in features.videos if video.reaction == "dislike"
        )
        replays = sum(video.replays for video in features.videos)
        pause_events = sum(video.pause_count for video in features.videos)
        pause_seconds = sum(video.pause_seconds for video in features.videos)
        watch_seconds = signals.session.total_watch_seconds

    snapshot = get_prediction_snapshot(db, participant.id) if state in SessionState.TERMINAL else None
    outcome_counts = None
    if snapshot is not None:
        outcome_counts = snapshot.payload.get("outcome_counts")
    last_event = events[-1] if events else None
    label = participant.display_name or (
        f"Participant {participant.participant_number:02d}"
        if participant.participant_number
        else participant.id[:8].upper()
    )

    return {
        "id": participant.id,
        "short_id": participant.id[:8].upper(),
        "participant_number": participant.participant_number,
        "display_name": label,
        "state": state,
        "status": state.lower(),
        "status_label": STATE_LABELS.get(state, state.title()),
        "result_ready": state in SessionState.TERMINAL,
        "result_label": "Ready" if state in SessionState.TERMINAL else "Pending",
        "verification_submitted": bool(participant.verification_submitted_at),
        "joined_at": iso(participant.created_at),
        "consent_at": iso(participant.consent_at),
        "completed_at": iso(participant.completed_at),
        "last_event_at": iso(last_event.created_at) if last_event else None,
        "current_index": participant.current_index,
        "current_video_number": (
            min(total, max(1, participant.current_index + 1))
            if videos and state != SessionState.NOT_STARTED
            else 0
        ),
        "total_videos": total,
        "videos_watched": observed,
        "videos_completed": completed,
        "progress_percent": round(observed / total, 4) if total else 0.0,
        "completion_percent": round(completed / total, 4) if total else 0.0,
        "watch_seconds": round(watch_seconds, 2),
        "likes": likes,
        "dislikes": dislikes,
        "replays": replays,
        "pause_events": pause_events,
        "pause_seconds": round(pause_seconds, 2),
        "outcome_counts": outcome_counts,
        "last_event": (
            {
                "type": last_event.event_type,
                "created_at": iso(last_event.created_at),
            }
            if last_event is not None
            else None
        ),
    }


def experiment_counts(rows: list[dict]) -> dict:
    return {
        "joined": len(rows),
        "not_started": sum(
            1 for row in rows if row["state"] == SessionState.NOT_STARTED
        ),
        "watching": sum(
            1
            for row in rows
            if row["state"] in {SessionState.IN_PROGRESS, SessionState.FINALIZING}
        ),
        "completed": sum(1 for row in rows if row["result_ready"]),
        "verified": sum(1 for row in rows if row["state"] == SessionState.VERIFIED),
    }


def experiment_payload(experiment: Experiment, join_base: str | None = None) -> dict:
    join_path = f"/join/{experiment.code}"
    base = (join_base or "").rstrip("/")
    return {
        "id": experiment.id,
        "code": experiment.code,
        "title": experiment.title,
        "status": experiment.status,
        "state": experiment.status,
        "accepting_participants": experiment.status == ExperimentState.ACTIVE,
        "created_at": iso(experiment.created_at),
        "started_at": iso(experiment.started_at),
        "closed_at": iso(experiment.closed_at),
        "join_path": join_path,
        "join_url": f"{base}{join_path}" if base else join_path,
        "participant_counter": experiment.participant_counter,
    }


def participant_invite(
    experiment: Experiment,
    participant: ParticipantSession,
    base: str | None,
) -> dict:
    """One-per-participant join link that resolves to a pre-created slot."""

    base = (base or "").rstrip("/")
    path = f"/join/{experiment.code}"
    query = f"?invite={participant.client_token}" if participant.client_token else ""
    return {
        "participant_id": participant.id,
        "participant_number": participant.participant_number,
        "display_name": participant.display_name
        or f"Participant {participant.participant_number or 0:02d}",
        "invite_token": participant.client_token,
        "join_url": f"{base}{path}{query}" if base else f"{path}{query}",
        "created_at": iso(participant.created_at),
    }


def build_experiment_snapshot(
    db: DbSession,
    experiment: Experiment,
    *,
    join_base: str | None = None,
) -> dict:
    total_videos = _total_video_count(db)
    participants = experiment_participants(db, experiment.id)
    rows = [
        _participant_row(db, participant, total_videos=total_videos)
        for participant in participants
    ]
    counts = experiment_counts(rows)
    invites = [
        participant_invite(experiment, participant, join_base)
        for participant in participants
        if participant.client_token
        and participant.invite_slot
        and participant.invite_claimed_at is None
        and session_state(participant) == SessionState.NOT_STARTED
    ]
    return {
        "experiment": experiment_payload(experiment, join_base),
        "counts": counts,
        "participants": rows,
        "invites": invites,
        "server_time": iso(utcnow()),
        "dashboard": {
            "completed_only": True,
            "note": (
                "Live progress covers every participant. Prediction results are "
                "only available after that participant completes all 15 clips."
            ),
        },
    }


def experiment_list_item(db: DbSession, experiment: Experiment) -> dict:
    rows = experiment_participants(db, experiment.id)
    states = [session_state(participant) for participant in rows]
    return {
        **experiment_payload(experiment),
        "counts": {
            "joined": len(rows),
            "not_started": sum(
                1 for state in states if state == SessionState.NOT_STARTED
            ),
            "watching": sum(
                1
                for state in states
                if state in {SessionState.IN_PROGRESS, SessionState.FINALIZING}
            ),
            "completed": sum(
                1 for state in states if state in SessionState.TERMINAL
            ),
        },
    }


def _pair_stats_template() -> dict[str, dict]:
    return {
        pair_key: {
            "pair_key": pair_key,
            "pair_label": "",
            "left_category": "",
            "right_category": "",
            "counts": {
                "strong": 0,
                "moderate": 0,
                "both": 0,
                "inconclusive": 0,
            },
            "left_share_sum": 0.0,
            "right_share_sum": 0.0,
            "confidence_sum": 0.0,
            "evidence_sum": 0.0,
            "participants": 0,
        }
        for pair_key in PAIR_ORDER
    }


def build_experiment_results(db: DbSession, experiment: Experiment) -> dict:
    """Aggregate completed predictions only, never partial sessions."""
    participants = experiment_participants(db, experiment.id)
    total_videos = _total_video_count(db)
    completed_rows = []
    participant_outcomes = []
    pair_stats = _pair_stats_template()
    outcome_totals = {
        "strong": 0,
        "moderate": 0,
        "both": 0,
        "inconclusive": 0,
    }
    verified = 0

    for participant in participants:
        state = session_state(participant)
        if state not in SessionState.TERMINAL:
            continue
        snapshot = get_prediction_snapshot(db, participant.id)
        if snapshot is None:
            continue
        payload = snapshot.payload
        row = _participant_row(db, participant, total_videos=total_videos)
        completed_rows.append(row)
        if participant.verification_submitted_at:
            verified += 1
        pair_outcomes = {}
        for pair in payload.get("pairs", []):
            pair_key = pair.get("pair_key")
            if pair_key not in pair_stats:
                pair_stats[pair_key] = {
                    "pair_key": pair_key,
                    "pair_label": pair.get("pair_label", pair_key),
                    "left_category": pair.get("left_category", ""),
                    "right_category": pair.get("right_category", ""),
                    "counts": {
                        "strong": 0,
                        "moderate": 0,
                        "both": 0,
                        "inconclusive": 0,
                    },
                    "left_share_sum": 0.0,
                    "right_share_sum": 0.0,
                    "confidence_sum": 0.0,
                    "evidence_sum": 0.0,
                    "participants": 0,
                }
            stats = pair_stats[pair_key]
            stats["pair_label"] = pair.get("pair_label", stats["pair_label"])
            stats["left_category"] = pair.get("left_category", stats["left_category"])
            stats["right_category"] = pair.get(
                "right_category", stats["right_category"]
            )
            outcome = pair.get("outcome", "inconclusive")
            stats["counts"][outcome] = stats["counts"].get(outcome, 0) + 1
            outcome_totals[outcome] = outcome_totals.get(outcome, 0) + 1
            stats["left_share_sum"] += float(
                pair.get("probabilities", {}).get("left", 0.0)
            )
            stats["right_share_sum"] += float(
                pair.get("probabilities", {}).get("right", 0.0)
            )
            stats["confidence_sum"] += float(pair.get("confidence", 0.0))
            stats["evidence_sum"] += float(
                pair.get("explanation", {}).get("effective_evidence", 0.0)
            )
            stats["participants"] += 1
            pair_outcomes[pair_key] = {
                "outcome": outcome,
                "predicted_choice": pair.get("predicted_choice"),
                "predicted_label": pair.get("predicted_label"),
            }
        participant_outcomes.append(
            {
                "id": participant.id,
                "short_id": participant.id[:8].upper(),
                "participant_number": participant.participant_number,
                "display_name": row["display_name"],
                "state": state,
                "verified": bool(participant.verification_submitted_at),
                "pairs": pair_outcomes,
            }
        )

    ordered_stats = []
    for pair_key in PAIR_ORDER + [
        key for key in pair_stats if key not in PAIR_ORDER
    ]:
        stats = pair_stats.get(pair_key)
        if stats is None or stats["participants"] == 0:
            continue
        n = stats["participants"]
        ordered_stats.append(
            {
                "pair_key": stats["pair_key"],
                "pair_label": stats["pair_label"],
                "left_category": stats["left_category"],
                "right_category": stats["right_category"],
                "participants": n,
                "counts": stats["counts"],
                "average_left_share": round(stats["left_share_sum"] / n, 4),
                "average_right_share": round(stats["right_share_sum"] / n, 4),
                "average_confidence": round(stats["confidence_sum"] / n, 4),
                "average_evidence": round(stats["evidence_sum"] / n, 2),
            }
        )

    return {
        "experiment": experiment_payload(experiment),
        "completed_participants": completed_rows,
        "participant_outcomes": participant_outcomes,
        "participants_completed": len(completed_rows),
        "participants_verified": verified,
        "outcome_totals": outcome_totals,
        "pair_stats": ordered_stats,
        "note": (
            "Aggregate results use completed participants only. They describe "
            "engagement patterns in this short experiment, not validated group "
            "psychology or real-world preference probabilities."
        ),
        "generated_at": iso(utcnow()),
    }


def build_participant_result(db: DbSession, participant: ParticipantSession) -> dict:
    state = session_state(participant)
    if state not in SessionState.TERMINAL:
        raise HTTPException(
            status_code=409,
            detail={
                "message": "This participant has not completed the experiment yet.",
                "state": state,
            },
        )
    snapshot = get_prediction_snapshot(db, participant.id)
    if snapshot is None:
        raise HTTPException(
            status_code=409,
            detail="The prediction snapshot has not been frozen yet.",
        )
    payload = dict(snapshot.payload)
    payload["frozen"] = True
    payload["frozen_at"] = payload.get("frozen_at") or iso(snapshot.created_at)
    payload["state"] = state
    payload["completed_at"] = iso(participant.completed_at)
    payload["dashboard"] = build_dashboard_summary(db, participant)
    payload["participant"] = {
        "id": participant.id,
        "short_id": participant.id[:8].upper(),
        "participant_number": participant.participant_number,
        "display_name": participant.display_name
        or (
            f"Participant {participant.participant_number:02d}"
            if participant.participant_number
            else participant.id[:8].upper()
        ),
        "experiment_id": participant.experiment_id,
        "experiment_code": participant.experiment.code
        if participant.experiment
        else None,
        "experiment_title": participant.experiment.title
        if participant.experiment
        else None,
        "verification_submitted": bool(participant.verification_submitted_at),
    }
    if participant.verification_submitted_at:
        from backend.models import ActualPreference

        rows = list(
            db.scalars(
                select(ActualPreference).where(
                    ActualPreference.session_id == participant.id
                )
            ).all()
        )
        payload["verification"] = build_verification_summary(rows, snapshot.payload)
    return payload


def build_experiment_csv(db: DbSession, experiment: Experiment) -> str:
    snapshot = build_experiment_results(db, experiment)
    participants = experiment_participants(db, experiment.id)
    pair_keys = PAIR_ORDER
    pair_labels: dict[str, tuple[str, str, str]] = {
        key: (key, "", "") for key in pair_keys
    }
    rows_by_id = {}
    for participant in participants:
        snap = get_prediction_snapshot(db, participant.id)
        if snap is not None:
            for pair in snap.payload.get("pairs", []):
                rows_by_id.setdefault(participant.id, {})[pair["pair_key"]] = pair
                pair_labels[pair["pair_key"]] = (
                    pair.get("pair_label", pair["pair_key"]),
                    pair.get("left_category", ""),
                    pair.get("right_category", ""),
                )

    buffer = io.StringIO()
    writer = csv.writer(buffer)
    header = [
        "Participant",
        "Participant ID",
        "State",
        "Joined at",
        "Completed at",
        "Verified",
        "Videos watched",
        "Watch seconds",
        "Likes",
        "Dislikes",
        "Replays",
        "Pauses",
    ]
    for key in pair_keys:
        label, left, right = pair_labels[key]
        header.extend(
            [
                f"{label}: prediction",
                f"{label}: classification",
                f"{label}: confidence",
                f"{label}: {left or 'left'} engagement",
                f"{label}: {right or 'right'} engagement",
                f"{label}: evidence",
                f"{label}: actual choice",
                f"{label}: comparison",
            ]
        )
    writer.writerow(header)

    row_lookup = {
        row["id"]: row for row in snapshot.get("completed_participants", [])
    }
    verification_lookup = {}
    for participant in participants:
        rows = db.scalars(
            select(ActualPreference).where(
                ActualPreference.session_id == participant.id
            )
        ).all()
        verification_lookup[participant.id] = {
            row.pair_key: row.comparison for row in rows
        }

    for participant in participants:
        row = row_lookup.get(participant.id)
        state = session_state(participant)
        base = [
            participant.display_name
            or (
                f"Participant {participant.participant_number:02d}"
                if participant.participant_number
                else participant.id[:8].upper()
            ),
            participant.id,
            STATE_LABELS.get(state, state.title()),
            iso(participant.created_at) or "",
            iso(participant.completed_at) or "",
            "yes" if participant.verification_submitted_at else "no",
            row["videos_watched"] if row else 0,
            row["watch_seconds"] if row else 0,
            row["likes"] if row else 0,
            row["dislikes"] if row else 0,
            row["replays"] if row else 0,
            row["pause_events"] if row else 0,
        ]
        pair_payloads = rows_by_id.get(participant.id, {})
        for key in pair_keys:
            pair = pair_payloads.get(key)
            if pair is None:
                base.extend([""] * 8)
                continue
            verification = verification_lookup.get(participant.id, {}).get(key)
            confidence = pair.get("confidence", 0.0)
            left = pair.get("probabilities", {}).get("left", 0.0)
            right = pair.get("probabilities", {}).get("right", 0.0)
            base.extend(
                [
                    pair.get("predicted_label", ""),
                    pair.get("outcome_label", pair.get("outcome", "")),
                    f"{float(confidence) * 100:.1f}%",
                    f"{float(left) * 100:.1f}%",
                    f"{float(right) * 100:.1f}%",
                    pair.get("explanation", {}).get("effective_evidence", 0),
                    verification.get("actual_label", "") if verification else "",
                    verification.get("status_label", "") if verification else "",
                ]
            )
        writer.writerow(base)
    return buffer.getvalue()
