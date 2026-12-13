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

    def save_handoff(
        self,
        *,
        cwd: str,
        text: str,
        session_id: Optional[str] = None,
    ) -> dict[str, Any]:
        body: dict[str, Any] = {"cwd": cwd, "text": text}
        if session_id is not None:
            body["session_id"] = session_id
        return self._http.request("/v1/memory/handoff", method="POST", body=body)

    def get_enforcement(self) -> dict[str, Any]:
        return self._http.request("/v1/memory/enforcement")

    def set_owner_approval(self, enabled: bool) -> dict[str, Any]:
        return self._http.request(
            "/v1/memory/enforcement",
            method="POST",
            body={"owner_approval_off": not enabled},
        )

    def set_guard_escalation_limits(
        self,
        *,
        repeat_block_limit: Optional[int] = None,
        max_revise_rounds: Optional[int] = None,
    ) -> dict[str, Any]:
        body: dict[str, Any] = {}
        if repeat_block_limit is not None:
            body["repeat_block_limit"] = int(repeat_block_limit)
        if max_revise_rounds is not None:
            body["max_revise_rounds"] = int(max_revise_rounds)
        return self._http.request("/v1/memory/enforcement", method="POST", body=body)

    def get_heartbeat_timeout(self) -> dict[str, Any]:
        return self._http.request("/v1/memory/settings/heartbeat-timeout")

    def set_heartbeat_timeout(
        self,
        *,
        idle_timeout_secs: int,
        extend_secs: int = 120,
        retries: int = 2,
        fallback_model: Optional[str] = None,
    ) -> dict[str, Any]:
        body: dict[str, Any] = {
            "idle_timeout_secs": int(idle_timeout_secs),
            "extend_secs": int(extend_secs),
            "retries": int(retries),
        }
        if fallback_model is not None:
            body["fallback_model"] = fallback_model
        return self._http.request("/v1/memory/settings/heartbeat-timeout", method="POST", body=body)

    def orch_list(self, *, cwd: Optional[str] = None) -> dict[str, Any]:
        return self._http.request("/v1/orch/runs", query={"cwd": cwd} if cwd else None)

    def orch_status(self, run_id: str, *, cwd: Optional[str] = None) -> dict[str, Any]:
        return self._http.request(
            f"/v1/orch/runs/{urllib.parse.quote(run_id, safe='')}",
            query={"cwd": cwd} if cwd else None,
        )

    def link_status(self) -> dict[str, Any]:
        """Return Owner Mobile App relay link state (`GET /v1/link/status`)."""
        return self._http.request("/v1/link/status")

    def link_devices(self) -> dict[str, Any]:
        """List paired Owner Mobile App devices (`GET /v1/link/devices`)."""
        return self._http.request("/v1/link/devices")

    def link_pair_start(self) -> dict[str, Any]:
        """Mint a pairing code & QR URL for the Owner Mobile App (`POST /v1/link/pair/start`)."""
        return self._http.request("/v1/link/pair/start", method="POST")

    def link_revoke_device(self, device_id: str) -> dict[str, Any]:
        """Revoke a paired Owner Mobile App device (`DELETE /v1/link/devices/{id}`)."""
        return self._http.request(
            f"/v1/link/devices/{urllib.parse.quote(device_id, safe='')}",
            method="DELETE",
        )

    def agent_peers(self, *, cwd: Optional[str] = None) -> dict[str, Any]:
        """List live peer agent sessions in the same project (`GET /v1/agents/peers`)."""
        return self._http.request("/v1/agents/peers", query={"cwd": cwd} if cwd else None)

    def agent_message(
        self,
        *,
        to: str,
        text: str,
        cwd: Optional[str] = None,
        from_session: Optional[str] = None,
    ) -> dict[str, Any]:
        """Send a JSON peer notice to another live agent or `'all'` (`POST /v1/agents/message`)."""
        body: dict[str, Any] = {"to": to, "text": text}
        if cwd is not None:
            body["cwd"] = cwd
        if from_session is not None:
            body["from"] = from_session
        return self._http.request("/v1/agents/message", method="POST", body=body)

    def agent_live(self) -> dict[str, Any]:
        """Read the live terminal agent activity feed (`GET /v1/agents/live`)."""
        return self._http.request("/v1/agents/live")

    def post_agent_live(
        self,
        *,
        session: str,
        kind: str,
        text: str,
        cwd: Optional[str] = None,
    ) -> dict[str, Any]:
        """Post a terminal agent activity event (`POST /v1/agents/live`)."""
        body: dict[str, Any] = {"session": session, "kind": kind, "text": text}
        if cwd is not None:
            body["cwd"] = cwd
        return self._http.request("/v1/agents/live", method="POST", body=body)

    def proxy_authority(self, project: str) -> dict[str, Any]:
        """Get unified 0..=3 Owner Proxy authority level (`GET /v1/owner/proxy/authority`)."""
        return self._http.request("/v1/owner/proxy/authority", query={"project": project})

    def set_proxy_authority(self, project: str, level: int) -> dict[str, Any]:
        """Set unified 0..=3 Owner Proxy authority level (`POST /v1/owner/proxy/authority`)."""
        return self._http.request(
            "/v1/owner/proxy/authority",
            method="POST",
            body={"project": project, "level": int(level)},
        )

    def orch_plan_context(self, *, cwd: str, request: str) -> dict[str, Any]:
        """Fetch orchestrator planning context for a project (`POST /v1/orch/plan/context`)."""
        return self._http.request(
            "/v1/orch/plan/context",
            method="POST",
            body={"cwd": cwd, "request": request},
        )

    def orch_propose(self, payload: Mapping[str, Any]) -> dict[str, Any]:
        """Create a multi-worker orchestration proposal card (`POST /v1/orch/proposals`)."""
        return self._http.request("/v1/orch/proposals", method="POST", body=dict(payload))

    def orch_approve_proposal(self, proposal_id: str, payload: Mapping[str, Any]) -> dict[str, Any]:
        """Approve a proposal and start its orchestrator run (`POST /v1/orch/proposals/{id}/approve`)."""
        return self._http.request(
            f"/v1/orch/proposals/{urllib.parse.quote(proposal_id, safe='')}/approve",
            method="POST",
            body=dict(payload),
        )

    def orch_pause(self, run_id: str, *, cwd: str, reason: str = "Paused by owner") -> dict[str, Any]:
        """Pause a running orchestrator run (`POST /v1/orch/runs/{id}/pause`)."""
        return self._http.request(
            f"/v1/orch/runs/{urllib.parse.quote(run_id, safe='')}/pause",
            method="POST",
            body={"cwd": cwd, "reason": reason},
        )

    def orch_resume(self, run_id: str, payload: Mapping[str, Any]) -> dict[str, Any]:
        """Resume a paused orchestrator run (`POST /v1/orch/runs/{id}/resume`)."""
        return self._http.request(
            f"/v1/orch/runs/{urllib.parse.quote(run_id, safe='')}/resume",
            method="POST",
            body=dict(payload),
        )

    def orch_stop(self, run_id: str, *, cwd: str) -> dict[str, Any]:
        """Stop an orchestrator run (`POST /v1/orch/runs/{id}/stop`)."""
        return self._http.request(
            f"/v1/orch/runs/{urllib.parse.quote(run_id, safe='')}/stop",
            method="POST",
            body={"cwd": cwd},
        )

    def orch_models(self) -> dict[str, Any]:
        """Return the live orchestrator model pricing table (`GET /v1/orch/models`)."""
        return self._http.request("/v1/orch/models")

    def intake_pack(
        self,
        *,
        prompt: str,
        session_id: Optional[str] = None,
        cwd: Optional[str] = None,
        harness: Optional[str] = None,
        touched_files: Optional[Sequence[str]] = None,
    ) -> dict[str, Any]:
        """Run the 5-route Haru coding intake layer with rolling RAM state (`POST /v1/memory/intake/pack`)."""
        body: dict[str, Any] = {"prompt": prompt}
        if session_id is not None:
            body["session_id"] = session_id
        if cwd is not None:
            body["cwd"] = cwd
        if harness is not None:
            body["harness"] = harness
        if touched_files is not None:
            body["touched_files"] = list(touched_files)
        return self._http.request("/v1/memory/intake/pack", method="POST", body=body)

    def intake_state(
        self,
        *,
        session_id: Optional[str] = None,
        cwd: Optional[str] = None,
        topic: Optional[str] = None,
        compact_state: Optional[str] = None,
        touched_files: Optional[Sequence[str]] = None,
        clear: bool = False,
    ) -> dict[str, Any]:
        """Update or clear a session's rolling last-compact Station RAM Memory (`POST /v1/memory/intake/state`)."""
        body: dict[str, Any] = {}
        if session_id is not None:
            body["session_id"] = session_id
        if cwd is not None:
            body["cwd"] = cwd
        if topic is not None:
            body["topic"] = topic
        if compact_state is not None:
            body["compact_state"] = compact_state
        if touched_files is not None:
            body["touched_files"] = list(touched_files)
        if clear:
            body["clear"] = True
        return self._http.request("/v1/memory/intake/state", method="POST", body=body)

    def get_intake_states(
        self,
        *,
        session_id: Optional[str] = None,
        cwd: Optional[str] = None,
    ) -> dict[str, Any]:
        """Read shared rolling Station RAM Memory across active stations (`GET /v1/memory/intake/state`)."""
        params: dict[str, str] = {}
        if session_id:
            params["session_id"] = session_id
        if cwd:
            params["cwd"] = cwd
        qs = f"?{urllib.parse.urlencode(params)}" if params else ""
        return self._http.request(f"/v1/memory/intake/state{qs}")

    def intake_busy_route(
        self,
        *,
        prompt: str,
        session_id: Optional[str] = None,
        cwd: Optional[str] = None,
        active_orchestrator: bool = False,
    ) -> dict[str, Any]:
        """Smart Auto via Haru: classify a mid-turn follow-up as `steer` vs `queue` (`POST /v1/memory/intake/busy_route`)."""
        body: dict[str, Any] = {"prompt": prompt, "active_orchestrator": active_orchestrator}
        if session_id is not None:
            body["session_id"] = session_id
        if cwd is not None:
            body["cwd"] = cwd
        return self._http.request("/v1/memory/intake/busy_route", method="POST", body=body)

    def query_ai_kb(
        self,
        *,
        query: str,
        domain: Optional[str] = None,
        limit: Optional[int] = None,
    ) -> dict[str, Any]:
        """Query the cross-database AI Knowledge Base (business, finance, health, psychology, coaching, jokes) (`POST /v1/memory/dna/ai/kb/query`)."""
        body: dict[str, Any] = {"query": query}
        if domain is not None:
            body["domain"] = domain
        if limit is not None:
            body["limit"] = int(limit)
        return self._http.request("/v1/memory/dna/ai/kb/query", method="POST", body=body)
