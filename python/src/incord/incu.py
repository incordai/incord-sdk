"""Thin Python client for Incord `incu` (desktop automation over 0-MCP HTTP `:9189` or signed CLI)."""

from __future__ import annotations

import os
import subprocess
import urllib.parse
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Mapping, Optional, Sequence

from .binary import BinarySpec, ensure_binary, find_local_binary
from .errors import IncordBinaryError
from .http import HttpTransport, loopback_base_url


@dataclass(frozen=True)
class IncuExecResult:
    exit_code: int
    stdout: str
    stderr: str


class IncuClient:
    """Computer-use client speaking `incu http` (`:9189`, 0-MCP) and prebuilt `incu` CLI."""

    def __init__(
        self,
        *,
        base_url: Optional[str] = None,
        api_key: Optional[str] = None,
        bearer_token: Optional[str] = None,
        timeout: float = 30.0,
        max_retries: int = 2,
        headers: Optional[Mapping[str, str]] = None,
        binary_path: Optional[str | Path] = None,
        version: str = "0.1.0",
        release_repo: str = "incordai/Incode",
        checksums: Optional[Mapping[str, str]] = None,
        download_base: Optional[str] = None,
        cache_dir: Optional[str | Path] = None,
        cli_timeout: float = 60.0,
        env: Optional[Mapping[str, str]] = None,
    ) -> None:
        self._env = dict(env) if env is not None else None
        resolved_base = base_url or loopback_base_url("INCU_HTTP_ADDR", "http://127.0.0.1:9189", self._env or os.environ)
        self._http = HttpTransport(
            base_url=resolved_base,
            api_key=api_key,
            bearer_token=bearer_token,
            timeout=timeout,
            max_retries=max_retries,
            headers=headers,
        )
        self._binary_path = Path(binary_path) if binary_path else None
        self._version = version
        self._release_repo = release_repo
        self._checksums = checksums
        self._download_base = download_base
        self._cache_dir = Path(cache_dir) if cache_dir else None
        self._cli_timeout = cli_timeout
        self._resolved: Optional[Path] = None

    def resolve_binary(self) -> Path:
        if self._resolved is not None:
            return self._resolved
        env = self._env if self._env is not None else os.environ
        local = find_local_binary("incu", binary_path=self._binary_path, env=env)
        if local is not None:
            self._resolved = local
            return local
        resolved = ensure_binary(
            BinarySpec(
                product="incu",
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

    def health(self) -> dict[str, Any]:
        return self._http.request("/v1/health")

    def list_tools(self) -> dict[str, Any]:
        return self._http.request("/v1/tools")

    def call_tool(self, name: str, args: Optional[Mapping[str, Any]] = None) -> dict[str, Any]:
        return self._http.request(
            f"/v1/tools/{urllib.parse.quote(name, safe='')}",
            method="POST",
            body=dict(args or {}),
        )

    def call(self, tool: str, args: Optional[Mapping[str, Any]] = None) -> dict[str, Any]:
        return self._http.request(
            "/v1/call",
            method="POST",
            body={"tool": tool, "arguments": dict(args or {})},
        )

    def stop(self) -> dict[str, Any]:
        return self._http.request("/v1/stop", method="POST", body={})

    def list_windows(self) -> dict[str, Any]:
        return self.call_tool("list_windows")

    def screenshot(self, args: Optional[Mapping[str, Any]] = None) -> dict[str, Any]:
        return self.call_tool("screenshot", args)

    def routine_list(self) -> dict[str, Any]:
        return self.call_tool("routine_list")

    def routine_match(self, phrase: str) -> dict[str, Any]:
        return self.call_tool("routine_match", {"phrase": phrase})

    def run_raw(
        self,
        args: Sequence[str],
        *,
        cwd: Optional[str | Path] = None,
        timeout: Optional[float] = None,
    ) -> IncuExecResult:
        exe = self.resolve_binary()
        proc_env = {**os.environ, **(self._env or {})}
        try:
            proc = subprocess.run(
                [str(exe), *args],
                cwd=str(cwd) if cwd else None,
                env=proc_env,
                capture_output=True,
                text=True,
                timeout=timeout or self._cli_timeout,
                check=False,
            )
            return IncuExecResult(exit_code=proc.returncode, stdout=proc.stdout, stderr=proc.stderr)
        except Exception as exc:
            raise IncordBinaryError(f"Failed executing incu {' '.join(args)}: {exc}") from exc

    def stop_cli(
        self,
        *,
        journal: Optional[str | Path] = None,
        workspace: Optional[str | Path] = None,
    ) -> IncuExecResult:
        args = ["stop"]
        if journal is not None:
            args.extend(["--journal", str(journal)])
        if workspace is not None:
            args.extend(["--workspace", str(workspace)])
        return self.run_raw(args)
