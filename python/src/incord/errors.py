"""Typed exception hierarchy for the thin Incord SDK."""

from __future__ import annotations

from typing import Any, Optional


class IncordError(Exception):
    """Base error for all Incord SDK failures."""


class IncordHttpError(IncordError):
    """Raised when an Incord HTTP engine returns a non-2xx response."""

    def __init__(
        self,
        status: int,
        message: str,
        *,
        guide: Optional[str] = None,
        body: Any = None,
        request_id: Optional[str] = None,
        retry_after_secs: Optional[float] = None,
    ) -> None:
        super().__init__(message)
        self.status = status
        self.guide = guide
        self.body = body
        self.request_id = request_id
        self.retry_after_secs = retry_after_secs


class IncordAuthenticationError(IncordHttpError):
    """401 / 403 — invalid, expired, or missing API key / Bearer token."""


class IncordValidationError(IncordHttpError):
    """400 / 422 — malformed request body or unsupported parameter."""


class IncordNotFoundError(IncordHttpError):
    """404 — requested resource, project, or tool does not exist."""


class IncordRateLimitError(IncordHttpError):
    """429 — tenant or endpoint rate limit reached (see `retry_after_secs`)."""


class IncordServerError(IncordHttpError):
    """5xx — transient engine or upstream gateway failure."""


class IncordBinaryError(IncordError):
    """Raised when resolving, verifying, or executing a prebuilt Incord binary fails."""

    def __init__(
        self,
        message: str,
        *,
        exit_code: Optional[int] = None,
        stdout: str = "",
        stderr: str = "",
    ) -> None:
        super().__init__(message)
        self.exit_code = exit_code
        self.stdout = stdout
        self.stderr = stderr


def http_error_for_status(
    status: int,
    message: str,
    *,
    guide: Optional[str] = None,
    body: Any = None,
    request_id: Optional[str] = None,
    retry_after_secs: Optional[float] = None,
) -> IncordHttpError:
    kwargs = {
        "guide": guide,
        "body": body,
        "request_id": request_id,
        "retry_after_secs": retry_after_secs,
    }
    if status in (401, 403):
        return IncordAuthenticationError(status, message, **kwargs)
    if status == 404:
        return IncordNotFoundError(status, message, **kwargs)
    if status == 429:
        return IncordRateLimitError(status, message, **kwargs)
    if status in (400, 422):
        return IncordValidationError(status, message, **kwargs)
    if status >= 500:
        return IncordServerError(status, message, **kwargs)
    return IncordHttpError(status, message, **kwargs)
