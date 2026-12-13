import { HttpTransport, type HttpClientOptions } from "./http.js";

export type InmemClientOptions = HttpClientOptions;

export interface HealthResponse {
  ok: boolean;
  service: string;
  version: string;
  exe_sha256?: string;
  tenant_count: number;
  embedded: boolean;
  accelerator_fallback: string | null;
  reranker: Record<string, unknown> | null;
  models: Array<Record<string, unknown>>;
  memory: {
    working_set_bytes: number | null;
    private_bytes: number | null;
    embedder_token_table_bytes: number;
    vector_index_heap_bytes: number;
  };
  stores: Array<Record<string, unknown>>;
  stores_alerts: number;
  longest_read_ms: number;
  longest_write_ms: number;
  [key: string]: unknown;
}

export interface IngestMessageRequest {
  role: "user" | "assistant" | "system" | string;
  content: string;
  conv_id?: string;
  timestamp?: number;
  client_msg_id?: string;
  /** Project id, name, or folder inside it (when `cwd` is omitted). */
  space?: string;
  /** Working directory path used to route the turn to the matching project. */
  cwd?: string;
  /** Route to user chat instead of project memory (mutually exclusive with `cwd`/`space`). */
  user_chat?: boolean;
  /** Optional explicit user id (omit for local single-user default). */
  user_id?: string;
}

export interface IngestMessageResponse {
  msg_id: string;
  conv_id: string;
  idx: number;
  timestamp: number;
  embedded: boolean;
  redacted: boolean;
  stored: boolean;
  refused?: string;
  project?: string;
  user_chat?: string;
}

export interface BatchMessageItem {
  role: string;
  content: string;
  client_msg_id?: string;
  timestamp?: number;
  owner?: boolean;
}

export interface BatchIngestRequest {
  messages: BatchMessageItem[];
  conv_id?: string;
  space?: string;
  cwd?: string;
  assign_name?: string;
  user_chat?: boolean;
  user_id?: string;
}

export interface SearchRequest {
  query: string;
  top_k?: number;
  conv_id?: string;
  since?: string;
  rerank?: boolean;
  space?: string;
  folder?: string;
  explain?: boolean;
  include_search?: boolean;
  include_recent?: boolean;
  user_id?: string;
}

export interface SearchMatch {
  msg_id: string;
  conv_id: string;
  idx: number;
  role: string;
  content: string;
  timestamp: number;
  score: number;
  space_id?: string;
  scope_id?: string;
  scope_kind?: string;
  scope_name?: string;
  evidence?: string;
  create_safety?: string;
  explain?: Record<string, unknown>;
  topic_ids?: string[];
}

export interface MemoryBundleResponse {
  matches: SearchMatch[];
  neighbors: Array<{ node_id: string; kind: number; title: string }>;
  recent_conversations: Array<{
    conv_id: string;
    created_at: number;
    updated_at: number;
    message_count: number;
    title: string | null;
  }>;
  timeline: Array<{ day_bucket: number; node_count: number }>;
  warnings?: string[];
  topics?: Array<Record<string, unknown>>;
  code?: Array<Record<string, unknown>>;
}

export interface RecallIndexRequest {
  query: string;
  top_k?: number;
  conv_id?: string;
  space?: string;
  folder?: string;
  cwd?: string;
  user_id?: string;
}

export interface RecallIndexHit {
  msg_id: string;
  conv_id: string;
  idx: number;
  role: string;
  preview: string;
  timestamp: number;
  score: number;
  scope_id?: string;
  scope_kind?: string;
  scope_name?: string;
  evidence?: string;
  topic_ids?: string[];
}

export interface RecallIndexResponse {
  hits: RecallIndexHit[];
  topics?: Array<Record<string, unknown>>;
}

export interface RecallRef {
  conv_id: string;
  idx: number;
}

export interface FullMessage {
  conv_id: string;
  idx: number;
  role: string;
  content: string;
  timestamp: number;
}

export interface RecallTimelineRequest {
  conv_id: string;
  idx: number;
  window?: number;
  user_id?: string;
}

export interface LessonWriteRequest {
  kind?: "rule" | "fact" | "decision" | "preference" | "pitfall" | string;
  text: string;
  project?: string;
  cwd?: string;
  replaces?: string;
  tags?: string[];
  [key: string]: unknown;
}

