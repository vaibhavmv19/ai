from __future__ import annotations

from dataclasses import asdict, dataclass
from datetime import datetime
from statistics import median
from typing import Iterable

from backend.models import Event, Video


@dataclass
class VideoSignal:
    video_id: int
    filename: str
    category: str
    pair_key: str
    pair_label: str
    side: str
    order_index: int
    available: bool
    duration: float
    watched_seconds: float
    max_position: float
    completion_ratio: float
    completed: bool
    reaction: int
    reaction_label: str
    replays: int
    pause_count: int
    pause_seconds: float
    observed: bool
    skipped: bool
    view_count: int
    event_count: int
    first_event_at: datetime | None
    last_event_at: datetime | None

    @property
    def attention(self) -> float:
        if self.duration <= 0:
            return 0.0
        return round(min(1.0, self.watched_seconds / self.duration), 4)

    def to_dict(self) -> dict:
        data = asdict(self)
        data["attention"] = self.attention
        if self.first_event_at:
            data["first_event_at"] = self.first_event_at.isoformat()
        if self.last_event_at:
            data["last_event_at"] = self.last_event_at.isoformat()
        return data


@dataclass
class SessionSignals:
    total_watch_seconds: float
    median_scroll_dwell_ms: float | None
    rapid_transitions: int
    scroll_events: int
    observed_videos: int
    total_videos: int
    completion_rate: float

    def to_dict(self) -> dict:
        return asdict(self)


@dataclass
class ExtractedSignals:
    videos: list[VideoSignal]
    session: SessionSignals

    def to_dict(self) -> dict:
        return {
            "videos": [video.to_dict() for video in self.videos],
            "session": self.session.to_dict(),
        }


def _safe_float(value, default: float = 0.0) -> float:
    try:
        number = float(value)
        if number != number or number in (float("inf"), float("-inf")):
            return default
        return number
    except (TypeError, ValueError):
        return default


def extract_signals(
    events: Iterable[Event], videos: Iterable[Video]
) -> ExtractedSignals:
    ordered_videos = list(videos)
    video_lookup = {video.id: video for video in ordered_videos}
    order_lookup = {video.id: index for index, video in enumerate(ordered_videos)}

    state = {
        video.id: {
            "duration": max(0.1, float(video.duration_seconds or 8.0)),
            "watched": 0.0,
            "max_position": 0.0,
            "completed": False,
            "reaction": 0,
            "replays": 0,
            "pause_count": 0,
            "pause_seconds": 0.0,
            "views": 0,
            "events": 0,
            "first": None,
            "last": None,
        }
        for video in ordered_videos
    }
    scroll_dwells: list[float] = []

    for event in sorted(events, key=lambda item: item.id):
        if event.video_id not in state:
            if event.event_type == "scroll":
                dwell = _safe_float((event.payload or {}).get("dwell_ms"), -1)
                if dwell >= 0:
                    scroll_dwells.append(dwell)
            continue

        video = video_lookup[event.video_id]
        payload = event.payload or {}
        if not video.available:
            # A missing file cannot produce trustworthy playback evidence.
            # Scrolls still contribute to session-level navigation metrics.
            if event.event_type == "scroll":
                dwell = _safe_float(payload.get("dwell_ms"), -1)
                if dwell >= 0:
                    scroll_dwells.append(dwell)
            continue

        data = state[event.video_id]
        data["events"] += 1
        data["first"] = data["first"] or event.created_at
        data["last"] = event.created_at

        if event.event_type in {"view", "video_meta"}:
            reported = _safe_float(payload.get("duration"), 0)
            if 0.5 <= reported <= 300:
                data["duration"] = reported
            if event.event_type == "view":
                data["views"] += 1
                data["max_position"] = max(
                    data["max_position"], _safe_float(payload.get("position"), 0)
                )
        elif event.event_type == "heartbeat":
            if payload.get("playing", True) is False or payload.get("visible", True) is False:
                continue
            delta = min(15.0, max(0.0, _safe_float(payload.get("watched_delta"), 0)))
            data["watched"] += delta
            data["max_position"] = max(
                data["max_position"],
                _safe_float(payload.get("position"), 0),
                data["watched"],
            )
        elif event.event_type == "ended":
            data["completed"] = True
            # An end-of-clip event is authoritative: the clip reached its end
            # while playing. Heartbeats can under-report the final fraction of
            # a second because they are sent on an interval.
            data["watched"] = max(data["watched"], data["duration"])
            data["max_position"] = max(
                data["max_position"],
                _safe_float(payload.get("position"), data["duration"]),
                data["duration"],
            )
        elif event.event_type == "reaction":
            value = str(payload.get("value", "none")).lower()
            data["reaction"] = 1 if value == "like" else -1 if value == "dislike" else 0
        elif event.event_type == "replay":
            data["replays"] += 1
        elif event.event_type == "pause":
            data["pause_count"] += 1
        elif event.event_type == "resume":
            data["pause_seconds"] += max(
                0.0, _safe_float(payload.get("pause_seconds"), 0)
            )
        elif event.event_type == "scroll":
            dwell = _safe_float(payload.get("dwell_ms"), -1)
            if dwell >= 0:
                scroll_dwells.append(dwell)

    result: list[VideoSignal] = []
    for index, video in enumerate(ordered_videos):
        data = state[video.id]
        duration = data["duration"]
        attention = min(1.0, data["watched"] / duration) if duration else 0.0
        completion_ratio = min(
            1.0,
            max(
                1.0 if data["completed"] else 0.0,
                data["max_position"] / duration if duration else 0.0,
                attention,
            ),
        )
        observed = bool(
            data["views"] > 0
            or data["watched"] > 0.05
            or data["reaction"] != 0
            or data["completed"]
        )
        reaction = data["reaction"]
        skipped = bool(
            observed
            and not data["completed"]
            and attention < 0.2
            and data["replays"] == 0
        )
        reaction_label = "like" if reaction > 0 else "dislike" if reaction < 0 else "none"
        result.append(
            VideoSignal(
                video_id=video.id,
                filename=video.filename,
                category=video.category,
                pair_key=video.pair_key,
                pair_label=video.pair_label,
                side=video.side,
                order_index=index,
                available=bool(video.available),
                duration=round(duration, 3),
                watched_seconds=round(data["watched"], 3),
                max_position=round(data["max_position"], 3),
                completion_ratio=round(completion_ratio, 4),
                completed=bool(data["completed"]),
                reaction=reaction,
                reaction_label=reaction_label,
                replays=int(data["replays"]),
                pause_count=int(data["pause_count"]),
                pause_seconds=round(data["pause_seconds"], 3),
                observed=observed,
                skipped=skipped,
                view_count=int(data["views"]),
                event_count=int(data["events"]),
                first_event_at=data["first"],
                last_event_at=data["last"],
            )
        )

    total_watch = sum(item.watched_seconds for item in result)
    observed_videos = sum(1 for item in result if item.observed)
    rapid = sum(1 for dwell in scroll_dwells if dwell < 800)
    session_signals = SessionSignals(
        total_watch_seconds=round(total_watch, 3),
        median_scroll_dwell_ms=round(median(scroll_dwells), 1) if scroll_dwells else None,
        rapid_transitions=rapid,
        scroll_events=len(scroll_dwells),
        observed_videos=observed_videos,
        total_videos=len(result),
        completion_rate=round(observed_videos / len(result), 4) if result else 0.0,
    )
    return ExtractedSignals(videos=result, session=session_signals)
