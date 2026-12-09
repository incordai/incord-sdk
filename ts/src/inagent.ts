import { HttpTransport, type HttpClientOptions } from "./http.js";

export type InagentClientOptions = HttpClientOptions;

export interface InagentClassifyRequest {
  text: string;
  channel?: string;
  sender?: string;
  [key: string]: unknown;
}

export interface InagentDispatchRequest {
  platform: string;
  recipient: string;
  body: string;
  subject?: string;
  draft_only?: boolean;
  voice_note?: boolean;
  voice_id?: string;
  [key: string]: unknown;
}

export interface InagentApprovalDecision {
  decision: "approve" | "reject" | "edit" | string;
  edited_body?: string;
  note?: string;
  [key: string]: unknown;
}

export interface InagentSocialDraftRequest {
  platform: string;
  topic: string;
  tone?: string;
  context?: string;
  [key: string]: unknown;
}

export interface InagentSocialScheduleRequest {
  platform: string;
  body: string;
  publish_at_unix: number;
  media_paths?: string[];
  [key: string]: unknown;
}

export interface InagentCalendarFreeBusyRequest {
  start_iso: string;
  end_iso: string;
  provider?: string;
  [key: string]: unknown;
}

export interface InagentCalendarBookRequest {
  title: string;
  start_iso: string;
  end_iso: string;
  attendees?: string[];
  notes?: string;
  provider?: string;
  [key: string]: unknown;
}

/**
 * Thin HTTP client for Incord Inagent (autonomous personal & company agent runtime).
 * Defaults to local Watchman-supervised `http://127.0.0.1:9186` or connects to Incord Cloud.
 * Contains zero core engine source code.
 */
export class InagentClient {
  private readonly http: HttpTransport;

  constructor(options: InagentClientOptions = {}) {
    this.http = new HttpTransport({
      ...options,
      baseUrl: options.baseUrl ?? "http://127.0.0.1:9186",
    });
  }

  /** Service health & runtime mode (`GET /health`). */
  health(): Promise<Record<string, unknown>> {
    return this.http.request<Record<string, unknown>>("/health");
  }

  /** Classify an inbound message or task into an assistant mode & policy (`POST /v1/personal/classify`). */
  classify(req: InagentClassifyRequest): Promise<Record<string, unknown>> {
    return this.http.request<Record<string, unknown>>("/v1/personal/classify", {
      method: "POST",
      body: req,
    });
  }

  /** Read live aggregated personal context across connected channels (`GET /v1/personal/context/live`). */
  liveContext(): Promise<Record<string, unknown>> {
    return this.http.request<Record<string, unknown>>("/v1/personal/context/live");
  }

  /** Fetch daily activity, receipts, and approval feed (`GET /v1/personal/feed`). */
  feed(query?: { limit?: number }): Promise<Record<string, unknown>> {
    return this.http.request<Record<string, unknown>>("/v1/personal/feed", { query });
  }

  /** Undo an autonomous action within its 30-second undo window (`POST /v1/personal/actions/{id}/undo`). */
  undoAction(actionId: string): Promise<Record<string, unknown>> {
    return this.http.request<Record<string, unknown>>(
      `/v1/personal/actions/${encodeURIComponent(actionId)}/undo`,
      { method: "POST", body: {} },
    );
  }

  /** List pending approvals awaiting human sign-off (`GET /v1/personal/approvals`). */
  approvals(): Promise<Record<string, unknown>> {
    return this.http.request<Record<string, unknown>>("/v1/personal/approvals");
  }

  /** Approve, reject, or edit a pending approval (`POST /v1/personal/approvals/{id}/decide`). */
  decideApproval(id: string, decision: InagentApprovalDecision): Promise<Record<string, unknown>> {
    return this.http.request<Record<string, unknown>>(
      `/v1/personal/approvals/${encodeURIComponent(id)}/decide`,
      { method: "POST", body: decision },
    );
  }

  /** Live status of connected messaging/social/email connectors (`GET /v1/personal/connectors/live/status`). */
  connectorsStatus(): Promise<Record<string, unknown>> {
    return this.http.request<Record<string, unknown>>("/v1/personal/connectors/live/status");
  }

