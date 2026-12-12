"""Thin Python client for Incord `insbx` (OS-confined sandboxes over 0-MCP HTTP `:9190` or signed CLI)."""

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
class InsbxExecResult:
    exit_code: int
    stdout: str
    stderr: str


class InsbxClient:
    """OS-sandbox client speaking `insbx http` (`:9190`, 0-MCP) and prebuilt `insbx` CLI."""

    def __init__(
        self,
        *,
        base_url: Optional[str] = None,
        api_key: Optional[str] = None,
        bearer_token: Optional[str] = None,
        timeout: float = 60.0,
        max_retries: int = 2,
        headers: Optional[Mapping[str, str]] = None,
        binary_path: Optional[str | Path] = None,
        version: str = "0.1.0",
        release_repo: str = "incordai/Incode",
        checksums: Optional[Mapping[str, str]] = None,
        download_base: Optional[str] = None,
        cache_dir: Optional[str | Path] = None,
        cli_timeout: float = 120.0,
        env: Optional[Mapping[str, str]] = None,
    ) -> None:
        self._env = dict(env) if env is not None else None
        resolved_base = base_url or loopback_base_url("INSBX_HTTP_ADDR", "http://127.0.0.1:9190", self._env or os.environ)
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
        local = find_local_binary("insbx", binary_path=self._binary_path, env=env)
        if local is not None:
            self._resolved = local
            return local
        resolved = ensure_binary(
            BinarySpec(
                product="insbx",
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

    def doctor(self) -> dict[str, Any]:
        return self._http.request("/v1/doctor")

    def check_policy(self, policy: Optional[Mapping[str, Any]] = None) -> dict[str, Any]:
        return self._http.request("/v1/check", method="POST", body=dict(policy or {}))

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

    def create_sandbox(
        self,
        *,
        network: Optional[str] = None,
        allow_hosts: Optional[Sequence[str]] = None,
    ) -> dict[str, Any]:
        body: dict[str, Any] = {}
        if network is not None:
            body["network"] = network
        if allow_hosts is not None:
            body["allow_hosts"] = list(allow_hosts)
        return self._http.request("/v1/sandboxes", method="POST", body=body)

    def get_sandbox(self, sandbox_id: str) -> dict[str, Any]:
        return self._http.request(f"/v1/sandboxes/{urllib.parse.quote(sandbox_id, safe='')}")

    def destroy_sandbox(self, sandbox_id: str) -> dict[str, Any]:
        return self._http.request(
            f"/v1/sandboxes/{urllib.parse.quote(sandbox_id, safe='')}",
            method="DELETE",
        )

    def run_in_sandbox(
        self,
        sandbox_id: str,
        *,
        command: Optional[Sequence[str]] = None,
        script: Optional[str] = None,
        interpreter: Optional[str] = None,
        stdin: Optional[str] = None,
        cwd: Optional[str] = None,
        timeout_secs: Optional[int] = None,
    ) -> dict[str, Any]:
        body: dict[str, Any] = {}
        if command is not None:
            body["command"] = list(command)
        if script is not None:
            body["script"] = script
        if interpreter is not None:
            body["interpreter"] = interpreter
        if stdin is not None:
            body["stdin"] = stdin
        if cwd is not None:
            body["cwd"] = cwd
        if timeout_secs is not None:
            body["timeout_secs"] = int(timeout_secs)
        return self._http.request(
            f"/v1/sandboxes/{urllib.parse.quote(sandbox_id, safe='')}/run",
            method="POST",
            body=body,
        )

    def read_file(
        self,
        sandbox_id: str,
        file_path: str,
        *,
        max_bytes: Optional[int] = None,
    ) -> dict[str, Any]:
        return self._http.request(
            f"/v1/sandboxes/{urllib.parse.quote(sandbox_id, safe='')}/files",
            query={"path": file_path, "max_bytes": max_bytes},
        )

    def write_file(
        self,
        sandbox_id: str,
        file_path: str,
        content: str,
        *,
        executable: Optional[bool] = None,
    ) -> dict[str, Any]:
        body: dict[str, Any] = {"path": file_path, "content": content}
        if executable is not None:
            body["executable"] = executable
        return self._http.request(
            f"/v1/sandboxes/{urllib.parse.quote(sandbox_id, safe='')}/files",
            method="POST",
            body=body,
        )

    def list_files(self, sandbox_id: str, file_path: Optional[str] = None) -> dict[str, Any]:
        args: dict[str, Any] = {"id": sandbox_id}
        if file_path is not None:
            args["path"] = file_path
        return self.call_tool("sandbox_list", args)

    def stop(self) -> dict[str, Any]:
        return self._http.request("/v1/stop", method="POST", body={})

    def run_raw(
        self,
        args: Sequence[str],
        *,
        cwd: Optional[str | Path] = None,
        timeout: Optional[float] = None,
    ) -> InsbxExecResult:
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
            return InsbxExecResult(exit_code=proc.returncode, stdout=proc.stdout, stderr=proc.stderr)
        except Exception as exc:
            raise IncordBinaryError(f"Failed executing insbx {' '.join(args)}: {exc}") from exc

    def doctor_cli(self) -> InsbxExecResult:
        return self.run_raw(["doctor"])

    def run_command(
        self,
        command: Sequence[str],
        *,
        fs: Optional[str] = None,
        write: Optional[Sequence[str | Path]] = None,
        net: Optional[str] = None,
        allow_hosts: Optional[Sequence[str]] = None,
        wall_secs: Optional[int] = None,
        cwd: Optional[str | Path] = None,
        best_effort: bool = False,
        quiet: bool = False,
        timeout: Optional[float] = None,
    ) -> InsbxExecResult:
        args = ["run"]
        if fs:
            args.extend(["--fs", fs])
        if write:
            for w in write:
                args.extend(["-w", str(w)])
        if net:
            args.extend(["--net", net])
        if allow_hosts:
            for h in allow_hosts:
                args.extend(["--allow-host", h])
        if wall_secs is not None:
            args.extend(["--wall", str(int(wall_secs))])
        if cwd is not None:
            args.extend(["--cwd", str(cwd)])
        if best_effort:
            args.append("--best-effort")
        if quiet:
            args.append("--quiet")
        args.append("--")
        args.extend(command)
        return self.run_raw(args, cwd=cwd, timeout=timeout)
