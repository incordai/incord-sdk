"""Thin Python wrapper around the headless `inbrowse` binary (research, fetch, scrape, extract)."""

from __future__ import annotations

import os
import subprocess
from dataclasses import dataclass
from pathlib import Path
from typing import Mapping, Optional, Sequence

from .binary import BinarySpec, ensure_binary, find_local_binary
from .errors import IncordBinaryError


@dataclass(frozen=True)
class InbrowseExecResult:
    exit_code: int
    stdout: str
    stderr: str


class InbrowseClient:
    """Resolves a local or verified `inbrowse` binary and exposes headless research/fetch calls."""

    def __init__(
        self,
        *,
        binary_path: Optional[str | Path] = None,
        version: str = "0.1.0",
        release_repo: str = "incordai/Inbrowse",
        checksums: Optional[Mapping[str, str]] = None,
        download_base: Optional[str] = None,
        cache_dir: Optional[str | Path] = None,
        timeout: float = 120.0,
        env: Optional[Mapping[str, str]] = None,
    ) -> None:
        self._binary_path = Path(binary_path) if binary_path else None
        self._version = version
        self._release_repo = release_repo
        self._checksums = checksums
        self._download_base = download_base
        self._cache_dir = Path(cache_dir) if cache_dir else None
        self._timeout = timeout
        self._env = dict(env) if env is not None else None
        self._resolved: Optional[Path] = None

    def resolve_binary(self) -> Path:
        if self._resolved is not None:
            return self._resolved
        env = self._env if self._env is not None else os.environ
        local = find_local_binary("inbrowse", binary_path=self._binary_path, env=env)
        if local is not None:
            self._resolved = local
            return local
        resolved = ensure_binary(
            BinarySpec(
                product="inbrowse",
                version=self._version,
                release_repo=self._release_repo,
                checksums=self._checksums,
                download_base=self._download_base,
                cache_dir=self._cache_dir,
                binary_path=self._binary_path,
            ),
            env=env,
        )
        self._resolved = resolved
        return resolved

    def run_raw(
        self,
        args: Sequence[str],
        *,
        cwd: Optional[str | Path] = None,
        timeout: Optional[float] = None,
    ) -> InbrowseExecResult:
        exe = self.resolve_binary()
        env = dict(self._env) if self._env is not None else dict(os.environ)
        try:
            proc = subprocess.run(
                [str(exe), *args],
                cwd=str(cwd) if cwd is not None else None,
                env=env,
                capture_output=True,
                text=True,
                timeout=timeout or self._timeout,
                check=False,
            )
        except OSError as exc:
            raise IncordBinaryError(f"Failed to execute inbrowse: {exc}") from exc
        return InbrowseExecResult(exit_code=proc.returncode, stdout=proc.stdout, stderr=proc.stderr)

    def fetch(
        self,
        url: str,
        *,
        allow_private_network: bool = False,
        stealth: bool = False,
        timeout: Optional[float] = None,
    ) -> InbrowseExecResult:
        args: list[str] = []
        if allow_private_network:
            args.append("--allow-private-network")
        if stealth:
            args.append("--stealth")
        args.extend(["fetch", url])
        return self.run_raw(args, timeout=timeout)
