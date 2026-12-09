"""Zero-dependency HTTP transport for local Incord engines and Incord Cloud."""

from __future__ import annotations

import json
import urllib.error
import urllib.parse
import urllib.request
from typing import Any, Mapping, Optional

from .errors import IncordHttpError


class HttpTransport:
    def __init__(
        self,
        base_url: str = "http://127.0.0.1:9180",
        *,
        api_key: Optional[str] = None,
        bearer_token: Optional[str] = None,
        timeout: float = 30.0,
        headers: Optional[Mapping[str, str]] = None,
    ) -> None:
        self.base_url = base_url.rstrip("/")
        self._api_key = api_key
        self._bearer_token = bearer_token
        self._timeout = timeout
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
    ) -> Any:
        url = f"{self.base_url}/{path.lstrip('/')}"
        if query:
            filtered = {k: str(v) for k, v in query.items() if v is not None}
            if filtered:
                url = f"{url}?{urllib.parse.urlencode(filtered)}"

        req_headers: dict[str, str] = {
            "Accept": "application/json",
            **self._default_headers,
            **(dict(headers) if headers else {}),
        }
        if self._api_key:
            req_headers["X-API-Key"] = self._api_key
        if self._bearer_token:
            req_headers["Authorization"] = f"Bearer {self._bearer_token}"

        data: Optional[bytes] = None
        if body is not None:
            req_headers["Content-Type"] = "application/json"
            data = json.dumps(body).encode("utf-8")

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
            raise IncordHttpError(exc.code, msg, guide=guide, body=parsed) from exc
