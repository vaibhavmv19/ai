from __future__ import annotations

import secrets
import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, Header, HTTPException, Response
from sqlalchemy import select
from sqlalchemy.orm import Session as DbSession

from backend.database import get_db
from backend.models import ExperimentState, ParticipantSession, SessionState, Video
from backend.schemas import FinalizeRequest, SessionStartRequest
from backend.session_service import (
    finalize_session,
    get_session_or_404,
    require_participant_access,
    serialize_public_session,
    session_state,
)


router = APIRouter(prefix="/api/session", tags=["sessions"])


@router.post("/start", status_code=201)
def start_session(
    body: SessionStartRequest,
    db: DbSession = Depends(get_db),
):
    if not body.consent:
        raise HTTPException(
            status_code=400,
            detail="Consent is required before the experiment can begin.",
        )
    videos = list(db.scalars(select(Video).order_by(Video.id)).all())
    if not videos:
        raise HTTPException(status_code=503, detail="No video catalogue is available.")
    order = [video.id for video in videos]
    secrets.SystemRandom().shuffle(order)
    now = datetime.now(timezone.utc)
    session = ParticipantSession(
        id=str(uuid.uuid4()),
        created_at=now,
        consent_at=now,
        status=SessionState.IN_PROGRESS,
        video_order=order,
        current_index=0,
    )
    db.add(session)
    db.commit()
    db.refresh(session)
    return serialize_public_session(db, session)


@router.post("/{session_id}/start")
def start_participant_session(
    session_id: str,
    body: SessionStartRequest,
    participant_token: str | None = Header(
        default=None, alias="X-Participant-Token"
    ),
    db: DbSession = Depends(get_db),
):
    session = get_session_or_404(db, session_id)
    require_participant_access(session, participant_token)
    if not body.consent:
        raise HTTPException(
            status_code=400,
            detail="Consent is required before the experiment can begin.",
        )

    state = session_state(session)
    if state in SessionState.TERMINAL:
        return serialize_public_session(db, session)
    if state == SessionState.IN_PROGRESS:
        return serialize_public_session(db, session)

    experiment = session.experiment
    if experiment is not None and experiment.status != ExperimentState.ACTIVE:
        raise HTTPException(
            status_code=409,
            detail={
                "message": (
                    "This experiment is not accepting starts right now. "
                    "Ask the organizer to resume it."
                ),
                "experiment_state": experiment.status,
            },
        )

    videos = list(db.scalars(select(Video).order_by(Video.id)).all())
    if not videos:
        raise HTTPException(status_code=503, detail="No video catalogue is available.")
    order = [video.id for video in videos]
    secrets.SystemRandom().shuffle(order)
    now = datetime.now(timezone.utc)
    session.status = SessionState.IN_PROGRESS
    session.consent_at = session.consent_at or now
    session.video_order = order
    session.current_index = 0
    db.commit()
    db.refresh(session)
    return serialize_public_session(db, session)


@router.get("/{session_id}")
def get_session(
    session_id: str,
    participant_token: str | None = Header(
        default=None, alias="X-Participant-Token"
    ),
    db: DbSession = Depends(get_db),
):
    session = get_session_or_404(db, session_id)
    require_participant_access(session, participant_token)
    return serialize_public_session(db, session)


@router.post("/{session_id}/finalize")
@router.post("/{session_id}/complete")
def complete_session(
    session_id: str,
    body: FinalizeRequest | None = None,
    participant_token: str | None = Header(
        default=None, alias="X-Participant-Token"
    ),
    db: DbSession = Depends(get_db),
):
    session = get_session_or_404(db, session_id)
    require_participant_access(session, participant_token)
    reason = body.reason if body is not None else None
    snapshot, payload, already_frozen = finalize_session(db, session, reason)
    public_session = serialize_public_session(db, session)
    return {
        "session": public_session,
        "predictions": payload,
        "frozen_at": payload.get("frozen_at") or snapshot.created_at.isoformat(),
        "already_frozen": already_frozen,
        "state": public_session["state"],
    }


@router.delete("/{session_id}", status_code=204)
def delete_session(
    session_id: str,
    participant_token: str | None = Header(
        default=None, alias="X-Participant-Token"
    ),
    db: DbSession = Depends(get_db),
):
    session = get_session_or_404(db, session_id)
    require_participant_access(session, participant_token)
    db.delete(session)
    db.commit()
    return Response(status_code=204)
