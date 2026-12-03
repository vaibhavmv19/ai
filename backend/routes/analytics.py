from __future__ import annotations

import asyncio
import json
from datetime import datetime, timezone

from fastapi import (
    APIRouter,
    Depends,
    Header,
    HTTPException,
    WebSocket,
    WebSocketDisconnect,
)
from sqlalchemy import desc, distinct, func, select
from sqlalchemy.orm import Session as DbSession

from backend.auth import require_admin, socket_is_admin
from backend.database import get_db
from backend.intelligence.engine import build_prediction_timeline
from backend.intelligence.feature_engineering import build_features
from backend.intelligence.signal_extractor import extract_signals
from backend.models import Event, ParticipantSession, SessionState, Video
from backend.session_service import (
    ensure_session_complete,
    get_events,
    get_prediction_snapshot,
    get_session_or_404,
    get_session_videos,
    iso,
    require_participant_access,
    session_state,
)


router = APIRouter(tags=["analytics"])

EVENT_LABELS = {
    "view": "Viewed clip",
    "video_meta": "Video metadata",
    "heartbeat": "Playback heartbeat",
    "play": "Played clip",
    "pause": "Paused clip",
    "resume": "Resumed clip",
    "ended": "Finished clip",
    "reaction": "Reaction",
    "replay": "Replayed clip",
    "scroll": "Scrolled to clip",
}


def _short_id(session_id: str) -> str:
    return session_id[:8].upper()


def _event_description(event: Event, video: Video | None) -> str:
    payload = event.payload or {}
    if event.event_type == "reaction":
        value = str(payload.get("value", "none"))
        if value == "like":
            return "Liked clip"
        if value == "dislike":
            return "Disliked clip"
        return "Cleared reaction"
    if event.event_type == "heartbeat":
        return f"Watching · {float(payload.get('position', 0)):.1f}s position"
    if event.event_type == "scroll":
        return f"Scrolled from {int(payload.get('from_index', 0)) + 1} to {int(payload.get('to_index', 0)) + 1}"
    if event.event_type == "ended":
        return "Watched to the end"
    if event.event_type == "replay":
        return "Replayed clip"
    if event.event_type == "pause":
        return "Paused playback"
    if event.event_type == "resume":
        return "Resumed playback"
    return EVENT_LABELS.get(event.event_type, event.event_type.replace("_", " ").title())


def _serialize_event(event: Event, video: Video | None, index_lookup: dict[int, int]) -> dict:
    return {
        "id": event.id,
        "type": event.event_type,
        "label": EVENT_LABELS.get(event.event_type, event.event_type.replace("_", " ").title()),
        "description": _event_description(event, video),
        "clip": (
            f"Clip {index_lookup.get(video.id, 0) + 1:02d}" if video is not None else None
        ),
        "category": video.category if video is not None else None,
        "created_at": iso(event.created_at),
        "payload": {
            key: value
            for key, value in (event.payload or {}).items()
            if key
            in {
                "position",
                "watched_delta",
                "value",
                "to_index",
                "from_index",
                "dwell_ms",
                "duration",
            }
        },
    }