export interface CommitScanResponse {
  files: string[];
  found: Array<{ file: string; line: number }>;
  staged: Array<{ path: string; blob: string }>;
  boundary_leaks?: Array<Record<string, unknown>>;
}

export interface SessionEntryRequest {
  category: "state" | "pending" | "decision";
  line: string;
  session_id: string;
  workspace?: string;
}

export interface ToolSummary {
  name: string;
  description: string;
  inputSchema?: Record<string, unknown>;
}

/**
 * Thin HTTP client for Incord Inmem (local Watchman engine or Incord Cloud).
 * Contains zero engine source code — speaks only the public `/v1/memory/*` REST wire contract.
 */
export class InmemClient {
  private readonly http: HttpTransport;

  constructor(options: InmemClientOptions = {}) {
    this.http = new HttpTransport(options);
  }

  /** Liveness, GPU/CPU model placement, and store health (`GET /v1/memory/health`). */
  health(): Promise<HealthResponse> {
    return this.http.request<HealthResponse>("/v1/memory/health");
  }

  /** Ingest one message turn into project memory (`POST /v1/memory/messages`). */
  ingest(req: IngestMessageRequest): Promise<IngestMessageResponse> {
    return this.http.request<IngestMessageResponse>("/v1/memory/messages", {
      method: "POST",
      body: req,
    });
  }

  /** Bulk-ingest turns of one conversation (`POST /v1/memory/messages/batch`). */
  ingestBatch(req: BatchIngestRequest): Promise<Record<string, unknown>> {
    return this.http.request<Record<string, unknown>>("/v1/memory/messages/batch", {
      method: "POST",
      body: req,
    });
  }

  /** Hybrid vector + keyword + reranked search bundle (`POST /v1/memory/search`). */
  search(req: SearchRequest): Promise<MemoryBundleResponse> {
    return this.http.request<MemoryBundleResponse>("/v1/memory/search", {
      method: "POST",
      body: req,
    });
  }

  /** Stage-1 low-token progressive recall index (`POST /v1/memory/recall/index`). */
  recallIndex(req: RecallIndexRequest): Promise<RecallIndexResponse> {
    return this.http.request<RecallIndexResponse>("/v1/memory/recall/index", {
      method: "POST",
      body: req,
    });
  }

  /** Stage-2 full-content fetch for specific `(conv_id, idx)` refs (`POST /v1/memory/recall/get`). */
  recallGet(refs: RecallRef[], options?: { user_id?: string }): Promise<{ messages: FullMessage[] }> {
    const body: Record<string, unknown> = { refs };
    if (options?.user_id) body.user_id = options.user_id;
    return this.http.request<{ messages: FullMessage[] }>("/v1/memory/recall/get", {
      method: "POST",
      body,
    });
  }

  /** Chronological turns around a recall hit (`POST /v1/memory/recall/timeline`). */
  recallTimeline(req: RecallTimelineRequest): Promise<Record<string, unknown>> {
    return this.http.request<Record<string, unknown>>("/v1/memory/recall/timeline", {
      method: "POST",
      body: req,
    });
  }

  /** One-call task context bundle via REST tool dispatch (`POST /v1/memory/tools/context`). */
  context(args: { query: string; cwd?: string; project?: string; include?: string[] }): Promise<Record<string, unknown>> {
    return this.callTool("context", args);
  }

  /** Persist a durable lesson, decision, or rule (`POST /v1/memory/lesson_write`). */
  writeLesson(req: LessonWriteRequest): Promise<Record<string, unknown>> {
    return this.http.request<Record<string, unknown>>("/v1/memory/lesson_write", {
      method: "POST",
      body: req,
    });
  }

  /** Zero-MCP tool catalogue (`GET /v1/memory/tools?compact=1`). */
  listTools(options?: { compact?: boolean }): Promise<{ tools: ToolSummary[] }> {
    return this.http.request<{ tools: ToolSummary[] }>("/v1/memory/tools", {
      query: options?.compact ? { compact: 1 } : undefined,
    });
  }

