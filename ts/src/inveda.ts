import { HttpTransport, type HttpClientOptions } from "./http.js";

export type InvedaMode = "embedded" | "standalone";

export interface InvedaClientOptions extends HttpClientOptions {
  /**
   * - `"embedded"` (default): routes through Watchman/Inmem `/v1/memory/research/*` on `:9180` or Cloud.
   * - `"standalone"`: routes directly to standalone Inveda server `/v1/*` on `:9090` or custom `baseUrl`.
   */
  mode?: InvedaMode;
}

export type InvedaContextCategory =
  | "auto"
  | "equity"
  | "crypto"
  | "macro"
  | "company"
  | "dev_docs"
  | "news_brief";

export interface InvedaContextRequest {
  query?: string;
  category?: InvedaContextCategory | string;
  symbol?: string;
  symbols?: string[];
  news_category?: string;
  window?: string;
  hours?: number;
  days?: number;
  limit?: number;
  per_section_limit?: number;
  budget_ms?: number;
}

export interface InvedaResearchRow {
  title: string;
  url: string;
  summary: string;
  date: string;
  source: string;
  image?: string;
  what?: string;
  why?: string;
  favicon?: string;
  metrics?: Record<string, unknown>;
}

export interface InvedaContextResponse {
  category: string;
  query: string;
  window?: string;
  sources_used: string[];
  elapsed_ms: number;
  sections: Record<string, InvedaResearchRow[]>;
  rows: InvedaResearchRow[];
  [key: string]: unknown;
}

export interface InvedaResearchRequest {
  query: string;
  source?: string;
  limit?: number;
  days?: number;
  window?: string;
  category?: string;
}

export interface InvedaExtractResponse {
  ok: boolean;
  source: string;
  url: string;
  title: string;
  chars: number;
  text: string;
  markdown: string;
  via: string;
  rows: InvedaResearchRow[];
  error?: string;
}

/**
 * Thin HTTP client for Incord Inveda live data (markets, crypto, SEC EDGAR, 19 isolated news
 * categories, official docs, and clean URL extraction) — zero core engine source.
 */
export class InvedaClient {
  readonly mode: InvedaMode;
  private readonly http: HttpTransport;

  constructor(options: InvedaClientOptions = {}) {
    this.mode = options.mode ?? "embedded";
    const defaultBase = this.mode === "standalone" ? "http://127.0.0.1:9090" : "http://127.0.0.1:9180";
    this.http = new HttpTransport({
      ...options,
      baseUrl: options.baseUrl ?? defaultBase,
    });
  }

  /** Liveness & supported live sources (`GET /v1/health` in standalone mode, `/v1/memory/health` in embedded mode). */
  health(): Promise<Record<string, unknown>> {
    const path = this.mode === "standalone" ? "/v1/health" : "/v1/memory/health";
    return this.http.request<Record<string, unknown>>(path);
  }

  /** Supported context categories, 19 isolated news categories, and timing windows. */
  categories(): Promise<Record<string, unknown>> {
    const path = this.mode === "standalone" ? "/v1/categories" : "/v1/memory/research/categories";
    return this.http.request<Record<string, unknown>>(path);
  }

  /** One-call full-picture live context bundle across markets, crypto, filings, docs, and news. */
  context(req: InvedaContextRequest): Promise<InvedaContextResponse> {
    const path = this.mode === "standalone" ? "/v1/context" : "/v1/memory/research/context";
    return this.http.request<InvedaContextResponse>(path, { method: "POST", body: req });
  }

  /** General live research query (`POST /v1/memory/research` in embedded mode, `POST /v1/search` in standalone). */
  research(req: InvedaResearchRequest): Promise<Record<string, unknown>> {
    const path = this.mode === "standalone" ? "/v1/search" : "/v1/memory/research";
    return this.http.request<Record<string, unknown>>(path, { method: "POST", body: req });
  }

  /** Live equities / forex / commodities / indices lookup. */
  markets(req: Omit<InvedaResearchRequest, "source">): Promise<Record<string, unknown>> {
    if (this.mode === "standalone") {
      return this.http.request<Record<string, unknown>>("/v1/search/markets", { method: "POST", body: req });
    }
    return this.research({ ...req, source: "markets" });
  }

  /** Live crypto markets & on-chain data lookup. */
  crypto(req: Omit<InvedaResearchRequest, "source">): Promise<Record<string, unknown>> {
    if (this.mode === "standalone") {
      return this.http.request<Record<string, unknown>>("/v1/search/crypto", { method: "POST", body: req });
    }
    return this.research({ ...req, source: "crypto" });
  }

  /** Live SEC EDGAR filings lookup. */
  edgar(req: Omit<InvedaResearchRequest, "source">): Promise<Record<string, unknown>> {
    if (this.mode === "standalone") {
      return this.http.request<Record<string, unknown>>("/v1/search/edgar", { method: "POST", body: req });
    }
    return this.research({ ...req, source: "edgar" });
  }

  /** Live news across 19 strictly isolated categories. */
  news(req: Omit<InvedaResearchRequest, "source">): Promise<Record<string, unknown>> {
    if (this.mode === "standalone") {
      return this.http.request<Record<string, unknown>>("/v1/search/news", { method: "POST", body: req });
    }
    return this.research({ ...req, source: "news" });
  }

  /** Live official documentation search. */
  docs(req: Omit<InvedaResearchRequest, "source">): Promise<Record<string, unknown>> {
    if (this.mode === "standalone") {
      return this.http.request<Record<string, unknown>>("/v1/search/docs", { method: "POST", body: req });
    }
    return this.research({ ...req, source: "docs" });
  }

  /** Clean markdown/text extraction from a public URL (`POST /v1/search/extract`, standalone Inveda mode). */
  extract(url: string): Promise<InvedaExtractResponse> {
    return this.http.request<InvedaExtractResponse>("/v1/search/extract", {
      method: "POST",
      body: { url },
    });
  }
}