def build_analytics(db: DbSession, session: ParticipantSession) -> dict:
    ensure_session_complete(session)
    videos = get_session_videos(db, session)
    events = get_events(db, session.id)
    signals = extract_signals(events, videos)
    features = build_features(signals)
    snapshot = get_prediction_snapshot(db, session.id)
    if snapshot is None:
        raise HTTPException(
            status_code=409,
            detail="The prediction snapshot has not been frozen yet.",
        )
    prediction_payload = snapshot.payload
    prediction_mode = "frozen"
    state = session_state(session)

    index_lookup = {video.id: index for index, video in enumerate(videos)}
    video_lookup = {video.id: video for video in videos}
    total = len(videos)
    current_index = max(0, min(session.current_index, total - 1)) if total else 0
    current_video = videos[current_index] if videos else None
    pairs = prediction_payload.get("pairs", [])
    observed = signals.session.observed_videos
    completed = sum(1 for video in features.videos if video.completed)
    likes = sum(1 for video in features.videos if video.reaction == "like")
    dislikes = sum(1 for video in features.videos if video.reaction == "dislike")
    replays = sum(video.replays for video in features.videos)
    pause_events = sum(video.pause_count for video in features.videos)
    pause_seconds = sum(video.pause_seconds for video in features.videos)
    latest_event = events[-1] if events else None
    latest_video = video_lookup.get(latest_event.video_id) if latest_event else None

    video_watch = []
    for index, video in enumerate(features.videos):
        video_watch.append(
            {
                "clip": f"{index + 1:02d}",
                "label": f"Video {index + 1}",
                "category": video.category,
                "seconds": round(video.watched_seconds, 2),
                "duration": round(video.duration, 2),
                "completion_pct": round(video.completion_ratio * 100),
                "engagement_pct": round(video.engagement_score * 100),
                "reaction": video.reaction,
                "replays": video.replays,
                "pause_count": video.pause_count,
                "pause_seconds": round(video.pause_seconds, 2),
                "observed": video.observed,
                "completed": video.completed,
                "available": video.available,
            }
        )

    category_rows = []
    for category in features.categories.values():
        category_rows.append(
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

    prediction_estimates = []
    for pair in pairs:
        prediction_estimates.append(
            {
                "pair_key": pair["pair_key"],
                "pair_label": pair["pair_label"],
                "left_category": pair["left_category"],
                "right_category": pair["right_category"],
                "outcome": pair["outcome"],
                "outcome_label": pair["outcome_label"],
                "predicted_choice": pair["predicted_choice"],
                "predicted_label": pair.get("predicted_label"),
                "headline": pair["headline"],
                "left_pct": round(pair["probabilities"]["left"] * 100),
                "right_pct": round(pair["probabilities"]["right"] * 100),
                "confidence": round(pair["confidence"] * 100),
                "confidence_label": pair["confidence_label"],
                "evidence": round(
                    pair.get("explanation", {}).get("effective_evidence", 0), 1
                ),
                "uncertainty_note": pair.get("explanation", {}).get(
                    "uncertainty_note", ""
                ),
            }
        )

    recent_events = [
        _serialize_event(event, video_lookup.get(event.video_id), index_lookup)
        for event in events[-12:][::-1]
    ]

    prediction_status = (
        "verified" if session.verification_submitted_at else "frozen"
    )

    outcome_counts = {
        "strong": 0,
        "moderate": 0,
        "both": 0,
        "inconclusive": 0,
    }
    for pair in pairs:
        outcome_counts[pair["outcome"]] = outcome_counts.get(pair["outcome"], 0) + 1
    decisive_confidences = [
        pair["confidence"] for pair in pairs if pair["outcome"] != "inconclusive"
    ]
    average_decisive_confidence = (
        sum(decisive_confidences) / len(decisive_confidences)
        if decisive_confidences
        else 0.0
    )

    return {
        "session": {
            "id": session.id,
            "short_id": _short_id(session.id),
            "created_at": iso(session.created_at),
            "completed_at": iso(session.completed_at),
            "predictions_frozen_at": iso(session.predictions_frozen_at),
            "verification_submitted_at": iso(session.verification_submitted_at),
            "state": state,
            "status": prediction_status,
            "prediction_status": prediction_status,
            "prediction_mode": prediction_mode,
            "current_index": current_index,
            "current_video_number": current_index + 1 if videos else 0,
            "total_videos": total,
            "videos_seen": observed,
            "videos_completed": completed,
            "completion_percent": round(completed / total, 4) if total else 0.0,
            "observation_percent": round(observed / total, 4) if total else 0.0,
            "events_count": len(events),
            "is_active": False,
        },
        "current_video": (
            {
                "order_index": current_index,
                "clip": f"Clip {current_index + 1:02d}",
                "category": current_video.category,
                "duration_seconds": round(current_video.duration_seconds, 2),
                "available": current_video.available,
            }
            if current_video is not None
            else None
        ),
        "signals": {
            "total_watch_seconds": signals.session.total_watch_seconds,
            "median_scroll_dwell_ms": signals.session.median_scroll_dwell_ms,
            "rapid_transitions": signals.session.rapid_transitions,
            "likes": likes,
            "dislikes": dislikes,
            "replays": replays,
            "pause_events": pause_events,
            "pause_seconds": round(pause_seconds, 2),
            "skips": sum(1 for video in features.videos if video.skip_indicator),
            "observed_videos": observed,
            "completed_videos": completed,
            "completion_rate": round(completed / total, 4) if total else 0.0,
        },
        "latest_interaction": (
            _serialize_event(
                latest_event,
                latest_video,
                index_lookup,
            )
            if latest_event is not None
            else None
        ),
        "recent_events": recent_events,
        "video_watch": video_watch,
        "category_engagement": category_rows,
        "prediction_estimates": prediction_estimates,
        "preference_timeline": build_prediction_timeline(
            events, videos, max_points=12, draws=1000
        ),
        "patterns": prediction_payload.get("profile", {}),
        "model_state": {
            "outcome_counts": outcome_counts,
            "average_decisive_confidence": round(average_decisive_confidence, 4),
            "frozen": True,
            "verified": bool(session.verification_submitted_at),
            "algorithm_version": prediction_payload.get("algorithm_version", "1.0.0"),
        },
        "notes": {
            "privacy": "No participant names or personal identifiers are stored or shown.",
            "prediction": (
                "Engagement shares are session-level signals, not real-world "
                "preference probabilities or a validated personality assessment."
            ),
        },
    }


@router.get("/api/session/{session_id}/analytics")
def session_analytics(
    session_id: str,
    participant_token: str | None = Header(
        default=None, alias="X-Participant-Token"
    ),
    db: DbSession = Depends(get_db),
):
    session = get_session_or_404(db, session_id)
    require_participant_access(session, participant_token)
    return build_analytics(db, session)


@router.get("/api/admin/sessions")
def admin_sessions(db: DbSession = Depends(get_db)):
    sessions = list(
        db.scalars(
            select(ParticipantSession)
            .where(ParticipantSession.predictions_frozen_at.is_not(None))
            .order_by(desc(ParticipantSession.created_at))
            .limit(50)
        ).all()
    )
    result = []
    for session in sessions:
        state = session_state(session)
        if state not in SessionState.TERMINAL:
            continue
        total = len(session.video_order or [])
        observed = db.scalar(
            select(func.count(distinct(Event.video_id))).where(
                Event.session_id == session.id,
                Event.video_id.is_not(None),
            )
        ) or 0
        completed = db.scalar(
            select(func.count(distinct(Event.video_id))).where(
                Event.session_id == session.id,
                Event.video_id.is_not(None),
                Event.event_type == "ended",
            )
        ) or 0
        event_count = db.scalar(
            select(func.count(Event.id)).where(Event.session_id == session.id)
        ) or 0
        last_event = db.scalar(
            select(func.max(Event.created_at)).where(Event.session_id == session.id)
        )
        result.append(
            {
                "id": session.id,
                "short_id": _short_id(session.id),
                "created_at": iso(session.created_at),
                "completed_at": iso(session.completed_at),
                "state": state,
                "status": "verified" if state == SessionState.VERIFIED else "frozen",
                "prediction_status": (
                    "verified" if state == SessionState.VERIFIED else "frozen"
                ),
                "current_video_number": min(
                    total, max(1, session.current_index + 1)
                )
                if total
                else 0,
                "total_videos": total,
                "videos_seen": int(observed),
                "videos_completed": int(completed),
                "events_count": int(event_count),
                "progress_percent": round(observed / total, 4) if total else 0.0,
                "completion_percent": round(completed / total, 4) if total else 0.0,
                "last_event_at": iso(last_event),
            }
        )
    return {
        "sessions": result,
        "count": len(result),
        "dashboard_ready": True,
        "message": (
            "Only sessions with a frozen prediction snapshot are listed. "
            "In-progress experiments stay private."
        ),
    }


@router.get("/api/admin/live/{session_id}", dependencies=[Depends(require_admin)])
def admin_live(session_id: str, db: DbSession = Depends(get_db)):
    session = get_session_or_404(db, session_id)
    return build_analytics(db, session)


@router.websocket("/ws/admin/{session_id}")
async def admin_live_socket(websocket: WebSocket, session_id: str):
    await websocket.accept()
    if socket_is_admin(websocket) is False:
        await websocket.send_json({"error": "Organizer key required."})
        await websocket.close(code=4401)
        return
    factory = websocket.app.state.session_factory
    last_payload: str | None = None
    try:
        db = factory()
        try:
            session = db.get(ParticipantSession, session_id)
            if session is None:
                await websocket.send_json({"error": "Session not found"})
                await websocket.close(code=4404)
                return
            state = session_state(session)
            if state not in SessionState.TERMINAL:
                await websocket.send_json(
                    {
                        "error": "Dashboard locked until the experiment is complete.",
                        "state": state,
                    }
                )
                await websocket.close(code=4403)
                return
        finally:
            db.close()

        while True:
            db = factory()
            try:
                session = db.get(ParticipantSession, session_id)
                if session is None:
                    await websocket.send_json({"error": "Session not found"})
                    await websocket.close(code=4404)
                    return
                payload = build_analytics(db, session)
            finally:
                db.close()
            text = json.dumps(payload, default=str)
            if text != last_payload:
                await websocket.send_text(text)
                last_payload = text
            await asyncio.sleep(1.0)
    except WebSocketDisconnect:
        return
    except Exception as exc:  # pragma: no cover - defensive socket cleanup
        try:
            await websocket.send_json({"error": f"Live stream stopped: {exc}"})
            await websocket.close(code=1011)
        except Exception:
            pass
