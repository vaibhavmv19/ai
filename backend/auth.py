from __future__ import annotations

import secrets

from fastapi import HTTPException, Request, WebSocket


def _expected_token(target: Request | WebSocket) -> str | None:
    settings = target.app.state.settings
    return getattr(settings, "admin_token", None)


def _matches(provided: str | None, expected: str) -> bool:
    return bool(provided) and secrets.compare_digest(provided, expected)


def require_admin(request: Request) -> None:
    """Protect organizer endpoints when ADMIN_TOKEN is configured.

    Local LAN sessions leave the token unset, so nothing changes there. A public
    deployment sets ADMIN_TOKEN and every admin call must carry it.
    """

    expected = _expected_token(request)
    if not expected:
        return
    provided = request.headers.get("x-admin-token") or request.query_params.get("token")
    if not _matches(provided, expected):
        raise HTTPException(status_code=401, detail="Organizer key required.")


def socket_is_admin(websocket: WebSocket) -> bool | None:
    """None means no key is configured; otherwise whether the socket may open."""

    expected = _expected_token(websocket)
    if not expected:
        return None
    provided = (
        websocket.query_params.get("token")
        or websocket.headers.get("x-admin-token")
    )
    return _matches(provided, expected)
