"""Guards endpoints meant for our own web server, not for browsers: they spend the model quota."""

from __future__ import annotations

import hmac
import ipaddress

from fastapi import HTTPException, Request

from .config import settings

SECRET_HEADER = "x-service-secret"


def _is_loopback(host: str | None) -> bool:
    try:
        return ipaddress.ip_address(host or "").is_loopback
    except ValueError:
        return False


def require_service(request: Request) -> None:
    # Browsers add Origin to cross-site POSTs, so this also stops a web page reaching a service on localhost.
    if "origin" in request.headers:
        raise HTTPException(status_code=403, detail="not for browsers")
    if settings.service_secret:
        given = request.headers.get(SECRET_HEADER, "")
        allowed = hmac.compare_digest(given.encode(), settings.service_secret.encode())
    else:
        # A proxy on this machine would look like loopback, so anything forwarded needs the secret.
        forwarded = "x-forwarded-for" in request.headers or "forwarded" in request.headers
        allowed = not forwarded and _is_loopback(request.client.host if request.client else None)
    if not allowed:
        raise HTTPException(status_code=403, detail="forbidden")
