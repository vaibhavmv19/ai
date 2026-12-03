from __future__ import annotations

import secrets
import threading
from datetime import datetime, timezone
from urllib.parse import quote

from fastapi import HTTPException
from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session as DbSession

from backend.intelligence.engine import PAIR_ORDER, predict_session
from backend.intelligence.feature_engineering import build_features
from backend.intelligence.signal_extractor import extract_signals
from backend.models import (
    ActualPreference,
    Event,
    FeatureSnapshot,
    ParticipantSession,
    PredictionSnapshot,
    SessionState,
    Video,
)


FINALIZE_REASONS = {"final_video_ended", "user_finished"}

_FINALIZE_LOCKS: dict[str, threading.RLock] = {}
_FINALIZE_LOCKS_GUARD = threading.Lock()


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def iso(value: datetime | None) -> str | None:
    if value is None:
        return None
    if value.tzinfo is None:
        value = value.replace(tzinfo=timezone.utc)
    return value.isoformat()


def _finalize_lock(session_id: str) -> threading.RLock:
    with _FINALIZE_LOCKS_GUARD:
        lock = _FINALIZE_LOCKS.get(session_id)
        if lock is None:
            lock = threading.RLock()
            _FINALIZE_LOCKS[session_id] = lock
        return lock


def session_state(session: ParticipantSession) -> str:
    """Return the canonical lifecycle state, tolerating legacy rows."""
    if session.verification_submitted_at:
        return SessionState.VERIFIED
    if session.predictions_frozen_at:
        return SessionState.COMPLETED
    if session.status == SessionState.FINALIZING:
        return SessionState.FINALIZING
    if session.status == SessionState.COMPLETED:
        return SessionState.COMPLETED
    if session.status == SessionState.VERIFIED:
        return SessionState.VERIFIED
    if session.status == SessionState.NOT_STARTED and not session.consent_at:
        return SessionState.NOT_STARTED
    return SessionState.IN_PROGRESS


def dashboard_unlocked(session: ParticipantSession) -> bool:
    return session_state(session) in SessionState.TERMINAL


def get_session_or_404(db: DbSession, session_id: str) -> ParticipantSession:
    session = db.get(ParticipantSession, session_id)
    if session is None:
        raise HTTPException(status_code=404, detail="Session not found")
    return session


def require_participant_access(
    session: ParticipantSession, token: str | None
) -> None:
    """Isolate one participant's session from every other browser.

    Legacy standalone sessions (created before the multi-participant flow) have
    no client token and remain accessible by their unguessable UUID. Sessions
    created through a QR join are always bound to the token generated in that
    participant's browser.
    """
    if not session.client_token:
        return
    if not token or not secrets.compare_digest(token, session.client_token):
        raise HTTPException(
            status_code=403,
            detail="This participant session belongs to another device.",
        )


def get_session_videos(db: DbSession, session: ParticipantSession) -> list[Video]:
    order = [int(video_id) for video_id in (session.video_order or [])]
    if not order:
        return []
    videos = db.scalars(select(Video).where(Video.id.in_(order))).all()
    lookup = {video.id: video for video in videos}
    return [lookup[video_id] for video_id in order if video_id in lookup]


def get_events(db: DbSession, session_id: str) -> list[Event]:
    return list(
        db.scalars(
            select(Event)
            .where(Event.session_id == session_id)
            .order_by(Event.id.asc())
        ).all()
    )


def get_prediction_snapshot(
    db: DbSession, session_id: str
) -> PredictionSnapshot | None:
    return db.scalars(
        select(PredictionSnapshot)
        .where(PredictionSnapshot.session_id == session_id)
        .order_by(PredictionSnapshot.id.desc())
    ).first()


def _last_video_id(session: ParticipantSession) -> int | None:
    order = session.video_order or []
    if not order:
        return None
    try:
        return int(order[-1])
    except (TypeError, ValueError):
        return None


def _final_video_ended(db: DbSession, session: ParticipantSession) -> bool:
    last_id = _last_video_id(session)
    if last_id is None:
        return False
    return (
        db.scalars(
            select(Event).where(
                Event.session_id == session.id,
                Event.event_type == "ended",
                Event.video_id == last_id,
            )
        ).first()
        is not None
    )


