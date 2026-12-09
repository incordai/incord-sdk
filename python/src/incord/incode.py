"""Thin Python wrapper around the prebuilt signed `incode` binary plus Watchman API-pool HTTP."""

from __future__ import annotations

import json
import os
import subprocess
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Iterator, Mapping, Optional, Sequence

from .binary import BinarySpec, ensure_binary, find_local_binary
from .errors import IncordBinaryError
from .http import HttpTransport


@dataclass(frozen=True)
class IncodeTaskUsage:
    input_tokens: int
    output_tokens: int
    cache_creation_tokens: int
    cache_read_tokens: int


@dataclass(frozen=True)
class IncodeTaskResult:
    is_error: bool
    result: Optional[str]
    error: Optional[str]
    session_id: str
    agent: Optional[str]
    model: Optional[str]
    agent_session_id: Optional[str]
    stop_reason: Optional[str]
    served_by: list[str]
    usage: IncodeTaskUsage
    cost_usd: Optional[float]
    duration_ms: Optional[float]
    spec_gate: Optional[str]
    exit_code: Optional[int]
    stderr: str
    raw: dict[str, Any]


@dataclass(frozen=True)
class IncodeExecResult:
    exit_code: int
    stdout: str
    stderr: str


def _as_str(val: Any) -> Optional[str]:
    return val if isinstance(val, str) else None


def _as_num(val: Any) -> Optional[float]:
    return float(val) if isinstance(val, (int, float)) and not isinstance(val, bool) else None


def parse_incode_task_result(
    data: Mapping[str, Any],
    exit_code: Optional[int] = 0,
    stderr: str = "",
) -> IncodeTaskResult:
    usage_raw = data.get("usage")
    usage_map = usage_raw if isinstance(usage_raw, Mapping) else {}
    served = data.get("served_by")
    return IncodeTaskResult(
        is_error=data.get("is_error") is True,
        result=_as_str(data.get("result")),
        error=_as_str(data.get("error")),
        session_id=_as_str(data.get("session_id")) or "",
        agent=_as_str(data.get("agent")),
        model=_as_str(data.get("model")),
        agent_session_id=_as_str(data.get("agent_session_id")),
        stop_reason=_as_str(data.get("stop_reason")),
        served_by=[x for x in served if isinstance(x, str)] if isinstance(served, list) else [],
        usage=IncodeTaskUsage(
            input_tokens=int(_as_num(usage_map.get("input_tokens")) or 0),
            output_tokens=int(_as_num(usage_map.get("output_tokens")) or 0),
            cache_creation_tokens=int(_as_num(usage_map.get("cache_creation_tokens")) or 0),
            cache_read_tokens=int(_as_num(usage_map.get("cache_read_tokens")) or 0),
        ),
        cost_usd=_as_num(data.get("cost_usd")),
        duration_ms=_as_num(data.get("duration_ms")),
        spec_gate=_as_str(data.get("spec_gate")),
        exit_code=exit_code,
        stderr=stderr,
        raw=dict(data),
    )


def _build_task_args(
    task: str,
    output_format: str,
    *,
    workspace: Optional[str | Path] = None,
    model: Optional[str] = None,
    permission_mode: Optional[str] = None,
    effort: Optional[str] = None,
    spec_gate: Optional[str] = None,
    resume: Optional[str] = None,
    add_dirs: Optional[Sequence[str | Path]] = None,
    extra_args: Optional[Sequence[str]] = None,
) -> list[str]:
    args = ["-t", task, "--output-format", output_format]
    if workspace:
        args.extend(["-w", str(workspace)])
    if model:
        args.extend(["-m", model])
    if permission_mode:
        args.extend(["-p", permission_mode])
    if effort:
        args.extend(["--effort", effort])
    if spec_gate:
        args.extend(["--spec-gate", spec_gate])
    if resume:
        args.extend(["--resume", resume])
    if add_dirs:
        for d in add_dirs:
            args.extend(["--add-dir", str(d)])
    if extra_args:
        args.extend(extra_args)
    return args


