"""Thin Python wrapper around the unified headless `watchman` binary."""

from __future__ import annotations

import json
import os
import subprocess
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Mapping, Optional, Sequence

from .binary import BinarySpec, ensure_binary, find_local_binary
from .errors import IncordBinaryError


@dataclass(frozen=True)
class WatchmanRunResult:
    exit_code: int
    report: dict[str, Any]
    stdout: str
    stderr: str

    @property
    def phases(self) -> list[dict[str, Any]]:
        return list(self.report.get("phases") or [])

    @property
    def audit_verdict(self) -> Optional[dict[str, Any]]:
        val = self.report.get("audit_verdict")
        return val if isinstance(val, dict) else None


class WatchmanClient:
    """Drives the unified `watchman` headless CLI (all 6 connectors, setup, run, orch, config)."""

    def __init__(
        self,
        *,
        binary_path: Optional[str | Path] = None,
        version: str = "1.0.7",
        release_repo: str = "incordai/Watchman",
        checksums: Optional[Mapping[str, str]] = None,
        download_base: Optional[str] = None,
        cache_dir: Optional[str | Path] = None,
        timeout: float = 3600.0,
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
        local = find_local_binary("watchman", binary_path=self._binary_path, env=env)
        if local is not None:
            self._resolved = local
            return local
        resolved = ensure_binary(
            BinarySpec(
                product="watchman",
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
        env: Optional[Mapping[str, str]] = None,
        timeout: Optional[float] = None,
    ) -> subprocess.CompletedProcess[str]:
        exe = self.resolve_binary()
        merged = dict(self._env) if self._env is not None else dict(os.environ)
        if env:
            merged.update(env)
        try:
            return subprocess.run(
                [str(exe), *args],
                cwd=str(cwd) if cwd is not None else None,
                env=merged,
                capture_output=True,
                text=True,
                timeout=timeout or self._timeout,
                check=False,
            )
        except OSError as exc:
            raise IncordBinaryError(f"Failed to execute watchman: {exc}") from exc

    def status(self, *, env: Optional[Mapping[str, str]] = None) -> dict[str, Any]:
        proc = self.run_raw(["status", "--json"], env=env, timeout=30.0)
        if proc.returncode != 0:
            raise IncordBinaryError(f"watchman status failed ({proc.returncode}): {proc.stderr.strip()}")
        return json.loads(proc.stdout)

    def install_connectors(
        self,
        *,
        from_dir: Optional[str | Path] = None,
        base_url: Optional[str] = None,
    ) -> subprocess.CompletedProcess[str]:
        args = ["install-connectors"]
        if from_dir is not None:
            args.extend(["--from-dir", str(from_dir)])
        if base_url is not None:
            args.extend(["--base-url", base_url])
        return self.run_raw(args, timeout=300.0)

    def setup(self, *, json_output: bool = True) -> subprocess.CompletedProcess[str]:
        args = ["setup"]
        if json_output:
            args.append("--json")
        return self.run_raw(args, timeout=60.0)

    def run(
        self,
        prompt: str,
        *,
        workdir: str | Path = ".",
        log_dir: Optional[str | Path] = None,
        harness: str = "agy",
        model: str = "google/gemini-4-hydrogen",
        auditor_model: Optional[str] = None,
        fallback_model: Optional[str] = None,
        effort: Optional[str] = None,
        idle_timeout_secs: int = 300,
        retries: int = 1,
        enable_auditor: bool = True,
        ephemeral_inmem: bool = False,
        env: Optional[Mapping[str, str]] = None,
        timeout: Optional[float] = None,
    ) -> WatchmanRunResult:
        args: list[str] = [
            "run",
            "--prompt",
            prompt,
            "--workdir",
            str(workdir),
            "--harness",
            harness,
            "--model",
            model,
            "--idle-timeout",
            str(int(idle_timeout_secs)),
            "--retries",
            str(int(retries)),
            "--json",
        ]
        if log_dir is not None:
            args.extend(["--log-dir", str(log_dir)])
        if auditor_model:
            args.extend(["--auditor-model", auditor_model])
        if fallback_model:
            args.extend(["--fallback-model", fallback_model])
        if effort:
            args.extend(["--effort", effort])
        if not enable_auditor:
            args.append("--no-auditor")
        if ephemeral_inmem:
            args.append("--ephemeral-inmem")

        proc = self.run_raw(args, cwd=workdir, env=env, timeout=timeout)
        report: dict[str, Any] = {}
        raw = (proc.stdout or "").strip()
        if raw:
            try:
                report = json.loads(raw)
            except json.JSONDecodeError:
                report = {"raw_stdout": raw}
        return WatchmanRunResult(
            exit_code=proc.returncode,
            report=report,
            stdout=proc.stdout,
            stderr=proc.stderr,
        )