def _final_clip_reached(db: DbSession, session: ParticipantSession) -> bool:
    total = len(session.video_order or [])
    if total == 0:
        return False
    if session.current_index >= total - 1:
        return True
    last_id = _last_video_id(session)
    if last_id is None:
        return False
    return (
        db.scalars(
            select(Event).where(
                Event.session_id == session.id,
                Event.video_id == last_id,
                Event.event_type.in_(["view", "scroll", "heartbeat", "ended", "replay"]),
            )
        ).first()
        is not None
    )


def ensure_session_complete(
    session: ParticipantSession, *, status_code: int = 403
) -> None:
    state = session_state(session)
    if state in SessionState.TERMINAL:
        return
    if state == SessionState.FINALIZING:
        message = (
            "Predictions are finalizing. The dashboard opens as soon as the "
            "snapshot is frozen."
        )
    elif state == SessionState.NOT_STARTED:
        message = "This experiment has not started yet."
    else:
        message = (
            "The live results dashboard and prediction data are locked until "
            "the 15-clip experiment is complete."
        )
    raise HTTPException(
        status_code=status_code,
        detail={"message": message, "state": state},
    )


def serialize_public_video(video: Video, order_index: int) -> dict:
    return {
        "id": video.id,
        "order_index": order_index,
        "url": f"/videos/{quote(video.filename)}",
        "available": bool(video.available),
        "duration_seconds": float(video.duration_seconds or 8.0),
    }


def serialize_public_session(db: DbSession, session: ParticipantSession) -> dict:
    videos = get_session_videos(db, session)
    event_rows = db.execute(
        select(Event.video_id, Event.event_type).where(Event.session_id == session.id)
    ).all()
    observed_ids = {row[0] for row in event_rows if row[0] is not None}
    completed_ids = {
        row[0]
        for row in event_rows
        if row[0] is not None and row[1] == "ended"
    }
    observed = len(observed_ids)
    completed = len(completed_ids)
    last_id = _last_video_id(session)
    state = session_state(session)
    snapshot = get_prediction_snapshot(db, session.id)
    verification = None
    if session.verification_submitted_at:
        rows = db.scalars(
            select(ActualPreference).where(
                ActualPreference.session_id == session.id
            )
        ).all()
        if snapshot:
            verification = build_verification_summary(list(rows), snapshot.payload)

    experiment = session.experiment
    return {
        "id": session.id,
        "experiment": (
            {
                "id": experiment.id,
                "code": experiment.code,
                "title": experiment.title,
                "status": experiment.status,
                "accepting_participants": experiment.status == "ACTIVE",
            }
            if experiment is not None
            else None
        ),
        "participant": {
            "number": session.participant_number,
            "display_name": session.display_name
            or (
                f"Participant {session.participant_number:02d}"
                if session.participant_number
                else session.id[:8].upper()
            ),
        },
        "created_at": iso(session.created_at),
        "consent_at": iso(session.consent_at),
        "state": state,
        "status": state.lower(),
        "completed_at": iso(session.completed_at),
        "predictions_frozen_at": iso(session.predictions_frozen_at),
        "verification_submitted_at": iso(session.verification_submitted_at),
        "dashboard_unlocked": state in SessionState.TERMINAL,
        "experiment_complete": state in SessionState.TERMINAL,
        "final_clip_reached": bool(
            videos and (session.current_index >= len(videos) - 1 or last_id in observed_ids)
        ),
        "final_video_ended": bool(last_id is not None and last_id in completed_ids),
        "progress": {
            "total_videos": len(videos),
            "current_index": session.current_index,
            "current_video_number": (
                min(len(videos), session.current_index + 1) if videos else 0
            ),
            "videos_observed": observed,
            "videos_completed": completed,
            "percent": round(observed / len(videos), 4) if videos else 0.0,
            "completion_percent": round(completed / len(videos), 4) if videos else 0.0,
        },
        "videos": [
            serialize_public_video(video, index) for index, video in enumerate(videos)
        ],
        "prediction_status": (
            "frozen"
            if session.predictions_frozen_at
            else "finalizing"
            if state == SessionState.FINALIZING
            else "collecting"
        ),
        "verification": verification,
    }