  /** Lazy JSON schema lookup for a single tool (`GET /v1/memory/tools/{name}/schema`). */
  getToolSchema(name: string): Promise<ToolSummary> {
    return this.http.request<ToolSummary>(`/v1/memory/tools/${encodeURIComponent(name)}/schema`);
  }

  /** Invoke any Inmem tool over plain REST (`POST /v1/memory/tools/{name}`). */
  callTool<T = Record<string, unknown>>(name: string, args: Record<string, unknown> = {}): Promise<T> {
    return this.http.request<T>(`/v1/memory/tools/${encodeURIComponent(name)}`, {
      method: "POST",
      body: args,
    });
  }

  /** Run deterministic secret & private-boundary scan on staged files (`POST /v1/memory/guard/commit-scan`). */
  commitScan(cwd: string): Promise<CommitScanResponse> {
    return this.http.request<CommitScanResponse>("/v1/memory/guard/commit-scan", {
      method: "POST",
      body: { cwd },
    });
  }

  /** Fetch open background auditor findings (`GET /v1/memory/audit/findings`). */
  auditFindings(query?: { project?: string; status?: string }): Promise<Record<string, unknown>> {
    return this.http.request<Record<string, unknown>>("/v1/memory/audit/findings", { query });
  }

  /** Resolve or dismiss a specific audit finding (`POST /v1/memory/audit/findings/{id}/resolve`). */
  resolveAuditFinding(
    id: string,
    payload: { fixed: boolean; note: string },
  ): Promise<Record<string, unknown>> {
    return this.http.request<Record<string, unknown>>(
      `/v1/memory/audit/findings/${encodeURIComponent(id)}/resolve`,
      { method: "POST", body: payload },
    );
  }

  /** Record a live session state/pending/decision line (`POST /v1/memory/session/entry`). */
  sessionEntry(req: SessionEntryRequest): Promise<Record<string, unknown>> {
    return this.http.request<Record<string, unknown>>("/v1/memory/session/entry", {
      method: "POST",
      body: req,
    });
  }

  /** Read the current project handoff (`GET /v1/memory/handoff`). */
  getHandoff(query?: { cwd?: string; project?: string }): Promise<Record<string, unknown>> {
    return this.http.request<Record<string, unknown>>("/v1/memory/handoff", { query });
  }

  /** Save a project session handoff (`POST /v1/memory/handoff`). */
  saveHandoff(req: { cwd: string; text: string; session_id?: string }): Promise<Record<string, unknown>> {
    return this.http.request<Record<string, unknown>>("/v1/memory/handoff", {
      method: "POST",
      body: req,
    });
  }

  /** Read guard enforcement state including `owner_approval_off` (`GET /v1/memory/enforcement`). */
  getEnforcement(): Promise<Record<string, unknown>> {
    return this.http.request<Record<string, unknown>>("/v1/memory/enforcement");
  }

  /** Toggle interactive owner approval popups (`POST /v1/memory/enforcement`). */
  setOwnerApproval(enabled: boolean): Promise<Record<string, unknown>> {
    return this.http.request<Record<string, unknown>>("/v1/memory/enforcement", {
      method: "POST",
      body: { owner_approval_off: !enabled },
    });
  }

  /** Read activity-heartbeat stall timeout settings (`GET /v1/memory/settings/heartbeat-timeout`). */
  getHeartbeatTimeout(): Promise<Record<string, unknown>> {
    return this.http.request<Record<string, unknown>>("/v1/memory/settings/heartbeat-timeout");
  }

  /** Update activity-heartbeat stall timeout settings (`POST /v1/memory/settings/heartbeat-timeout`). */
  setHeartbeatTimeout(req: {
    idle_timeout_secs: number;
    extend_secs?: number;
    retries?: number;
    fallback_model?: string;
  }): Promise<Record<string, unknown>> {
    return this.http.request<Record<string, unknown>>("/v1/memory/settings/heartbeat-timeout", {
      method: "POST",
      body: req,
    });
  }

  /** List orchestration runs for a project (`GET /v1/orch/runs`). */
  orchList(query?: { cwd?: string }): Promise<Record<string, unknown>> {
    return this.http.request<Record<string, unknown>>("/v1/orch/runs", { query });
  }

