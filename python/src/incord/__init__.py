"""Unified thin Python SDK for Incord engines (Inmem, Insi, and upcoming Incode/Inveda)."""

from __future__ import annotations

from pathlib import Path
from typing import Mapping, Optional

from .binary import BinarySpec, ensure_binary, find_local_binary
from .errors import IncordBinaryError, IncordError, IncordHttpError
from .inmem import InmemClient
from .insi import InsiCheckReport, InsiClient, InsiExecResult

__version__ = "0.1.0"


class IncordClient:
    """Unified thin client exposing `inmem` and `insi` (extensible to `incode` and `inveda`)."""

    def __init__(
        self,
        *,
        base_url: str = "http://127.0.0.1:9180",
        api_key: Optional[str] = None,
        bearer_token: Optional[str] = None,
        insi_binary_path: Optional[str | Path] = None,
        insi_checksums: Optional[Mapping[str, str]] = None,
        insi_download_base: Optional[str] = None,
    ) -> None:
        self.inmem = InmemClient(
            base_url=base_url,
            api_key=api_key,
            bearer_token=bearer_token,
        )
        self.insi = InsiClient(
            binary_path=insi_binary_path,
            checksums=insi_checksums,
            download_base=insi_download_base,
        )


__all__ = [
    "__version__",
    "BinarySpec",
    "IncordBinaryError",
    "IncordClient",
    "IncordError",
    "IncordHttpError",
    "InmemClient",
    "InsiCheckReport",
    "InsiClient",
    "InsiExecResult",
    "ensure_binary",
    "find_local_binary",
]
