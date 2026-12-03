from __future__ import annotations

from fastapi import APIRouter, Depends, Request
from sqlalchemy.orm import Session as DbSession

from backend.database import get_db
from backend.experiment_service import (
    get_experiment_by_code_or_404,
    participant_join_payload,
    public_experiment_info,
    register_participant,
)
from backend.schemas import JoinRequest


router = APIRouter(prefix="/api/join", tags=["join"])


@router.get("/{code}")
def join_info(code: str, request: Request, db: DbSession = Depends(get_db)):
    experiment = get_experiment_by_code_or_404(db, code)
    return public_experiment_info(db, experiment)


@router.post("/{code}")
def join_experiment(
    code: str,
    request: Request,
    body: JoinRequest | None = None,
    db: DbSession = Depends(get_db),
):
    experiment = get_experiment_by_code_or_404(db, code)
    token = body.client_token if body is not None else None
    participant, resolved_token, created = register_participant(
        db, experiment, client_token=token
    )
    payload = participant_join_payload(db, experiment, participant, resolved_token)
    payload["newly_registered"] = created
    return payload