  /** Fetch status of one orchestration run (`GET /v1/orch/runs/{id}`). */
  orchStatus(runId: string, query?: { cwd?: string }): Promise<Record<string, unknown>> {
    return this.http.request<Record<string, unknown>>(
      `/v1/orch/runs/${encodeURIComponent(runId)}`,
      { query },
    );
  }

  /** Set Guard repeat-block and Proxy revise-round escalation limits (`POST /v1/memory/enforcement`). */
  setGuardEscalationLimits(req: {
    repeat_block_limit?: number;
    max_revise_rounds?: number;
  }): Promise<Record<string, unknown>> {
    return this.http.request<Record<string, unknown>>("/v1/memory/enforcement", {
      method: "POST",
      body: req,
    });
  }

  /** Return Owner Mobile App relay link state (`GET /v1/link/status`). */
  linkStatus(): Promise<Record<string, unknown>> {
    return this.http.request<Record<string, unknown>>("/v1/link/status");
  }

  /** List paired Owner Mobile App devices (`GET /v1/link/devices`). */
  linkDevices(): Promise<Record<string, unknown>> {
    return this.http.request<Record<string, unknown>>("/v1/link/devices");
  }

  /** Mint a pairing code & QR URL for the Owner Mobile App (`POST /v1/link/pair/start`). */
  linkPairStart(): Promise<Record<string, unknown>> {
    return this.http.request<Record<string, unknown>>("/v1/link/pair/start", {
      method: "POST",
    });
  }

  /** Revoke a paired Owner Mobile App device (`DELETE /v1/link/devices/{id}`). */
  linkRevokeDevice(deviceId: string): Promise<Record<string, unknown>> {
    return this.http.request<Record<string, unknown>>(
      `/v1/link/devices/${encodeURIComponent(deviceId)}`,
      { method: "DELETE" },
    );
  }

  /** List live peer agent sessions in the same project (`GET /v1/agents/peers`). */
  agentPeers(query?: { cwd?: string }): Promise<Record<string, unknown>> {
    return this.http.request<Record<string, unknown>>("/v1/agents/peers", { query });
  }

  /** Send a JSON peer notice to another live agent or `"all"` (`POST /v1/agents/message`). */
  agentMessage(req: {
    to: string;
    text: string;
    cwd?: string;
    from?: string;
  }): Promise<Record<string, unknown>> {
    return this.http.request<Record<string, unknown>>("/v1/agents/message", {
      method: "POST",
      body: req,
    });
  }

  /** Read the live terminal agent activity feed (`GET /v1/agents/live`). */
  agentLive(): Promise<Record<string, unknown>> {
    return this.http.request<Record<string, unknown>>("/v1/agents/live");
  }

  /** Post a terminal agent activity event (`POST /v1/agents/live`). */
  postAgentLive(req: {
    session: string;
    kind: string;
    text: string;
    cwd?: string;
  }): Promise<Record<string, unknown>> {
    return this.http.request<Record<string, unknown>>("/v1/agents/live", {
      method: "POST",
      body: req,
    });
  }

  /** Get unified 0..=3 Owner Proxy authority level (`GET /v1/owner/proxy/authority`). */
  proxyAuthority(project: string): Promise<Record<string, unknown>> {
    return this.http.request<Record<string, unknown>>("/v1/owner/proxy/authority", {
      query: { project },
    });
  }

  /** Set unified 0..=3 Owner Proxy authority level (`POST /v1/owner/proxy/authority`). */
  setProxyAuthority(project: string, level: number): Promise<Record<string, unknown>> {
    return this.http.request<Record<string, unknown>>("/v1/owner/proxy/authority", {
      method: "POST",
      body: { project, level },
    });
  }

  /** Fetch orchestrator planning context for a project (`POST /v1/orch/plan/context`). */
  orchPlanContext(req: { cwd: string; request: string }): Promise<Record<string, unknown>> {
    return this.http.request<Record<string, unknown>>("/v1/orch/plan/context", {
      method: "POST",
      body: req,
    });
  }

  /** Create a multi-worker orchestration proposal card (`POST /v1/orch/proposals`). */
  orchPropose(payload: Record<string, unknown>): Promise<Record<string, unknown>> {
    return this.http.request<Record<string, unknown>>("/v1/orch/proposals", {
      method: "POST",
      body: payload,
    });
  }

