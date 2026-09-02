"""Server-only administrative boundary for state-changing API requests."""

from __future__ import annotations

import hmac

from fastapi import HTTPException, Request
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.responses import JSONResponse


ADMIN_TOKEN_HEADER = "X-Theme-Alpha-Admin-Token"
SAFE_METHODS = frozenset({"GET", "HEAD", "OPTIONS"})
AUTH_DETAIL = "Administrative credentials required"


def _authorized(request: Request) -> bool:
    runtime_config = getattr(request.app.state, "runtime_config", None)
    expected = getattr(runtime_config, "admin_token", "")
    supplied = request.headers.get(ADMIN_TOKEN_HEADER, "")
    if not expected or not supplied:
        return False
    try:
        expected_bytes = expected.encode("ascii")
        supplied_bytes = supplied.encode("ascii")
    except (AttributeError, UnicodeEncodeError):
        return False
    return hmac.compare_digest(expected_bytes, supplied_bytes)


def require_admin_token(request: Request) -> None:
    """Protect explicitly internal safe-method routes."""
    if not _authorized(request):
        raise HTTPException(status_code=401, detail=AUTH_DETAIL)


class AdminWriteGuardMiddleware(BaseHTTPMiddleware):
    """Fail closed for every current and future unsafe HTTP method."""

    async def dispatch(self, request: Request, call_next):
        if request.method.upper() not in SAFE_METHODS and not _authorized(request):
            return JSONResponse(status_code=401, content={"detail": AUTH_DETAIL})
        return await call_next(request)
