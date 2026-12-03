from __future__ import annotations

import shutil
import subprocess
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.orm import Session as DbSession

from backend.models import Video


VIDEO_CATALOG: list[dict[str, str | float]] = [
    {
        "filename": "cat.mp4",
        "category": "Cats",
        "pair_key": "cats_dogs",
        "pair_label": "Cats vs Dogs",
        "side": "left",
    },
    {
        "filename": "dog.mp4",
        "category": "Dogs",
        "pair_key": "cats_dogs",
        "pair_label": "Cats vs Dogs",
        "side": "right",
    },
    {
        "filename": "mountain.mp4",
        "category": "Mountains",
        "pair_key": "mountains_beaches",
        "pair_label": "Mountains vs Beaches",
        "side": "left",
    },
    {
        "filename": "beach.mp4",
        "category": "Beaches",
        "pair_key": "mountains_beaches",
        "pair_label": "Mountains vs Beaches",
        "side": "right",
    },
    {
        "filename": "gaming.mp4",
        "category": "Gaming",
        "pair_key": "gaming_reading",
        "pair_label": "Gaming vs Reading",
        "side": "left",
    },
    {
        "filename": "reading.mp4",
        "category": "Reading",
        "pair_key": "gaming_reading",
        "pair_label": "Gaming vs Reading",
        "side": "right",
    },
    {
        "filename": "city.mp4",
        "category": "City",
        "pair_key": "city_nature",
        "pair_label": "City vs Nature",
        "side": "left",
    },
    {
        "filename": "nature.mp4",
        "category": "Nature",
        "pair_key": "city_nature",
        "pair_label": "City vs Nature",
        "side": "right",
    },
    {
        "filename": "adventure.mp4",
        "category": "Adventure",
        "pair_key": "adventure_relaxation",
        "pair_label": "Adventure vs Relaxation",
        "side": "left",
    },
    {
        "filename": "relaxation.mp4",
        "category": "Relaxation",
        "pair_key": "adventure_relaxation",
        "pair_label": "Adventure vs Relaxation",
        "side": "right",
    },
    {
        "filename": "technology.mp4",
        "category": "Technology",
        "pair_key": "technology_art",
        "pair_label": "Technology vs Art",
        "side": "left",
    },
    {
        "filename": "art.mp4",
        "category": "Art",
        "pair_key": "technology_art",
        "pair_label": "Technology vs Art",
        "side": "right",
    },
    {
        "filename": "food.mp4",
        "category": "Food",
        "pair_key": "neutral",
        "pair_label": "Neutral / mixed",
        "side": "neutral",
    },
    {
        "filename": "driving.mp4",
        "category": "Driving",
        "pair_key": "neutral",
        "pair_label": "Neutral / mixed",
        "side": "neutral",
    },
    {
        "filename": "satisfying.mp4",
        "category": "Satisfying",
        "pair_key": "neutral",
        "pair_label": "Neutral / mixed",
        "side": "neutral",
    },
]


def probe_duration(path: Path) -> float:
    """Return duration via ffprobe when available; fall back to a safe default."""
    ffprobe = shutil.which("ffprobe")
    if not ffprobe:
        return 8.0
    try:
        result = subprocess.run(
            [
                ffprobe,
                "-v",
                "error",
                "-show_entries",
                "format=duration",
                "-of",
                "default=noprint_wrappers=1:nokey=1",
                str(path),
            ],
            capture_output=True,
            text=True,
            timeout=5,
            check=False,
        )
        duration = float(result.stdout.strip())
        if 0.5 <= duration <= 300:
            return round(duration, 3)
    except (ValueError, OSError, subprocess.TimeoutExpired):
        pass
    return 8.0


def seed_videos(db: DbSession, videos_dir: Path) -> list[Video]:
    videos_dir.mkdir(parents=True, exist_ok=True)
    existing = {video.filename: video for video in db.scalars(select(Video)).all()}

    for meta in VIDEO_CATALOG:
        filename = str(meta["filename"])
        path = videos_dir / filename
        available = path.exists() and path.is_file() and path.stat().st_size > 0
        duration = probe_duration(path) if available else 8.0
        video = existing.get(filename)
        if video is None:
            video = Video(
                filename=filename,
                category=str(meta["category"]),
                pair_key=str(meta["pair_key"]),
                pair_label=str(meta["pair_label"]),
                side=str(meta["side"]),
                available=available,
                duration_seconds=duration,
            )
            db.add(video)
        else:
            video.category = str(meta["category"])
            video.pair_key = str(meta["pair_key"])
            video.pair_label = str(meta["pair_label"])
            video.side = str(meta["side"])
            video.available = available
            video.duration_seconds = duration
    db.commit()
    return list(db.scalars(select(Video).order_by(Video.id)).all())
