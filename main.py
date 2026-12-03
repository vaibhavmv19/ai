"""Vercel Python entrypoint.

Vercel looks for a ``FastAPI`` instance named ``app`` in supported entrypoints.
The application itself lives in ``backend.main`` so local scripts, tests and
``uvicorn backend.main:app`` keep working unchanged.
"""

from backend.main import app

__all__ = ["app"]