class IncodeClient:
    """Headless autonomous coding harness client + Watchman API-pool HTTP routes."""

    def __init__(
        self,
        *,
        binary_path: Optional[str | Path] = None,
        version: str = "0.1.0",
        release_repo: str = "incordai/Incode",
        checksums: Optional[Mapping[str, str]] = None,
        download_base: Optional[str] = None,
        cache_dir: Optional[str | Path] = None,
        timeout: float = 300.0,
        env: Optional[Mapping[str, str]] = None,
        base_url: str = "http://127.0.0.1:9180",
        api_key: Optional[str] = None,
        bearer_token: Optional[str] = None,
        max_retries: int = 2,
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
        self._http = HttpTransport(
            base_url=base_url,
            api_key=api_key,
            bearer_token=bearer_token,
            max_retries=max_retries,
        )

    def resolve_binary(self) -> Path:
        if self._resolved is not None:
            return self._resolved
        env = self._env if self._env is not None else os.environ
        local = find_local_binary("incode", binary_path=self._binary_path, env=env)
        if local is not None:
            self._resolved = local
            return local
        resolved = ensure_binary(
            BinarySpec(
                product="incode",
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
    ) -> IncodeExecResult:
        bin_path = self.resolve_binary()
        proc_env = {**os.environ, **(self._env or {})}
        try:
            proc = subprocess.run(
                [str(bin_path), *args],
                cwd=str(cwd) if cwd else None,
                env=proc_env,
                capture_output=True,
                text=True,
                timeout=timeout or self._timeout,
                check=False,
            )
            return IncodeExecResult(exit_code=proc.returncode, stdout=proc.stdout, stderr=proc.stderr)
        except Exception as exc:
            raise IncordBinaryError(f"Failed executing incode {' '.join(args)}: {exc}") from exc

    def run_task(
        self,
        task: str,
        *,
        workspace: Optional[str | Path] = None,
        model: Optional[str] = None,
        permission_mode: Optional[str] = None,
        effort: Optional[str] = None,
        spec_gate: Optional[str] = None,
        resume: Optional[str] = None,
        add_dirs: Optional[Sequence[str | Path]] = None,
        extra_args: Optional[Sequence[str]] = None,
        timeout: Optional[float] = None,
    ) -> IncodeTaskResult:
        args = _build_task_args(
            task,
            "json",
            workspace=workspace,
            model=model,
            permission_mode=permission_mode,
            effort=effort,
            spec_gate=spec_gate,
            resume=resume,
            add_dirs=add_dirs,
            extra_args=extra_args,
        )
        res = self.run_raw(args, cwd=workspace, timeout=timeout)
        text = res.stdout.strip()
        if not text:
            raise IncordBinaryError(
                f"incode -t returned empty stdout (exit {res.exit_code}): {res.stderr.strip()}",
                exit_code=res.exit_code,
                stdout=res.stdout,
                stderr=res.stderr,
            )
        try:
            parsed = json.loads(text)
        except json.JSONDecodeError as exc:
            raise IncordBinaryError(
                f"incode -t emitted invalid JSON (exit {res.exit_code}): {text[:200]}",
                exit_code=res.exit_code,
                stdout=res.stdout,
                stderr=res.stderr,
            ) from exc
        if not isinstance(parsed, dict):
            raise IncordBinaryError(
                "incode -t output was not a JSON object",
                exit_code=res.exit_code,
                stdout=res.stdout,
                stderr=res.stderr,
            )
        return parse_incode_task_result(parsed, res.exit_code, res.stderr)

    def stream_task(
        self,
        task: str,
        *,
        workspace: Optional[str | Path] = None,
        model: Optional[str] = None,
        permission_mode: Optional[str] = None,
        effort: Optional[str] = None,
        spec_gate: Optional[str] = None,
        resume: Optional[str] = None,
        add_dirs: Optional[Sequence[str | Path]] = None,
        extra_args: Optional[Sequence[str]] = None,
    ) -> Iterator[dict[str, Any]]:
        bin_path = self.resolve_binary()
        args = _build_task_args(
            task,
            "stream-json",
            workspace=workspace,
            model=model,
            permission_mode=permission_mode,
            effort=effort,
            spec_gate=spec_gate,
            resume=resume,
            add_dirs=add_dirs,
            extra_args=extra_args,
        )
        proc_env = {**os.environ, **(self._env or {})}
        proc = subprocess.Popen(
            [str(bin_path), *args],
            cwd=str(workspace) if workspace else None,
            env=proc_env,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
        )
        assert proc.stdout is not None
        try:
            for line in proc.stdout:
                trimmed = line.strip()
                if not trimmed:
                    continue
                try:
                    event = json.loads(trimmed)
                except json.JSONDecodeError as exc:
                    raise IncordBinaryError(f"Invalid NDJSON event from incode: {trimmed[:200]}") from exc
                if isinstance(event, dict):
                    yield event
        finally:
            proc.wait()

    def review(
        self,
        *,
        workspace: Optional[str | Path] = None,
        base: Optional[str] = None,
        timeout: Optional[float] = None,
    ) -> IncodeExecResult:
        args = ["review"]
        if base:
            args.extend(["--base", base])
        return self.run_raw(args, cwd=workspace, timeout=timeout)

    def api_pool(self) -> dict[str, Any]:
        return self._http.request("/v1/memory/agents/api-pool")

    def credits(self) -> dict[str, Any]:
        return self._http.request("/v1/memory/agents/incode/credits")

    def pool_chat(self, payload: Mapping[str, Any]) -> dict[str, Any]:
        return self._http.request("/v1/memory/agents/api-pool/chat", method="POST", body=dict(payload))
