from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field


class SessionStartRequest(BaseModel):
    consent: bool


class JoinRequest(BaseModel):
    client_token: str | None = Field(default=None, min_length=8, max_length=80)


class ExperimentCreateRequest(BaseModel):
    title: str | None = Field(default=None, max_length=120)


class ResetExperimentRequest(BaseModel):
    confirm: bool = False


class EventCreateRequest(BaseModel):
    session_id: str = Field(min_length=8, max_length=80)
    video_id: int | None = None
    event_type: str = Field(min_length=2, max_length=40)
    client_event_id: str | None = Field(default=None, max_length=80)
    payload: dict = Field(default_factory=dict)


class VerificationRequest(BaseModel):
    choices: dict[str, Literal["left", "right", "both", "neither"]]


class FinalizeRequest(BaseModel):
    reason: Literal["final_video_ended", "user_finished"] = "user_finished"
