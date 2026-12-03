from __future__ import annotations

import os
import tempfile
from dataclasses import dataclass
from pathlib import Path


PROJECT_ROOT = Path(__file__).resolve().parent.parent


def is_serverless() -> bool:
    """True on Vercel, where only /tmp is writable."""

    return bool(os.getenv("VERCEL"))


def default_db_path() -> Path:
    """Where the SQLite file lives when no DATABASE_URL is configured.

    A Vercel deployment is read-only outside /tmp, so the project data
    directory cannot be created there. /tmp keeps the app booting (data does
    not survive between instances), which is why DATABASE_URL is required for
    a real study.
    """

    override = os.getenv("BEHAVIORAL_DB_PATH", "").strip()
    if override:
        return Path(override).resolve()
    if is_serverless():
        return Path(tempfile.gettempdir()) / "behavioral.db"
    return PROJECT_ROOT / "data" / "behavioral.db"


def _normalise_database_url(value: str) -> str | None:
    url = (value or "").strip()
    if not url:
        return None
    if url.startswith("postgres://"):
        url = "postgresql+psycopg://" + url[len("postgres://") :]
    elif url.startswith("postgresql://"):
        url = "postgresql+psycopg://" + url[len("postgresql://") :]
    return url


@dataclass(frozen=True)
class Settings:
    db_path: Path
    videos_dir: Path
    frontend_dist: Path
    public_url: str | None = None
    database_url: str | None = None
    admin_token: str | None = None

    @property
    def resolved_database_url(self) -> str:
        return self.database_url or f"sqlite:///{self.db_path.as_posix()}"

    @classmethod
    def from_env(cls) -> "Settings":
        db_path = default_db_path()
        videos_dir = Path(
            os.getenv("BEHAVIORAL_VIDEOS_DIR", str(PROJECT_ROOT / "videos"))
        ).resolve()
        frontend_dist = Path(
            os.getenv("BEHAVIORAL_FRONTEND_DIST", str(PROJECT_ROOT / "frontend" / "dist"))
        ).resolve()
        public_url = os.getenv("BEHAVIORAL_PUBLIC_URL", "").strip() or None
        admin_token = os.getenv("ADMIN_TOKEN", "").strip() or None
        return cls(
            db_path=db_path,
            videos_dir=videos_dir,
            frontend_dist=frontend_dist,
            public_url=public_url,
            database_url=_normalise_database_url(os.getenv("DATABASE_URL", "")),
            admin_token=admin_token,
        )