def freeze_predictions(
    db: DbSession, session: ParticipantSession
) -> tuple[PredictionSnapshot, dict]:
    """Create and freeze the prediction snapshot exactly once.

    Sequential retries, refreshes and concurrent finalisation requests all
    converge on the same snapshot. The caller must persist the session before
    asking for a freeze (the finalize helper does this).
    """
    with _finalize_lock(session.id):
        existing = get_prediction_snapshot(db, session.id)
        if existing is not None:
            desired = (
                SessionState.VERIFIED
                if session.verification_submitted_at
                else SessionState.COMPLETED
            )
            if session.status != desired:
                session.status = desired
                db.commit()
            return existing, existing.payload

        now = utcnow()
        session.completed_at = session.completed_at or now
        session.status = SessionState.FINALIZING
        db.commit()

        videos = get_session_videos(db, session)
        events = get_events(db, session.id)
        payload = predict_session(session, events, videos)
        payload["frozen"] = True
        payload["frozen_at"] = iso(now)
        payload["session_state"] = SessionState.COMPLETED
        snapshot = PredictionSnapshot(
            session_id=session.id,
            payload=payload,
            algorithm_version=payload["algorithm_version"],
            frozen=True,
            created_at=now,
        )
        db.add(snapshot)

        session.completed_at = session.completed_at or now
        session.predictions_frozen_at = now
        session.status = (
            SessionState.VERIFIED
            if session.verification_submitted_at
            else SessionState.COMPLETED
        )

        db.execute(
            delete(FeatureSnapshot).where(FeatureSnapshot.session_id == session.id)
        )
        signals = extract_signals(events, videos)
        features = build_features(signals)
        for video_feature in features.videos:
            db.add(
                FeatureSnapshot(
                    session_id=session.id,
                    video_id=video_feature.video_id,
                    features=video_feature.to_dict(),
                    created_at=now,
                )
            )
        try:
            db.commit()
        except IntegrityError:
            # A concurrent request won the race. Return the winner.
            db.rollback()
            existing = get_prediction_snapshot(db, session.id)
            if existing is None:
                raise
            return existing, existing.payload
        db.refresh(snapshot)
        return snapshot, payload


def finalize_session(
    db: DbSession,
    session: ParticipantSession,
    reason: str | None = None,
) -> tuple[PredictionSnapshot, dict, bool]:
    """Validate completion, then freeze the snapshot idempotently.

    Completion is allowed only when the participant actually reached the final
    clip (explicit finish) or the final clip emitted an ``ended`` event. Merely
    scrolling past the last clip does not complete the experiment.
    """
    reason = reason or "user_finished"
    if reason not in FINALIZE_REASONS:
        raise HTTPException(
            status_code=400,
            detail="Completion reason must be final_video_ended or user_finished.",
        )

    with _finalize_lock(session.id):
        db.refresh(session)
        existing = get_prediction_snapshot(db, session.id)
        if existing is not None:
            desired = (
                SessionState.VERIFIED
                if session.verification_submitted_at
                else SessionState.COMPLETED
            )
            if session.status != desired:
                session.status = desired
                db.commit()
            return existing, existing.payload, True

        state = session_state(session)
        if state == SessionState.NOT_STARTED:
            raise HTTPException(
                status_code=409,
                detail="This experiment has not started yet.",
            )
        if state == SessionState.IN_PROGRESS:
            if reason == "final_video_ended":
                if not _final_video_ended(db, session):
                    raise HTTPException(
                        status_code=409,
                        detail=(
                            "The final clip has not ended. Finish it or use the "
                            "explicit finish action after reaching the last clip."
                        ),
                    )
            elif not _final_clip_reached(db, session):
                raise HTTPException(
                    status_code=409,
                    detail=(
                        "Reach the final clip before finishing the experiment."
                    ),
                )
            session.status = SessionState.FINALIZING
            session.completed_at = session.completed_at or utcnow()
            db.commit()
        elif state == SessionState.FINALIZING:
            session.completed_at = session.completed_at or utcnow()
            db.commit()
        elif state not in SessionState.TERMINAL:
            raise HTTPException(
                status_code=409,
                detail=f"This session cannot be completed from state {state}.",
            )

        snapshot, payload = freeze_predictions(db, session)
        return snapshot, payload, False


