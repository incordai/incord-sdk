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
    ) -> None:
        super().__init__(message)
        self.status = status
        self.guide = guide
        self.body = body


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
