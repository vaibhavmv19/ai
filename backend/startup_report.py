"""A stand-in app that explains a failed startup.

Serverless hosts turn any import-time exception into an opaque 500, which
leaves no way to see the cause without platform log access. This module only
depends on FastAPI so the entrypoint can still import it when the real
application fails to import, and it answers with a redacted reason.
"""

from __future__ import annotations

import re

from fastapi import FastAPI
from fastapi.responses import JSONResponse

_CREDENTIALS = re.compile(r"(?i)([a-z][a-z0-9+.\-]*://)[^/\s@]+@")


def redact(text: str) -> str:
    """Strip database credentials from an error message shown over HTTP."""

    return _CREDENTIALS.sub(r"\1***@", text)[:600]


def degraded_app(exc: BaseException) -> FastAPI:
    detail = redact(f"{type(exc).__name__}: {exc}")
    fallback = FastAPI(title="Behavioral AI (startup failed)")

    @fallback.get("/api/health", include_in_schema=False)
    def health_error():
        return {"status": "error", "stage": "startup", "error": detail}

    @fallback.api_route(
        "/{full_path:path}",
        methods=["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD"],
        include_in_schema=False,
    )
    def anything(full_path: str):
        return JSONResponse(
            status_code=503,
            content={"status": "error", "stage": "startup", "error": detail},
        )

    return fallback