def build_dashboard_summary(db: DbSession, session: ParticipantSession) -> dict:
    """Derived session facts used by the completed dashboard.

    These values are computed from stored events; they never modify the frozen
    prediction payload.
    """
    videos = get_session_videos(db, session)
    events = get_events(db, session.id)
    signals = extract_signals(events, videos)
    features = build_features(signals)
    total = len(videos)

    completed = sum(1 for video in features.videos if video.completed)
    observed = sum(1 for video in features.videos if video.observed)
    likes = sum(1 for video in features.videos if video.reaction == "like")
    dislikes = sum(1 for video in features.videos if video.reaction == "dislike")
    replays = sum(video.replays for video in features.videos)
    pause_events = sum(video.pause_count for video in features.videos)
    pause_seconds = sum(video.pause_seconds for video in features.videos)
    skips = sum(1 for video in features.videos if video.skip_indicator)
    unavailable = [
        {
            "clip": f"{index + 1:02d}",
            "category": video.category,
        }
        for index, video in enumerate(features.videos)
        if not video.available
    ]

    video_watch = []
    for index, video in enumerate(features.videos):
        video_watch.append(
            {
                "clip": f"{index + 1:02d}",
                "label": f"Video {index + 1}",
                "category": video.category,
                "pair_key": video.pair_key,
                "side": video.side,
                "available": video.available,
                "observed": video.observed,
                "seconds": round(video.watched_seconds, 2),
                "duration": round(video.duration, 2),
                "completion_pct": round(video.completion_ratio * 100),
                "engagement_pct": round(video.engagement_score * 100),
                "reaction": video.reaction,
                "replays": video.replays,
                "pause_count": video.pause_count,
                "pause_seconds": round(video.pause_seconds, 2),
            }
        )

    category_engagement = []
    for category in features.categories.values():
        category_engagement.append(
            {
                "category": category.category,
                "pair_key": category.pair_key,
                "pair_label": category.pair_label,
                "side": category.side,
                "engagement_pct": round(category.mean_engagement * 100),
                "evidence": round(category.evidence, 2),
                "observed_videos": category.observed_videos,
                "watched_seconds": round(category.watched_seconds, 2),
                "likes": category.likes,
                "dislikes": category.dislikes,
                "replays": category.replays,
            }
        )

    return {
        "videos_watched": observed,
        "total_videos": total,
        "completed_videos": completed,
        "completion_rate": round(completed / total, 4) if total else 0.0,
        "observation_rate": round(observed / total, 4) if total else 0.0,
        "total_watch_seconds": signals.session.total_watch_seconds,
        "likes": likes,
        "dislikes": dislikes,
        "replays": replays,
        "pause_events": pause_events,
        "pause_seconds": round(pause_seconds, 2),
        "skips": skips,
        "rapid_transitions": signals.session.rapid_transitions,
        "scroll_events": signals.session.scroll_events,
        "median_scroll_dwell_ms": signals.session.median_scroll_dwell_ms,
        "unavailable_videos": unavailable,
        "video_watch": video_watch,
        "category_engagement": category_engagement,
        "neutral_engagement": round(features.neutral_engagement, 4),
    }


def _status_for_pair(predicted_choice: str, actual_choice: str) -> tuple[str, str]:
    if predicted_choice == "inconclusive":
        return "unresolved", "AI was inconclusive"
    if actual_choice == "neither":
        return "neutral", "You chose neither"
    if predicted_choice == actual_choice:
        return "match", "Exact match"
    if predicted_choice == "both" and actual_choice in {"left", "right"}:
        return "partial", "AI said both; you leaned one way"
    if actual_choice == "both" and predicted_choice in {"left", "right"}:
        return "partial", "AI chose one; you said both"
    return "mismatch", "Different choice"


