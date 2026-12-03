"""Vercel Python entrypoint.

Vercel loads the ``app`` defined in this file as the deployment's FastAPI
application. The application is assembled by ``backend.main.create_app`` so that
local scripts, tests and ``uvicorn backend.main:app`` keep working unchanged.
"""

from backend.main import create_app

app = create_app()

__all__ = ["app"]
