"""Thin Python wrapper around the prebuilt signed `insi` binary."""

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
class InsiCheckReport:
    passed: bool
    findings: list[str]
    notes: list[str]


@dataclass(frozen=True)
class InsiExecResult:
    exit_code: int
    stdout: str
    stderr: str


class InsiClient:
    """Resolves a local or SHA-256 verified `insi` binary and exposes typed verification calls."""

    def __init__(
        self,
        *,
        binary_path: Optional[str | Path] = None,
        version: str = "0.1.0",
        release_repo: str = "incordai/insi",
        checksums: Optional[Mapping[str, str]] = None,
        download_base: Optional[str] = None,
        cache_dir: Optional[str | Path] = None,
        timeout: float = 180.0,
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
        local = find_local_binary("insi", binary_path=self._binary_path, env=env)
        if local is not None:
            self._resolved = local
            return local
        resolved = ensure_binary(
            BinarySpec(
                product="insi",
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
    ) -> InsiExecResult:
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
            return InsiExecResult(
                exit_code=proc.returncode,
                stdout=proc.stdout,
                stderr=proc.stderr,
            )
        except Exception as exc:
            raise IncordBinaryError(f"Failed executing insi {' '.join(args)}: {exc}") from exc

    def check(self, repo: str | Path, *, timeout: Optional[float] = None) -> InsiCheckReport:
        res = self.run_raw(["check", "--repo", str(repo), "--json"], timeout=timeout)
        return _parse_check_report(res)

    def check_docker(
        self,
        container_id: str,
        *,
        workdir: Optional[str] = None,
        timeout: Optional[float] = None,
    ) -> InsiCheckReport:
        args = ["check", "--docker", container_id]
        if workdir:
            args.extend(["--workdir", workdir])
        args.append("--json")
        res = self.run_raw(args, timeout=timeout)
        return _parse_check_report(res)

    def ci(
        self,
        *,
        repo: Optional[str | Path] = None,
        workflow: Optional[str] = None,
        job: Optional[str] = None,
        all_jobs: bool = False,
        strict: bool = False,
        timeout_secs: Optional[int] = None,
    ) -> dict[str, Any]:
        args = ["ci", "--json"]
        if repo:
            args.extend(["--repo", str(repo)])
        if workflow:
            args.extend(["--workflow", workflow])
        if job:
            args.extend(["--job", job])
        if all_jobs:
            args.append("--all-jobs")
        if strict:
            args.append("--strict")
        if timeout_secs is not None:
            args.extend(["--timeout-secs", str(timeout_secs)])

        raw = self.run_raw(args)
        report: Any = raw.stdout
        try:
            report = json.loads(raw.stdout)
        except json.JSONDecodeError:
            pass
        return {"passed": raw.exit_code == 0, "report": report, "raw": raw}

    def doctor(
        self,
        *,
        repo: Optional[str | Path] = None,
        work: Optional[str | Path] = None,
        markdown: bool = False,
    ) -> InsiExecResult:
        args = ["doctor"]
        if repo:
            args.extend(["--repo", str(repo)])
        if work:
            args.extend(["--work", str(work)])
        if markdown:
            args.append("--markdown")
        return self.run_raw(args)

    def context(
        self,
        *,
        repo: Optional[str | Path] = None,
        topic: Optional[str] = None,
        query: Optional[str] = None,
        limit: Optional[int] = None,
        no_ci: bool = False,
    ) -> InsiExecResult:
        args = ["context"]
        if repo:
            args.extend(["--repo", str(repo)])
        if topic:
            args.extend(["--topic", topic])
        if query:
            args.extend(["--query", query])
        if limit is not None:
            args.extend(["--limit", str(limit)])
        if no_ci:
            args.append("--no-ci")
        return self.run_raw(args)


def _parse_check_report(res: InsiExecResult) -> InsiCheckReport:
    text = res.stdout.strip()
    if not text:
        raise IncordBinaryError(
            f"insi check returned empty stdout (exit {res.exit_code}): {res.stderr.strip()}",
            exit_code=res.exit_code,
            stdout=res.stdout,
            stderr=res.stderr,
        )
    try:
        parsed = json.loads(text)
    except json.JSONDecodeError as exc:
        raise IncordBinaryError(
            f"insi check emitted invalid JSON (exit {res.exit_code}): {text[:200]}",
            exit_code=res.exit_code,
            stdout=res.stdout,
            stderr=res.stderr,
        ) from exc
    if (
        not isinstance(parsed, dict)
        or not isinstance(parsed.get("passed"), bool)
        or not isinstance(parsed.get("findings"), list)
        or not isinstance(parsed.get("notes"), list)
    ):
        raise IncordBinaryError(
            "insi check JSON did not match CheckReport schema",
            exit_code=res.exit_code,
            stdout=res.stdout,
            stderr=res.stderr,
        )
    return InsiCheckReport(
        passed=parsed["passed"],
        findings=[str(item) for item in parsed["findings"]],
        notes=[str(item) for item in parsed["notes"]],
    )
