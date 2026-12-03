from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path


PROJECT_ROOT = Path(__file__).resolve().parent.parent


@dataclass(frozen=True)
class Settings:
    db_path: Path
    videos_dir: Path
    frontend_dist: Path
    public_url: str | None = None

    @property
    def database_url(self) -> str:
        return f"sqlite:///{self.db_path.as_posix()}"

    @classmethod
    def from_env(cls) -> "Settings":
        db_path = Path(
            os.getenv("BEHAVIORAL_DB_PATH", str(PROJECT_ROOT / "data" / "behavioral.db"))
        ).resolve()
        videos_dir = Path(
            os.getenv("BEHAVIORAL_VIDEOS_DIR", str(PROJECT_ROOT / "videos"))
        ).resolve()
        frontend_dist = Path(
            os.getenv("BEHAVIORAL_FRONTEND_DIST", str(PROJECT_ROOT / "frontend" / "dist"))
        ).resolve()
        public_url = os.getenv("BEHAVIORAL_PUBLIC_URL", "").strip() or None
        return cls(
            db_path=db_path,
            videos_dir=videos_dir,
            frontend_dist=frontend_dist,
            public_url=public_url,
        )
