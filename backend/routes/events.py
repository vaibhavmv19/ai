from __future__ import annotations

import json

from fastapi import APIRouter, Depends, Header, HTTPException
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session as DbSession

from backend.database import get_db
from backend.models import Event, Video
from backend.schemas import EventCreateRequest
from backend.session_service import (
    get_session_or_404,
    iso,
    require_participant_access,
)


router = APIRouter(prefix="/api/events", tags=["events"])

ALLOWED_EVENTS = {
    "view",
    "video_meta",
    "heartbeat",
    "play",
    "pause",
    "resume",
    "ended",
    "reaction",
    "replay",
    "scroll",
}


@router.post("", status_code=201)
def record_event(
    body: EventCreateRequest,
    participant_token: str | None = Header(
        default=None, alias="X-Participant-Token"
    ),
    db: DbSession = Depends(get_db),
):
    session = get_session_or_404(db, body.session_id)
    require_participant_access(session, participant_token)

    if session.verification_submitted_at:
        raise HTTPException(
            status_code=409,
            detail="This session is verified. Predictions and evidence are frozen.",
        )
    if session.predictions_frozen_at:
        raise HTTPException(
            status_code=409,
            detail="This session's predictions are frozen. No more events are accepted.",
        )
    if body.event_type not in ALLOWED_EVENTS:
        raise HTTPException(
            status_code=422,
            detail=f"Unsupported event type: {body.event_type}",
        )
    if len(json.dumps(body.payload, default=str)) > 12000:
        raise HTTPException(status_code=413, detail="Event payload is too large.")

    if body.client_event_id:
        existing = db.scalars(
            select(Event).where(
                Event.session_id == body.session_id,
                Event.client_event_id == body.client_event_id,
            )
        ).first()
        if existing is not None:
            return {
                "id": existing.id,
                "duplicate": True,
                "event_type": existing.event_type,
                "created_at": iso(existing.created_at),
            }

    video = None
    if body.video_id is not None:
        if body.video_id not in (session.video_order or []):
            raise HTTPException(
                status_code=400,
                detail="This video is not part of the participant's session.",
            )
        video = db.get(Video, body.video_id)
        if video is None:
            raise HTTPException(status_code=404, detail="Video not found.")

    payload = body.payload or {}
    if body.event_type in {"view", "scroll"}:
        index = payload.get("order_index") if body.event_type == "view" else payload.get("to_index")
        if isinstance(index, int) and 0 <= index < len(session.video_order or []):
            session.current_index = index

    event = Event(
        session_id=body.session_id,
        experiment_id=session.experiment_id,
        video_id=body.video_id,
        event_type=body.event_type,
        client_event_id=body.client_event_id,
        payload=payload,
    )
    db.add(event)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        if body.client_event_id:
            existing = db.scalars(
                select(Event).where(
                    Event.session_id == body.session_id,
                    Event.client_event_id == body.client_event_id,
                )
            ).first()
            if existing is not None:
                return {
                    "id": existing.id,
                    "duplicate": True,
                    "event_type": existing.event_type,
                    "created_at": iso(existing.created_at),
                }
        raise
    db.refresh(event)
    return {
        "id": event.id,
        "duplicate": False,
        "event_type": event.event_type,
        "created_at": iso(event.created_at),
    }
