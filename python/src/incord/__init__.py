"""Unified thin Python SDK for Incord Watchman & all 6 engines (Inmem, Insi, Inveda, Incode, Inbrowse, Inagent)."""

from __future__ import annotations

from pathlib import Path
from typing import Mapping, Optional

from .binary import BinarySpec, ensure_binary, find_local_binary
from .errors import (
    IncordAuthenticationError,
    IncordBinaryError,
    IncordError,
    IncordHttpError,
    IncordNotFoundError,
    IncordRateLimitError,
    IncordServerError,
    IncordValidationError,
)
from .inagent import InagentClient
from .inbrowse import InbrowseClient, InbrowseExecResult
from .incode import IncodeClient, IncodeExecResult, IncodeTaskResult, IncodeTaskUsage
from .inmem import InmemClient
from .insi import InsiCheckReport, InsiClient, InsiExecResult
from .inveda import InvedaClient
from .watchman import WatchmanClient, WatchmanRunResult

__version__ = "0.2.3"


class IncordClient:
    """Unified thin client exposing `inmem`, `insi`, `inveda`, `incode`, and `inagent`."""

    def __init__(
        self,
        *,
        base_url: str = "http://127.0.0.1:9180",
        api_key: Optional[str] = None,
        bearer_token: Optional[str] = None,
        timeout: float = 30.0,
        max_retries: int = 2,
        insi_binary_path: Optional[str | Path] = None,
        insi_checksums: Optional[Mapping[str, str]] = None,
        insi_download_base: Optional[str] = None,
        inveda_mode: str = "embedded",
        inveda_base_url: Optional[str] = None,
        incode_binary_path: Optional[str | Path] = None,
        incode_checksums: Optional[Mapping[str, str]] = None,
        incode_download_base: Optional[str] = None,
        inagent_base_url: str = "http://127.0.0.1:9186",
        inbrowse_binary_path: Optional[str | Path] = None,
        watchman_binary_path: Optional[str | Path] = None,
    ) -> None:
        self.inmem = InmemClient(
            base_url=base_url,
            api_key=api_key,
            bearer_token=bearer_token,
            timeout=timeout,
            max_retries=max_retries,
        )
        self.insi = InsiClient(
            binary_path=insi_binary_path,
            checksums=insi_checksums,
            download_base=insi_download_base,
        )
        self.inveda = InvedaClient(
            mode=inveda_mode,
            base_url=inveda_base_url or (None if inveda_mode == "standalone" else base_url),
            api_key=api_key,
            bearer_token=bearer_token,
            timeout=timeout,
            max_retries=max_retries,
        )
        self.incode = IncodeClient(
            binary_path=incode_binary_path,
            checksums=incode_checksums,
            download_base=incode_download_base,
            base_url=base_url,
            api_key=api_key,
            bearer_token=bearer_token,
            max_retries=max_retries,
        )
        self.inagent = InagentClient(
            base_url=inagent_base_url,
            api_key=api_key,
            bearer_token=bearer_token,
            timeout=timeout,
            max_retries=max_retries,
        )
        self.inbrowse = InbrowseClient(binary_path=inbrowse_binary_path)
        self.watchman = WatchmanClient(binary_path=watchman_binary_path)


__all__ = [
    "__version__",
    "BinarySpec",
    "InagentClient",
    "InbrowseClient",
    "InbrowseExecResult",
    "IncodeClient",
    "IncodeExecResult",
    "IncodeTaskResult",
    "IncodeTaskUsage",
    "IncordAuthenticationError",
    "IncordBinaryError",
    "IncordClient",
    "IncordError",
    "IncordHttpError",
    "IncordNotFoundError",
    "IncordRateLimitError",
    "IncordServerError",
    "IncordValidationError",
    "InmemClient",
    "InsiCheckReport",
    "InsiClient",
    "InsiExecResult",
    "InvedaClient",
    "WatchmanClient",
    "WatchmanRunResult",
    "ensure_binary",
    "find_local_binary",
]
