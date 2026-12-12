"""Thin Python wrapper around the headless `inbrowse` binary (research, fetch, scrape, extract)."""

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
class InbrowseExecResult:
    exit_code: int
    stdout: str
    stderr: str


class InbrowseClient:
    """Resolves a local or verified `inbrowse` (`web-reader`) binary and exposes CLI + `:9187` 0-MCP HTTP calls."""

    def __init__(
        self,
        *,
        binary_path: Optional[str | Path] = None,
        version: str = "0.4.2",
        release_repo: str = "incordai/Inbrowse",
        checksums: Optional[Mapping[str, str]] = None,
        download_base: Optional[str] = None,
        cache_dir: Optional[str | Path] = None,
        timeout: float = 120.0,
        env: Optional[Mapping[str, str]] = None,
        base_url: Optional[str] = None,
        api_key: Optional[str] = None,
        bearer_token: Optional[str] = None,
        http_timeout: float = 30.0,
        max_retries: int = 2,
        headers: Optional[Mapping[str, str]] = None,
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
            base_url=base_url or loopback_base_url("INBROWSE_HTTP_ADDR", "http://127.0.0.1:9187", self._env or os.environ),
            api_key=api_key,
            bearer_token=bearer_token,
            timeout=http_timeout,
            max_retries=max_retries,
            headers=headers,
        )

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
        dump: Optional[str] = None,
        selector: Optional[str] = None,
        wait_until: Optional[str] = None,
        storage_dir: Optional[str | Path] = None,
        screenshot: Optional[str | Path] = None,
        timeout: Optional[float] = None,
    ) -> InbrowseExecResult:
        args: list[str] = []
        if allow_private_network:
            args.append("--allow-private-network")
        if stealth:
            args.append("--stealth")
        if storage_dir is not None:
            args.extend(["--storage-dir", str(storage_dir)])
        args.append("fetch")
        if dump:
            args.extend(["--dump", dump])
        if selector:
            args.extend(["--selector", selector])
        if wait_until:
            args.extend(["--wait-until", wait_until])
        if screenshot is not None:
            args.extend(["--screenshot", str(screenshot)])
        args.append(url)
        return self.run_raw(args, timeout=timeout)

    def scrape(
        self,
        urls: Sequence[str],
        *,
        fmt: Optional[str] = None,
        concurrency: Optional[int] = None,
        allow_private_network: bool = False,
        stealth: bool = False,
        timeout: Optional[float] = None,
    ) -> InbrowseExecResult:
        args: list[str] = []
        if allow_private_network:
            args.append("--allow-private-network")
        if stealth:
            args.append("--stealth")
        args.append("scrape")
        if fmt:
            args.extend(["--format", fmt])
        if concurrency is not None:
            args.extend(["--concurrency", str(int(concurrency))])
        args.extend(urls)
        return self.run_raw(args, timeout=timeout)

    def extract(
        self,
        target: str | Path,
        *,
        hint: Optional[str] = None,
        password: Optional[str] = None,
        timeout: Optional[float] = None,
    ) -> InbrowseExecResult:
        args = ["extract"]
        if hint:
            args.extend(["--hint", hint])
        if password:
            args.extend(["--password", password])
        args.append(str(target))
        return self.run_raw(args, timeout=timeout)

    def social_search(
        self,
        source: str,
        query: str,
        *,
        days: Optional[int] = None,
        limit: Optional[int] = None,
        sort: Optional[str] = None,
        community: Optional[str] = None,
        timeout: Optional[float] = None,
    ) -> InbrowseExecResult:
        args = ["social", "search"]
        if days is not None:
            args.extend(["--days", str(int(days))])
        if limit is not None:
            args.extend(["--limit", str(int(limit))])
        if sort:
            args.extend(["--sort", sort])
        if community:
            args.extend(["--community", community])
        args.extend([source, query])
        return self.run_raw(args, timeout=timeout)

    def social_thread(self, url: str, *, timeout: Optional[float] = None) -> InbrowseExecResult:
        return self.run_raw(["social", "thread", url], timeout=timeout)

    def media(
        self,
        target: str | Path,
        *,
        out_dir: Optional[str | Path] = None,
        ocr: bool = False,
        no_audio: bool = False,
        timeout: Optional[float] = None,
    ) -> InbrowseExecResult:
        args = ["media"]
        if out_dir is not None:
            args.extend(["--out-dir", str(out_dir)])
        if ocr:
            args.append("--ocr")
        if no_audio:
            args.append("--no-audio")
        args.append(str(target))
        return self.run_raw(args, timeout=timeout)

    def ocr(self, target: str | Path, *, timeout: Optional[float] = None) -> InbrowseExecResult:
        return self.run_raw(["ocr", str(target)], timeout=timeout)

    def http_health(self) -> dict[str, Any]:
        return self._http.request("/health")

    def http_tools(self) -> dict[str, Any]:
        return self._http.request("/v1/tools")

    def http_call_tool(self, name: str, args: Optional[Mapping[str, Any]] = None) -> dict[str, Any]:
        return self._http.request(
            f"/v1/tools/{urllib.parse.quote(name, safe='')}",
            method="POST",
            body=dict(args or {}),
        )

    def http_call(self, tool: str, args: Optional[Mapping[str, Any]] = None) -> dict[str, Any]:
        return self._http.request(
            "/v1/call",
            method="POST",
            body={"tool": tool, "arguments": dict(args or {})},
        )

    def http_navigate(
        self,
        url: str,
        *,
        wait_until: Optional[str] = None,
        script_timeout_ms: Optional[int] = None,
    ) -> dict[str, Any]:
        body: dict[str, Any] = {"url": url}
        if wait_until is not None:
            body["waitUntil"] = wait_until
        if script_timeout_ms is not None:
            body["scriptTimeoutMs"] = int(script_timeout_ms)
        return self._http.request("/v1/navigate", method="POST", body=body)

    def http_snapshot(self, *, max_chars: Optional[int] = None) -> dict[str, Any]:
        body = {"max_chars": int(max_chars)} if max_chars is not None else {}
        return self._http.request("/v1/snapshot", method="POST", body=body)

    def http_markdown(self) -> dict[str, Any]:
        return self._http.request("/v1/markdown", method="POST", body={})

    def http_extract(
        self,
        source: str,
        *,
        hint: Optional[str] = None,
        password: Optional[str] = None,
        timeout: Optional[int] = None,
    ) -> dict[str, Any]:
        body: dict[str, Any] = {"source": source}
        if hint is not None:
            body["hint"] = hint
        if password is not None:
            body["password"] = password
        if timeout is not None:
            body["timeout"] = int(timeout)
        return self._http.request("/v1/extract", method="POST", body=body)

    def http_social_search(
        self,
        source: str,
        query: str,
        *,
        days: Optional[int] = None,
        limit: Optional[int] = None,
        sort: Optional[str] = None,
        community: Optional[str] = None,
    ) -> dict[str, Any]:
        body: dict[str, Any] = {"source": source, "query": query}
        if days is not None:
            body["days"] = int(days)
        if limit is not None:
            body["limit"] = int(limit)
        if sort is not None:
            body["sort"] = sort
        if community is not None:
            body["community"] = community
        return self._http.request("/v1/social/search", method="POST", body=body)

    def http_ocr(self, source: str, *, timeout: Optional[int] = None) -> dict[str, Any]:
        body: dict[str, Any] = {"source": source}
        if timeout is not None:
            body["timeout"] = int(timeout)
        return self._http.request("/v1/ocr", method="POST", body=body)

    def http_close(self) -> dict[str, Any]:
        return self._http.request("/v1/close", method="POST", body={})