  /** Approve a proposal and start its orchestrator run (`POST /v1/orch/proposals/{id}/approve`). */
  orchApproveProposal(proposalId: string, payload: Record<string, unknown>): Promise<Record<string, unknown>> {
    return this.http.request<Record<string, unknown>>(
      `/v1/orch/proposals/${encodeURIComponent(proposalId)}/approve`,
      { method: "POST", body: payload },
    );
  }

  /** Pause a running orchestrator run (`POST /v1/orch/runs/{id}/pause`). */
  orchPause(runId: string, req: { cwd: string; reason?: string }): Promise<Record<string, unknown>> {
    return this.http.request<Record<string, unknown>>(
      `/v1/orch/runs/${encodeURIComponent(runId)}/pause`,
      { method: "POST", body: { cwd: req.cwd, reason: req.reason ?? "Paused by owner" } },
    );
  }

  /** Resume a paused orchestrator run (`POST /v1/orch/runs/{id}/resume`). */
  orchResume(runId: string, payload: Record<string, unknown>): Promise<Record<string, unknown>> {
    return this.http.request<Record<string, unknown>>(
      `/v1/orch/runs/${encodeURIComponent(runId)}/resume`,
      { method: "POST", body: payload },
    );
  }

  /** Stop an orchestrator run (`POST /v1/orch/runs/{id}/stop`). */
  orchStop(runId: string, req: { cwd: string }): Promise<Record<string, unknown>> {
    return this.http.request<Record<string, unknown>>(
      `/v1/orch/runs/${encodeURIComponent(runId)}/stop`,
      { method: "POST", body: req },
    );
  }

  /** Return the live orchestrator model pricing table (`GET /v1/orch/models`). */
  orchModels(): Promise<Record<string, unknown>> {
    return this.http.request<Record<string, unknown>>("/v1/orch/models");
  }

  /** Run the 5-route Haru coding intake layer with rolling RAM state (`POST /v1/memory/intake/pack`). */
  intakePack(req: {
    session_id?: string;
    cwd?: string;
    prompt: string;
    harness?: string;
    touched_files?: string[];
  }): Promise<Record<string, unknown>> {
    return this.http.request<Record<string, unknown>>("/v1/memory/intake/pack", {
      method: "POST",
      body: req,
    });
  }

  /** Update or clear a session's rolling last-compact Station RAM Memory (`POST /v1/memory/intake/state`). */
  intakeState(req: {
    session_id?: string;
    cwd?: string;
    topic?: string;
    compact_state?: string;
    touched_files?: string[];
    clear?: boolean;
  }): Promise<Record<string, unknown>> {
    return this.http.request<Record<string, unknown>>("/v1/memory/intake/state", {
      method: "POST",
      body: req,
    });
  }

  /** Read shared rolling Station RAM Memory across active coding stations (`GET /v1/memory/intake/state`). */
  getIntakeStates(filter: { session_id?: string; cwd?: string } = {}): Promise<Record<string, unknown>> {
    const params = new URLSearchParams();
    if (filter.session_id) params.set("session_id", filter.session_id);
    if (filter.cwd) params.set("cwd", filter.cwd);
    const qs = params.toString();
    return this.http.request<Record<string, unknown>>(
      qs ? `/v1/memory/intake/state?${qs}` : "/v1/memory/intake/state",
    );
  }

  /** Smart Auto via Haru: classify a mid-turn follow-up as `steer` vs `queue` (`POST /v1/memory/intake/busy_route`). */
  intakeBusyRoute(req: {
    session_id?: string;
    cwd?: string;
    prompt: string;
    active_orchestrator?: boolean;
  }): Promise<Record<string, unknown>> {
    return this.http.request<Record<string, unknown>>("/v1/memory/intake/busy_route", {
      method: "POST",
      body: req,
    });
  }

  /** Query the cross-database AI Knowledge Base across all 11 domains (`POST /v1/memory/dna/ai/kb/query`). */
  queryAiKb(req: { query: string; domain?: string; limit?: number }): Promise<Record<string, unknown>> {
    return this.http.request<Record<string, unknown>>("/v1/memory/dna/ai/kb/query", {
      method: "POST",
      body: req,
    });
  }
}
