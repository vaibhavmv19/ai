from __future__ import annotations

from fastapi import APIRouter, Depends, Header, HTTPException
from sqlalchemy.orm import Session as DbSession

from backend.database import get_db
from backend.models import ActualPreference, SessionState
from backend.schemas import VerificationRequest
from backend.session_service import (
    build_dashboard_summary,
    build_verification_summary,
    ensure_session_complete,
    freeze_predictions,
    get_prediction_snapshot,
    get_session_or_404,
    iso,
    require_participant_access,
    session_state,
    verify_session,
)


router = APIRouter(prefix="/api/session", tags=["predictions"])


@router.get("/{session_id}/predictions")
def get_predictions(
    session_id: str,
    participant_token: str | None = Header(
        default=None, alias="X-Participant-Token"
    ),
    db: DbSession = Depends(get_db),
):
    session = get_session_or_404(db, session_id)
    require_participant_access(session, participant_token)
    state = session_state(session)
    if state not in SessionState.TERMINAL:
        raise HTTPException(
            status_code=409,
            detail={
                "message": (
                    "Predictions unlock only after the final clip ends or the "
                    "participant explicitly finishes the experiment."
                ),
                "state": state,
            },
        )

    snapshot = get_prediction_snapshot(db, session.id)
    if snapshot is None:
        snapshot, payload = freeze_predictions(db, session)
    else:
        payload = snapshot.payload

    dashboard = build_dashboard_summary(db, session)
    response = dict(payload)
    response["frozen"] = True
    response["frozen_at"] = payload.get("frozen_at") or iso(snapshot.created_at)
    response["state"] = session_state(session)
    response["dashboard_unlocked"] = True
    response["completed_at"] = iso(session.completed_at)
    response["dashboard"] = dashboard

    summary = dict(payload.get("session_summary", {}))
    for key in (
        "videos_watched",
        "total_videos",
        "completed_videos",
        "completion_rate",
        "observation_rate",
        "total_watch_seconds",
        "likes",
        "dislikes",
        "replays",
        "pause_events",
        "pause_seconds",
        "skips",
        "rapid_transitions",
        "median_scroll_dwell_ms",
    ):
        summary.setdefault(key, dashboard.get(key))
    response["session_summary"] = summary

    if session.verification_submitted_at:
        rows = list(
            db.query(ActualPreference)
            .filter(ActualPreference.session_id == session.id)
            .all()
        )
        response["verification"] = build_verification_summary(rows, payload)
    return response


@router.post("/{session_id}/verify")
def submit_verification(
    session_id: str,
    body: VerificationRequest,
    participant_token: str | None = Header(
        default=None, alias="X-Participant-Token"
    ),
    db: DbSession = Depends(get_db),
):
    session = get_session_or_404(db, session_id)
    require_participant_access(session, participant_token)
    summary = verify_session(db, session, body.choices)
    return {
        "verification": summary,
        "state": session_state(session),
        "predictions_frozen_at": iso(session.predictions_frozen_at),
        "verification_submitted_at": iso(session.verification_submitted_at),
        "message": (
            "Answers stored. The frozen predictions were compared without being "
            "updated."
        ),
    }