  /** Read connector permissions matrix (`GET /v1/personal/connectors/permissions`). */
  connectorPermissions(): Promise<Record<string, unknown>> {
    return this.http.request<Record<string, unknown>>("/v1/personal/connectors/permissions");
  }

  /** Dispatch a message or draft through a policy-checked connector (`POST /v1/personal/connectors/dispatch`). */
  dispatch(req: InagentDispatchRequest, options?: { idempotencyKey?: string }): Promise<Record<string, unknown>> {
    return this.http.request<Record<string, unknown>>("/v1/personal/connectors/dispatch", {
      method: "POST",
      body: req,
      idempotencyKey: options?.idempotencyKey,
    });
  }

  /** Inspect outbound message queue (`GET /v1/personal/outbound/queue`). */
  outboundQueue(): Promise<Record<string, unknown>> {
    return this.http.request<Record<string, unknown>>("/v1/personal/outbound/queue");
  }

  /** Read background scheduler status (`GET /v1/personal/scheduler/status`). */
  schedulerStatus(): Promise<Record<string, unknown>> {
    return this.http.request<Record<string, unknown>>("/v1/personal/scheduler/status");
  }

  /** Trigger an immediate autonomous sync & scheduler cycle (`POST /v1/personal/scheduler/trigger`). */
  triggerScheduler(payload: Record<string, unknown> = {}): Promise<Record<string, unknown>> {
    return this.http.request<Record<string, unknown>>("/v1/personal/scheduler/trigger", {
      method: "POST",
      body: payload,
    });
  }

  /** Generate a daily briefing across inbox, calendar, and active watches (`POST /v1/personal/briefing/daily`). */
  dailyBriefing(payload: Record<string, unknown> = {}): Promise<Record<string, unknown>> {
    return this.http.request<Record<string, unknown>>("/v1/personal/briefing/daily", {
      method: "POST",
      body: payload,
    });
  }

  /** Run autonomous research backed by Inveda & Inbrowse (`POST /v1/personal/research`). */
  research(payload: Record<string, unknown>): Promise<Record<string, unknown>> {
    return this.http.request<Record<string, unknown>>("/v1/personal/research", {
      method: "POST",
      body: payload,
    });
  }

  /** Draft a social media post in the owner's voice (`POST /v1/personal/draft/social`). */
  draftSocial(req: InagentSocialDraftRequest): Promise<Record<string, unknown>> {
    return this.http.request<Record<string, unknown>>("/v1/personal/draft/social", {
      method: "POST",
      body: req,
    });
  }

  /** List scheduled social posts (`GET /v1/personal/social/schedule`). */
  socialSchedule(): Promise<Record<string, unknown>> {
    return this.http.request<Record<string, unknown>>("/v1/personal/social/schedule");
  }

  /** Schedule a social post (`POST /v1/personal/social/schedule`). */
  createSocialSchedule(req: InagentSocialScheduleRequest): Promise<Record<string, unknown>> {
    return this.http.request<Record<string, unknown>>("/v1/personal/social/schedule", {
      method: "POST",
      body: req,
    });
  }

  /** Cancel a scheduled social post (`DELETE /v1/personal/social/schedule/{id}`). */
  cancelSocialSchedule(id: string): Promise<Record<string, unknown>> {
    return this.http.request<Record<string, unknown>>(
      `/v1/personal/social/schedule/${encodeURIComponent(id)}`,
      { method: "DELETE" },
    );
  }

  /** Check calendar free/busy slots (`POST /v1/personal/calendar/free-busy`). */
  calendarFreeBusy(req: InagentCalendarFreeBusyRequest): Promise<Record<string, unknown>> {
    return this.http.request<Record<string, unknown>>("/v1/personal/calendar/free-busy", {
      method: "POST",
      body: req,
    });
  }

  /** Book a calendar event (`POST /v1/personal/calendar/book`). */
  calendarBook(req: InagentCalendarBookRequest): Promise<Record<string, unknown>> {
    return this.http.request<Record<string, unknown>>("/v1/personal/calendar/book", {
      method: "POST",
      body: req,
    });
  }

  /** Read native WhatsApp connector status (`GET /v1/personal/whatsapp/status`). */
  whatsappStatus(): Promise<Record<string, unknown>> {
    return this.http.request<Record<string, unknown>>("/v1/personal/whatsapp/status");
  }
}
