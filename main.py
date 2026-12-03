"""Vercel Python entrypoint.

Vercel looks for a ``FastAPI`` instance named ``app`` in supported entrypoints.
The application itself lives in ``backend.main`` so local scripts, tests and
``uvicorn backend.main:app`` keep working unchanged.

If importing the application fails (a broken deployment, a missing dependency),
the entrypoint still exposes an app that reports the reason instead of letting
the platform return an opaque invocation error.
"""

from __future__ import annotations

import traceback

try:
    from backend.main import app
except Exception as exc:  # pragma: no cover - broken deployment
    traceback.print_exc()
    from backend.startup_report import degraded_app

    app = degraded_app(exc)

__all__ = ["app"]
