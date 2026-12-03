from __future__ import annotations

import asyncio
import json

from fastapi import (
    APIRouter,
    Depends,
    HTTPException,
    Request,
    Response,
    WebSocket,
    WebSocketDisconnect,
)
from sqlalchemy import select
from sqlalchemy.orm import Session as DbSession

from backend.auth import require_admin, socket_is_admin
from backend.database import get_db
from backend.experiment_service import (
    build_experiment_csv,
    build_experiment_results,
    build_experiment_snapshot,
    build_participant_result,
    create_participant_slot,
    ensure_default_experiment,
    experiment_list_item,
    generate_code,
    get_experiment_or_404,
    participant_invite,
    resolve_public_base,
)
from backend.models import Experiment, ExperimentState, ParticipantSession
from backend.schemas import ExperimentCreateRequest, ResetExperimentRequest
from backend.session_service import iso, utcnow


router = APIRouter(
    prefix="/api/admin", tags=["admin"], dependencies=[Depends(require_admin)]
)
ws_router = APIRouter()


def _settings(request: Request):
    return request.app.state.settings


def _public_base(request: Request) -> str:
    return resolve_public_base(
        request.headers,
        str(request.base_url),
        getattr(_settings(request), "public_url", None),
    )


def _join_url(base: str, code: str) -> str:
    return f"{base}/join/{code}" if base else f"/join/{code}"


def _with_join_url(item: dict, base: str) -> dict:
    code = item.get("code")
    if code:
        item["join_path"] = f"/join/{code}"
        item["join_url"] = _join_url(base, code)
    return item


def _experiment_or_404(db: DbSession, experiment_id: int) -> Experiment:
    experiment = db.get(Experiment, experiment_id)
    if experiment is None:
        raise HTTPException(status_code=404, detail="Experiment not found.")
    return experiment


@router.get("/experiments")
def list_experiments(request: Request, db: DbSession = Depends(get_db)):
    ensure_default_experiment(db)
    base = _public_base(request)
    experiments = list(
        db.scalars(select(Experiment).order_by(Experiment.id.desc())).all()
    )
    rows = [_with_join_url(experiment_list_item(db, exp), base) for exp in experiments]

    def preferred():
        for status in (ExperimentState.ACTIVE, ExperimentState.PAUSED):
            for row in rows:
                if row["status"] == status:
                    return row
        return rows[0] if rows else None

    active = preferred()
    return {
        "experiments": rows,
        "active_experiment": active,
        "server_time": iso(utcnow()),
    }


@router.post("/experiments", status_code=201)
def create_experiment(
    request: Request,
    body: ExperimentCreateRequest | None = None,
    db: DbSession = Depends(get_db),
):
    base = _public_base(request)
    title = (body.title if body is not None and body.title else "").strip()
    now = utcnow()
    experiment = Experiment(
        code=generate_code(db),
        title=title or "Live Behavioural Preference Study",
        status=ExperimentState.DRAFT,
        created_at=now,
    )
    db.add(experiment)
    db.commit()
    db.refresh(experiment)
    return _with_join_url(experiment_list_item(db, experiment), base)


@router.post("/experiments/{experiment_id}/invite", status_code=201)
def create_participant_invite(
    experiment_id: int, request: Request, db: DbSession = Depends(get_db)
):
    """Pre-create the next participant slot and return its own join URL/QR."""
    experiment = _experiment_or_404(db, experiment_id)
    participant = create_participant_slot(db, experiment)
    invite = participant_invite(experiment, participant, _public_base(request))
    invite["experiment_id"] = experiment.id
    invite["experiment_code"] = experiment.code
    return invite


@router.get("/experiments/{experiment_id}")
def experiment_snapshot(
    experiment_id: int, request: Request, db: DbSession = Depends(get_db)
):
    experiment = _experiment_or_404(db, experiment_id)
    return build_experiment_snapshot(
        db, experiment, join_base=_public_base(request)
    )


@router.post("/experiments/{experiment_id}/start")
def start_experiment(
    experiment_id: int, request: Request, db: DbSession = Depends(get_db)
):
    experiment = _experiment_or_404(db, experiment_id)
    if experiment.status == ExperimentState.CLOSED:
        raise HTTPException(
            status_code=409,
            detail="This experiment is closed. Generate a new round to continue.",
        )
    now = utcnow()
    others = db.scalars(
        select(Experiment).where(
            Experiment.id != experiment.id,
            Experiment.status == ExperimentState.ACTIVE,
        )
    ).all()
    for other in others:
        other.status = ExperimentState.CLOSED
        other.closed_at = now
    experiment.status = ExperimentState.ACTIVE
    experiment.started_at = experiment.started_at or now
    experiment.closed_at = None
    db.commit()
    db.refresh(experiment)
    return build_experiment_snapshot(
        db, experiment, join_base=_public_base(request)
    )


