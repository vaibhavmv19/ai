from __future__ import annotations

from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from backend.config import Settings
from backend.database import create_engine_for, create_session_factory, init_db
from backend.experiment_service import ensure_default_experiment
from backend.routes import admin, analytics, events, join, predictions, sessions
from backend.video_discovery import seed_videos


def frontend_dist_index(settings: Settings) -> Path:
    return settings.frontend_dist / "index.html"


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or Settings.from_env()
    try:
        settings.videos_dir.mkdir(parents=True, exist_ok=True)
    except OSError:  # read-only filesystem on a serverless host
        pass

    engine = create_engine_for(settings.resolved_database_url)
    if not settings.database_url:
        try:
            settings.db_path.parent.mkdir(parents=True, exist_ok=True)
        except OSError:  # read-only filesystem on a serverless host
            pass
    session_factory = create_session_factory(engine)

    @asynccontextmanager
    async def lifespan(_app: FastAPI):
        init_db(engine)
        db = session_factory()
        try:
            seed_videos(db, settings.videos_dir)
            ensure_default_experiment(db)
        finally:
            db.close()
        yield
        engine.dispose()

    app = FastAPI(
        title="Behavioral AI",
        description=(
            "A local behavioral preference inference prototype. "
            "Engagement estimates are not real-world personality probabilities."
        ),
        version="1.0.0",
        lifespan=lifespan,
    )
    app.state.settings = settings
    app.state.engine = engine
    app.state.session_factory = session_factory

    app.add_middleware(
        CORSMiddleware,
        allow_origins=[
            "http://localhost:5173",
            "http://127.0.0.1:5173",
            "http://localhost:8000",
            "http://127.0.0.1:8000",
        ],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    app.include_router(sessions.router)
    app.include_router(events.router)
    app.include_router(predictions.router)
    app.include_router(analytics.router)
    app.include_router(join.router)
    app.include_router(admin.router)
    app.include_router(admin.ws_router)

    if settings.videos_dir.exists():
        app.mount(
            "/videos",
            StaticFiles(directory=str(settings.videos_dir)),
            name="videos",
        )

    @app.get("/api/health")
    def health():
        return {
            "status": "ok",
            "service": "behavioral-ai",
            "version": "1.0.0",
            "database": "postgres" if settings.database_url else "sqlite",
            "frontend_built": frontend_dist_index(settings).exists(),
        }

    frontend_dist: Path = settings.frontend_dist
    if frontend_dist.exists() and (frontend_dist / "index.html").exists():
        assets = frontend_dist / "assets"
        if assets.exists():
            app.mount("/assets", StaticFiles(directory=str(assets)), name="assets")

        @app.get("/{full_path:path}", include_in_schema=False)
        def serve_frontend(full_path: str):
            if full_path.startswith(("api/", "videos/", "ws/")):
                raise HTTPException(status_code=404, detail="Not found")
            candidate = frontend_dist / full_path
            if full_path and candidate.is_file():
                return FileResponse(candidate)
            return FileResponse(frontend_dist / "index.html")
    else:
        @app.get("/", include_in_schema=False)
        def root():
            return {
                "service": "Behavioral AI API",
                "status": "ok",
                "docs": "/docs",
                "frontend": "Run the Vite dev server at http://127.0.0.1:5173",
            }

    return app


app = create_app()
