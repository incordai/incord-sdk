"""Thin Python HTTP client for Incord Inagent (autonomous personal & company agent runtime)."""

from __future__ import annotations

import urllib.parse
from typing import Any, Mapping, Optional

from .http import HttpTransport


class InagentClient:
    """Speaks only the public Inagent HTTP wire contract (default http://127.0.0.1:9186) — zero core source."""

    def __init__(
        self,
        base_url: str = "http://127.0.0.1:9186",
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
        return self._http.request("/health")

    def classify(self, payload: Mapping[str, Any]) -> dict[str, Any]:
        return self._http.request("/v1/personal/classify", method="POST", body=dict(payload))

    def live_context(self) -> dict[str, Any]:
        return self._http.request("/v1/personal/context/live")

    def feed(self, *, limit: Optional[int] = None) -> dict[str, Any]:
        return self._http.request("/v1/personal/feed", query={"limit": limit})

    def undo_action(self, action_id: str) -> dict[str, Any]:
        return self._http.request(
            f"/v1/personal/actions/{urllib.parse.quote(action_id, safe='')}/undo",
            method="POST",
            body={},
        )

    def approvals(self) -> dict[str, Any]:
        return self._http.request("/v1/personal/approvals")

    def decide_approval(self, approval_id: str, decision: Mapping[str, Any]) -> dict[str, Any]:
        return self._http.request(
            f"/v1/personal/approvals/{urllib.parse.quote(approval_id, safe='')}/decide",
            method="POST",
            body=dict(decision),
        )

    def connectors_status(self) -> dict[str, Any]:
        return self._http.request("/v1/personal/connectors/live/status")

    def connector_permissions(self) -> dict[str, Any]:
        return self._http.request("/v1/personal/connectors/permissions")

    def dispatch(
        self,
        payload: Mapping[str, Any],
        *,
        idempotency_key: Optional[str] = None,
    ) -> dict[str, Any]:
        return self._http.request(
            "/v1/personal/connectors/dispatch",
            method="POST",
            body=dict(payload),
            idempotency_key=idempotency_key,
        )

    def outbound_queue(self) -> dict[str, Any]:
        return self._http.request("/v1/personal/outbound/queue")

    def scheduler_status(self) -> dict[str, Any]:
        return self._http.request("/v1/personal/scheduler/status")

    def trigger_scheduler(self, payload: Optional[Mapping[str, Any]] = None) -> dict[str, Any]:
        return self._http.request(
            "/v1/personal/scheduler/trigger",
            method="POST",
            body=dict(payload or {}),
        )

    def daily_briefing(self, payload: Optional[Mapping[str, Any]] = None) -> dict[str, Any]:
        return self._http.request(
            "/v1/personal/briefing/daily",
            method="POST",
            body=dict(payload or {}),
        )

    def research(self, payload: Mapping[str, Any]) -> dict[str, Any]:
        return self._http.request("/v1/personal/research", method="POST", body=dict(payload))

    def draft_social(self, payload: Mapping[str, Any]) -> dict[str, Any]:
        return self._http.request("/v1/personal/draft/social", method="POST", body=dict(payload))

    def social_schedule(self) -> dict[str, Any]:
        return self._http.request("/v1/personal/social/schedule")

    def create_social_schedule(self, payload: Mapping[str, Any]) -> dict[str, Any]:
        return self._http.request("/v1/personal/social/schedule", method="POST", body=dict(payload))

    def cancel_social_schedule(self, schedule_id: str) -> dict[str, Any]:
        return self._http.request(
            f"/v1/personal/social/schedule/{urllib.parse.quote(schedule_id, safe='')}",
            method="DELETE",
        )

    def calendar_free_busy(self, payload: Mapping[str, Any]) -> dict[str, Any]:
        return self._http.request("/v1/personal/calendar/free-busy", method="POST", body=dict(payload))

    def calendar_book(self, payload: Mapping[str, Any]) -> dict[str, Any]:
        return self._http.request("/v1/personal/calendar/book", method="POST", body=dict(payload))

    def whatsapp_status(self) -> dict[str, Any]:
        return self._http.request("/v1/personal/whatsapp/status")
