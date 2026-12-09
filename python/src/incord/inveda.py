"""Thin Python HTTP client for Incord Inveda live data (embedded Watchman/Inmem or standalone server)."""

from __future__ import annotations

from typing import Any, Mapping, Optional, Sequence

from .http import HttpTransport


class InvedaClient:
    """Live markets, crypto, SEC EDGAR, 19 isolated news categories, docs, and URL extraction."""

    def __init__(
        self,
        *,
        mode: str = "embedded",
        base_url: Optional[str] = None,
        api_key: Optional[str] = None,
        bearer_token: Optional[str] = None,
        timeout: float = 30.0,
        max_retries: int = 2,
        headers: Optional[Mapping[str, str]] = None,
    ) -> None:
        if mode not in ("embedded", "standalone"):
            raise ValueError("mode must be 'embedded' or 'standalone'")
        self.mode = mode
        default_base = "http://127.0.0.1:9090" if mode == "standalone" else "http://127.0.0.1:9180"
        self._http = HttpTransport(
            base_url=base_url or default_base,
            api_key=api_key,
            bearer_token=bearer_token,
            timeout=timeout,
            max_retries=max_retries,
            headers=headers,
        )

    def health(self) -> dict[str, Any]:
        path = "/v1/health" if self.mode == "standalone" else "/v1/memory/health"
        return self._http.request(path)

    def categories(self) -> dict[str, Any]:
        path = "/v1/categories" if self.mode == "standalone" else "/v1/memory/research/categories"
        return self._http.request(path)

    def context(
        self,
        *,
        query: Optional[str] = None,
        category: Optional[str] = None,
        symbol: Optional[str] = None,
        symbols: Optional[Sequence[str]] = None,
        news_category: Optional[str] = None,
        window: Optional[str] = None,
        hours: Optional[int] = None,
        days: Optional[int] = None,
        limit: Optional[int] = None,
        per_section_limit: Optional[int] = None,
        budget_ms: Optional[int] = None,
    ) -> dict[str, Any]:
        body: dict[str, Any] = {}
        if query is not None:
            body["query"] = query
        if category is not None:
            body["category"] = category
        if symbol is not None:
            body["symbol"] = symbol
        if symbols is not None:
            body["symbols"] = list(symbols)
        if news_category is not None:
            body["news_category"] = news_category
        if window is not None:
            body["window"] = window
        if hours is not None:
            body["hours"] = hours
        if days is not None:
            body["days"] = days
        if limit is not None:
            body["limit"] = limit
        if per_section_limit is not None:
            body["per_section_limit"] = per_section_limit
        if budget_ms is not None:
            body["budget_ms"] = budget_ms
        path = "/v1/context" if self.mode == "standalone" else "/v1/memory/research/context"
        return self._http.request(path, method="POST", body=body)

    def research(
        self,
        query: str,
        *,
        source: Optional[str] = None,
        limit: Optional[int] = None,
        days: Optional[int] = None,
        window: Optional[str] = None,
        category: Optional[str] = None,
    ) -> dict[str, Any]:
        body: dict[str, Any] = {"query": query}
        if source is not None:
            body["source"] = source
        if limit is not None:
            body["limit"] = limit
        if days is not None:
            body["days"] = days
        if window is not None:
            body["window"] = window
        if category is not None:
            body["category"] = category
        path = "/v1/search" if self.mode == "standalone" else "/v1/memory/research"
        return self._http.request(path, method="POST", body=body)

    def _domain_search(self, domain: str, query: str, **kwargs: Any) -> dict[str, Any]:
        if self.mode == "standalone":
            body: dict[str, Any] = {"query": query, **{k: v for k, v in kwargs.items() if v is not None}}
            return self._http.request(f"/v1/search/{domain}", method="POST", body=body)
        return self.research(query, source=domain, **kwargs)

    def markets(self, query: str, *, limit: Optional[int] = None, window: Optional[str] = None) -> dict[str, Any]:
        return self._domain_search("markets", query, limit=limit, window=window)

    def crypto(self, query: str, *, limit: Optional[int] = None, window: Optional[str] = None) -> dict[str, Any]:
        return self._domain_search("crypto", query, limit=limit, window=window)

    def edgar(self, query: str, *, limit: Optional[int] = None, days: Optional[int] = None) -> dict[str, Any]:
        return self._domain_search("edgar", query, limit=limit, days=days)

    def news(
        self,
        query: str,
        *,
        category: Optional[str] = None,
        limit: Optional[int] = None,
        window: Optional[str] = None,
    ) -> dict[str, Any]:
        return self._domain_search("news", query, category=category, limit=limit, window=window)

    def docs(self, query: str, *, limit: Optional[int] = None) -> dict[str, Any]:
        return self._domain_search("docs", query, limit=limit)

    def extract(self, url: str) -> dict[str, Any]:
        return self._http.request("/v1/search/extract", method="POST", body={"url": url})