@router.post("/experiments/{experiment_id}/pause")
def pause_experiment(
    experiment_id: int, request: Request, db: DbSession = Depends(get_db)
):
    experiment = _experiment_or_404(db, experiment_id)
    if experiment.status != ExperimentState.ACTIVE:
        raise HTTPException(status_code=409, detail="Only an active experiment can be paused.")
    experiment.status = ExperimentState.PAUSED
    db.commit()
    db.refresh(experiment)
    return build_experiment_snapshot(
        db, experiment, join_base=_public_base(request)
    )


@router.post("/experiments/{experiment_id}/close")
def close_experiment(
    experiment_id: int, request: Request, db: DbSession = Depends(get_db)
):
    experiment = _experiment_or_404(db, experiment_id)
    if experiment.status == ExperimentState.CLOSED:
        return build_experiment_snapshot(
            db, experiment, join_base=_public_base(request)
        )
    experiment.status = ExperimentState.CLOSED
    experiment.closed_at = utcnow()
    db.commit()
    db.refresh(experiment)
    return build_experiment_snapshot(
        db, experiment, join_base=_public_base(request)
    )


@router.post("/experiments/{experiment_id}/reset")
def reset_experiment(
    experiment_id: int,
    request: Request,
    body: ResetExperimentRequest,
    db: DbSession = Depends(get_db),
):
    if not body.confirm:
        raise HTTPException(
            status_code=400,
            detail="Explicit confirmation is required to reset an experiment.",
        )
    experiment = _experiment_or_404(db, experiment_id)
    participants = list(
        db.scalars(
            select(ParticipantSession).where(
                ParticipantSession.experiment_id == experiment.id
            )
        ).all()
    )
    for participant in participants:
        db.delete(participant)
    db.flush()
    experiment.participant_counter = 0
    experiment.status = ExperimentState.ACTIVE
    experiment.started_at = utcnow()
    experiment.closed_at = None
    db.commit()
    db.refresh(experiment)
    return build_experiment_snapshot(
        db, experiment, join_base=_public_base(request)
    )


@router.get("/experiments/{experiment_id}/results")
def experiment_results(
    experiment_id: int, request: Request, db: DbSession = Depends(get_db)
):
    experiment = _experiment_or_404(db, experiment_id)
    payload = build_experiment_results(db, experiment)
    base = _public_base(request)
    payload["experiment"] = _with_join_url(
        dict(payload.get("experiment") or {}), base
    )
    return payload


@router.get("/experiments/{experiment_id}/export.csv")
def experiment_export(
    experiment_id: int, db: DbSession = Depends(get_db)
):
    experiment = _experiment_or_404(db, experiment_id)
    content = build_experiment_csv(db, experiment)
    filename = f"behavioral-ai-{experiment.code.lower()}.csv"
    return Response(
        content=content,
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get("/participants/{participant_id}/result")
def participant_result(
    participant_id: str,
    request: Request,
    db: DbSession = Depends(get_db),
):
    participant = db.get(ParticipantSession, participant_id)
    if participant is None:
        raise HTTPException(status_code=404, detail="Participant not found.")
    payload = build_participant_result(db, participant)
    if participant.experiment is not None:
        payload["experiment"] = _with_join_url(
            {
                "id": participant.experiment.id,
                "code": participant.experiment.code,
                "title": participant.experiment.title,
                "status": participant.experiment.status,
            },
            _public_base(request),
        )
    return payload


@router.get("/experiments/{experiment_id}/live")
def experiment_live(
    experiment_id: int, request: Request, db: DbSession = Depends(get_db)
):
    experiment = _experiment_or_404(db, experiment_id)
    return build_experiment_snapshot(
        db, experiment, join_base=_public_base(request)
    )


@ws_router.websocket("/ws/admin/experiments/{experiment_id}")
async def experiment_socket(websocket: WebSocket, experiment_id: int):
    await websocket.accept()
    if socket_is_admin(websocket) is False:
        await websocket.send_json({"error": "Organizer key required."})
        await websocket.close(code=4401)
        return
    factory = websocket.app.state.session_factory
    settings = websocket.app.state.settings
    origin = websocket.headers.get("origin")
    base = resolve_public_base(
        websocket.headers,
        origin or "",
        getattr(settings, "public_url", None),
    )
    last_payload: str | None = None
    try:
        while True:
            db = factory()
            try:
                experiment = db.get(Experiment, experiment_id)
                if experiment is None:
                    await websocket.send_json({"error": "Experiment not found."})
                    await websocket.close(code=4404)
                    return
                payload = build_experiment_snapshot(
                    db, experiment, join_base=base
                )
            finally:
                db.close()
            text = json.dumps(payload, default=str)
            if text != last_payload:
                await websocket.send_text(text)
                last_payload = text
            await asyncio.sleep(1.0)
    except WebSocketDisconnect:
        return
    except Exception as exc:  # pragma: no cover - defensive cleanup
        try:
            await websocket.send_json({"error": f"Live stream stopped: {exc}"})
            await websocket.close(code=1011)
        except Exception:
            pass