def build_verification_summary(rows: list[ActualPreference], prediction_payload: dict) -> dict:
    pair_lookup = {
        pair["pair_key"]: pair for pair in prediction_payload.get("pairs", [])
    }
    ordered_rows = sorted(
        rows,
        key=lambda row: PAIR_ORDER.index(row.pair_key)
        if row.pair_key in PAIR_ORDER
        else 99,
    )
    pairs = [row.comparison for row in ordered_rows]
    matches = sum(1 for pair in pairs if pair["status"] == "match")
    partial = sum(1 for pair in pairs if pair["status"] == "partial")
    mismatches = sum(1 for pair in pairs if pair["status"] == "mismatch")
    unresolved = sum(1 for pair in pairs if pair["status"] == "unresolved")
    neutral = sum(1 for pair in pairs if pair["status"] == "neutral")
    decisive = [
        pair
        for pair in pairs
        if pair["predicted_choice"] in {"left", "right"}
    ]
    decisive_matches = sum(1 for pair in decisive if pair["status"] == "match")
    both_predictions = [
        pair for pair in pairs if pair["predicted_choice"] == "both"
    ]
    both_matches = sum(1 for pair in both_predictions if pair["status"] == "match")
    total = len(pairs)

    if total == 0:
        headline = "No comparison available."
    elif matches == total:
        headline = "The model matched every answer."
    else:
        headline = f"The model matched {matches} of {total} answers."

    return {
        "pairs": pairs,
        "total": total,
        "matches": matches,
        "partial": partial,
        "mismatches": mismatches,
        "unresolved": unresolved,
        "neutral_answers": neutral,
        "agreement_rate": round(matches / total, 4) if total else 0.0,
        "decisive_predictions": len(decisive),
        "decisive_matches": decisive_matches,
        "decisive_accuracy": round(decisive_matches / len(decisive), 4)
        if decisive
        else 0.0,
        "both_predictions": len(both_predictions),
        "both_matches": both_matches,
        "inconclusive_predictions": unresolved,
        "headline": headline,
        "note": (
            "Predictions were frozen before these answers were collected. "
            "Your answers were never used to update the model."
        ),
    }


def verify_session(
    db: DbSession,
    session: ParticipantSession,
    choices: dict[str, str],
) -> dict:
    snapshot = get_prediction_snapshot(db, session.id)
    if snapshot is None or not session.predictions_frozen_at:
        raise HTTPException(
            status_code=409,
            detail="Complete the experiment and freeze predictions before verification.",
        )

    pairs = {
        pair["pair_key"]: pair for pair in snapshot.payload.get("pairs", [])
    }
    expected = set(pairs.keys())
    provided = set(choices.keys())
    if expected != provided:
        missing = sorted(expected - provided)
        unknown = sorted(provided - expected)
        raise HTTPException(
            status_code=400,
            detail={
                "message": "All six preference pairs must be answered.",
                "missing": missing,
                "unknown": unknown,
            },
        )

    existing_rows = list(
        db.scalars(
            select(ActualPreference).where(
                ActualPreference.session_id == session.id
            )
        ).all()
    )
    if existing_rows:
        existing_choices = {row.pair_key: row.choice for row in existing_rows}
        if existing_choices != choices:
            raise HTTPException(
                status_code=409,
                detail="Verification answers are already frozen and cannot be changed.",
            )
        return build_verification_summary(existing_rows, snapshot.payload)

    now = utcnow()
    rows: list[ActualPreference] = []
    for pair_key, pair in pairs.items():
        predicted_choice = pair["predicted_choice"]
        actual_choice = choices[pair_key]
        left_category = pair["left_category"]
        right_category = pair["right_category"]
        if predicted_choice == "left":
            predicted_label = left_category
        elif predicted_choice == "right":
            predicted_label = right_category
        elif predicted_choice == "both":
            predicted_label = "Both"
        else:
            predicted_label = "Inconclusive"
        if actual_choice == "left":
            actual_label = left_category
        elif actual_choice == "right":
            actual_label = right_category
        elif actual_choice == "both":
            actual_label = "Both"
        else:
            actual_label = "Neither"
        status, status_label = _status_for_pair(predicted_choice, actual_choice)
        comparison = {
            "pair_key": pair_key,
            "pair_label": pair["pair_label"],
            "left_category": left_category,
            "right_category": right_category,
            "predicted_choice": predicted_choice,
            "predicted_label": predicted_label,
            "actual_choice": actual_choice,
            "actual_label": actual_label,
            "predicted_probabilities": pair["probabilities"],
            "status": status,
            "status_label": status_label,
        }
        row = ActualPreference(
            session_id=session.id,
            pair_key=pair_key,
            choice=actual_choice,
            predicted_choice=predicted_choice,
            comparison=comparison,
            created_at=now,
        )
        db.add(row)
        rows.append(row)

    session.verification_submitted_at = now
    session.status = SessionState.VERIFIED
    db.commit()
    for row in rows:
        db.refresh(row)
    return build_verification_summary(rows, snapshot.payload)
