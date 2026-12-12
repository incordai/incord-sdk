"""Zero-dependency HTTP transport with exponential backoff retries, Idempotency-Key, and typed errors."""

from __future__ import annotations

import json
import random
import re
import time
import urllib.error
import urllib.parse
import urllib.request
from typing import Any, Mapping, Optional

from .errors import IncordError, http_error_for_status

SDK_VERSION = "0.3.0"
_RETRYABLE_STATUSES = frozenset({408, 429, 500, 502, 503, 504})
_RETRY_AFTER_RE = re.compile(r"retry_after_secs=(\d+(?:\.\d+)?)")


def loopback_base_url(env_var: str, fallback: str, env: Mapping[str, str]) -> str:
    """Resolve a loopback HTTP base URL from an env var (prepends `http://` if bare host:port)."""
    raw = env.get(env_var, "").strip()
    if not raw:
        return fallback
    if raw.startswith(("http://", "https://")):
        return raw.rstrip("/")
    return f"http://{raw}"


def _parse_retry_after(header_val: Optional[str], message: str) -> Optional[float]:
    if header_val:
        try:
            val = float(header_val)
            if val >= 0:
                return val
        except ValueError:
            pass
    match = _RETRY_AFTER_RE.search(message)
    if match:
        try:
            return float(match.group(1))
        except ValueError:
            return None
    return None


class HttpTransport:
    def __init__(
        self,
        base_url: str = "http://127.0.0.1:9180",
        *,
        api_key: Optional[str] = None,
        bearer_token: Optional[str] = None,
        timeout: float = 30.0,
        max_retries: int = 2,
        retry_base_delay: float = 0.25,
        headers: Optional[Mapping[str, str]] = None,
    ) -> None:
        self.base_url = base_url.rstrip("/")
        self._api_key = api_key
        self._bearer_token = bearer_token
        self._timeout = timeout
        self._max_retries = max(0, max_retries)
        self._retry_base_delay = max(0.01, retry_base_delay)
        self._default_headers = dict(headers or {})

    def request(
        self,
        path: str,
        *,
        method: str = "GET",
        query: Optional[Mapping[str, Any]] = None,
        body: Any = None,
        headers: Optional[Mapping[str, str]] = None,
        timeout: Optional[float] = None,
        idempotency_key: Optional[str] = None,
        max_retries: Optional[int] = None,
    ) -> Any:
        url = f"{self.base_url}/{path.lstrip('/')}"
        if query:
            filtered = {k: str(v) for k, v in query.items() if v is not None}
            if filtered:
                url = f"{url}?{urllib.parse.urlencode(filtered)}"

        req_headers: dict[str, str] = {
            "Accept": "application/json",
            "User-Agent": f"incord-sdk-py/{SDK_VERSION}",
            **self._default_headers,
            **(dict(headers) if headers else {}),
        }
        if self._api_key:
            req_headers["X-API-Key"] = self._api_key
        if self._bearer_token:
            req_headers["Authorization"] = f"Bearer {self._bearer_token}"
        if idempotency_key:
            req_headers["Idempotency-Key"] = idempotency_key

        data: Optional[bytes] = None
        if body is not None:
            req_headers["Content-Type"] = "application/json"
            data = json.dumps(body).encode("utf-8")

        retries = self._max_retries if max_retries is None else max(0, max_retries)
        mutating_without_key = method.upper() != "GET" and not idempotency_key

        attempt = 0
        while True:
            req = urllib.request.Request(url, data=data, headers=req_headers, method=method)
            try:
                with urllib.request.urlopen(req, timeout=timeout or self._timeout) as resp:
                    raw = resp.read().decode("utf-8")
                    if not raw:
                        return None
                    try:
                        return json.loads(raw)
                    except json.JSONDecodeError:
                        return raw
            except urllib.error.HTTPError as exc:
                raw = exc.read().decode("utf-8", errors="replace")
                parsed: Any = raw
                try:
                    parsed = json.loads(raw) if raw else None
                except json.JSONDecodeError:
                    pass
                msg = f"HTTP {exc.code} {exc.reason}"
                guide: Optional[str] = None
                if isinstance(parsed, dict):
                    if isinstance(parsed.get("error"), str):
                        msg = parsed["error"]
                    elif isinstance(parsed.get("message"), str):
                        msg = parsed["message"]
                    if isinstance(parsed.get("guide"), str):
                        guide = parsed["guide"]
                request_id = exc.headers.get("X-Request-ID") if exc.headers else None
                retry_after = _parse_retry_after(
                    exc.headers.get("Retry-After") if exc.headers else None,
                    msg,
                )

                can_retry = (
                    exc.code in _RETRYABLE_STATUSES
                    and attempt < retries
                    and not (mutating_without_key and exc.code == 500)
                )
                if can_retry:
                    delay = (
                        min(retry_after, 10.0)
                        if retry_after is not None
                        else self._retry_base_delay * (2**attempt)
                    )
                    time.sleep(delay + random.uniform(0.01, max(0.025, delay * 0.25)))
                    attempt += 1
                    continue

                raise http_error_for_status(
                    exc.code,
                    msg,
                    guide=guide,
                    body=parsed,
                    request_id=request_id,
                    retry_after_secs=retry_after,
                ) from exc
            except urllib.error.URLError as exc:
                if attempt < retries and not mutating_without_key:
                    delay = self._retry_base_delay * (2**attempt)
                    time.sleep(delay + random.uniform(0.01, max(0.025, delay * 0.25)))
                    attempt += 1
                    continue
                raise IncordError(f"Network request failed ({method} {path}): {exc.reason}") from exc
