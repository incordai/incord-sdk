"""Thin Python HTTP client for Incord Inmem (local engine or Incord Cloud)."""

from __future__ import annotations

import urllib.parse
from typing import Any, Mapping, Optional, Sequence

from .http import HttpTransport


class InmemClient:
    """Speaks only the public `/v1/memory/*` REST wire contract — zero core source."""

    def __init__(
        self,
        base_url: str = "http://127.0.0.1:9180",
        *,
        api_key: Optional[str] = None,
        bearer_token: Optional[str] = None,
        timeout: float = 30.0,
        max_retries: int = 2,
        headers: Optional[Mapping[str, str]] = None,
    ) -> None:
        self._http = HttpTransport(
            base_url=base_url,
            api_key=api_key,
            bearer_token=bearer_token,
            timeout=timeout,
            max_retries=max_retries,
            headers=headers,
        )

    def health(self) -> dict[str, Any]:
        return self._http.request("/v1/memory/health")

    def ingest(
        self,
        *,
        role: str,
        content: str,
        conv_id: Optional[str] = None,
        cwd: Optional[str] = None,
        space: Optional[str] = None,
        timestamp: Optional[int] = None,
        client_msg_id: Optional[str] = None,
        user_chat: bool = False,
        user_id: Optional[str] = None,
    ) -> dict[str, Any]:
        body: dict[str, Any] = {"role": role, "content": content}
        if conv_id is not None:
            body["conv_id"] = conv_id
        if cwd is not None:
            body["cwd"] = cwd
        if space is not None:
            body["space"] = space
        if timestamp is not None:
            body["timestamp"] = timestamp
        if client_msg_id is not None:
            body["client_msg_id"] = client_msg_id
        if user_chat:
            body["user_chat"] = True
        if user_id is not None:
            body["user_id"] = user_id
        return self._http.request("/v1/memory/messages", method="POST", body=body)

    def ingest_batch(
        self,
        messages: Sequence[Mapping[str, Any]],
        *,
        conv_id: Optional[str] = None,
        cwd: Optional[str] = None,
        space: Optional[str] = None,
        assign_name: Optional[str] = None,
        user_chat: bool = False,
        user_id: Optional[str] = None,
    ) -> dict[str, Any]:
        body: dict[str, Any] = {"messages": [dict(m) for m in messages]}
        if conv_id is not None:
            body["conv_id"] = conv_id
        if cwd is not None:
            body["cwd"] = cwd
        if space is not None:
            body["space"] = space
        if assign_name is not None:
            body["assign_name"] = assign_name
        if user_chat:
            body["user_chat"] = True
        if user_id is not None:
            body["user_id"] = user_id
        return self._http.request("/v1/memory/messages/batch", method="POST", body=body)

    def search(
        self,
        query: str,
        *,
        top_k: Optional[int] = None,
        conv_id: Optional[str] = None,
        since: Optional[str] = None,
        rerank: Optional[bool] = None,
        space: Optional[str] = None,
        folder: Optional[str] = None,
        explain: bool = False,
        include_search: bool = True,
        include_recent: bool = True,
        user_id: Optional[str] = None,
    ) -> dict[str, Any]:
        body: dict[str, Any] = {
            "query": query,
            "explain": explain,
            "include_search": include_search,
            "include_recent": include_recent,
        }
        if top_k is not None:
            body["top_k"] = top_k
        if conv_id is not None:
            body["conv_id"] = conv_id
        if since is not None:
            body["since"] = since
        if rerank is not None:
            body["rerank"] = rerank
        if space is not None:
            body["space"] = space
        if folder is not None:
            body["folder"] = folder
        if user_id is not None:
            body["user_id"] = user_id
        return self._http.request("/v1/memory/search", method="POST", body=body)

    def recall_index(
        self,
        query: str,
        *,
        top_k: Optional[int] = None,
        conv_id: Optional[str] = None,
        space: Optional[str] = None,
        folder: Optional[str] = None,
        cwd: Optional[str] = None,
        user_id: Optional[str] = None,
    ) -> dict[str, Any]:
        body: dict[str, Any] = {"query": query}
        if top_k is not None:
            body["top_k"] = top_k
        if conv_id is not None:
            body["conv_id"] = conv_id
        if space is not None:
            body["space"] = space
        if folder is not None:
            body["folder"] = folder
        if cwd is not None:
            body["cwd"] = cwd
        if user_id is not None:
            body["user_id"] = user_id
        return self._http.request("/v1/memory/recall/index", method="POST", body=body)

    def recall_get(
        self,
        refs: Sequence[Mapping[str, Any]],
        *,
        user_id: Optional[str] = None,
    ) -> dict[str, Any]:
        body: dict[str, Any] = {"refs": [dict(r) for r in refs]}
        if user_id is not None:
            body["user_id"] = user_id
        return self._http.request("/v1/memory/recall/get", method="POST", body=body)

    def recall_timeline(
        self,
        conv_id: str,
        idx: int,
        *,
        window: Optional[int] = None,
        user_id: Optional[str] = None,
    ) -> dict[str, Any]:
        body: dict[str, Any] = {"conv_id": conv_id, "idx": idx}
        if window is not None:
            body["window"] = window
        if user_id is not None:
            body["user_id"] = user_id
        return self._http.request("/v1/memory/recall/timeline", method="POST", body=body)

    def context(
        self,
        query: str,
        *,
        cwd: Optional[str] = None,
        project: Optional[str] = None,
        include: Optional[Sequence[str]] = None,
    ) -> dict[str, Any]:
        args: dict[str, Any] = {"query": query}
        if cwd is not None:
            args["cwd"] = cwd
        if project is not None:
            args["project"] = project
        if include is not None:
            args["include"] = list(include)
        return self.call_tool("context", args)

    def write_lesson(self, payload: Mapping[str, Any]) -> dict[str, Any]:
        return self._http.request("/v1/memory/lesson_write", method="POST", body=dict(payload))

    def list_tools(self, *, compact: bool = False) -> dict[str, Any]:
        query = {"compact": 1} if compact else None
        return self._http.request("/v1/memory/tools", query=query)

    def get_tool_schema(self, name: str) -> dict[str, Any]:
        return self._http.request(f"/v1/memory/tools/{urllib.parse.quote(name, safe='')}/schema")

    def call_tool(self, name: str, args: Optional[Mapping[str, Any]] = None) -> Any:
        return self._http.request(
            f"/v1/memory/tools/{urllib.parse.quote(name, safe='')}",
            method="POST",
            body=dict(args or {}),
        )

    def commit_scan(self, cwd: str) -> dict[str, Any]:
        return self._http.request("/v1/memory/guard/commit-scan", method="POST", body={"cwd": cwd})

    def audit_findings(
        self,
        *,
        project: Optional[str] = None,
        status: Optional[str] = None,
    ) -> dict[str, Any]:
        return self._http.request(
            "/v1/memory/audit/findings",
            query={"project": project, "status": status},
        )

    def resolve_audit_finding(self, finding_id: str, *, fixed: bool, note: str) -> dict[str, Any]:
        return self._http.request(
            f"/v1/memory/audit/findings/{urllib.parse.quote(finding_id, safe='')}/resolve",
            method="POST",
            body={"fixed": fixed, "note": note},
        )

    def session_entry(
        self,
        *,
        category: str,
        line: str,
        session_id: str,
        workspace: Optional[str] = None,
    ) -> dict[str, Any]:
        body: dict[str, Any] = {
            "category": category,
            "line": line,
            "session_id": session_id,
        }
        if workspace is not None:
            body["workspace"] = workspace
        return self._http.request("/v1/memory/session/entry", method="POST", body=body)

    def get_handoff(
        self,
        *,
        cwd: Optional[str] = None,
        project: Optional[str] = None,
    ) -> dict[str, Any]:
        return self._http.request("/v1/memory/handoff", query={"cwd": cwd, "project": project})
