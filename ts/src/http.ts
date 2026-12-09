import { IncordHttpError } from "./errors.js";

export interface HttpClientOptions {
  /** Base URL of the local engine (default: http://127.0.0.1:9180) or Incord Cloud gateway. */
  baseUrl?: string;
  /** Optional API key sent as `X-API-Key` (required for Cloud or keyed servers; omitted for local keyless loopback). */
  apiKey?: string;
  /** Optional OAuth / Bearer token sent as `Authorization: Bearer <token>`. */
  bearerToken?: string;
  /** Request timeout in milliseconds (default: 30_000). */
  timeoutMs?: number;
  /** Extra default headers merged onto every request. */
  headers?: Record<string, string>;
  /** Custom fetch implementation (useful for testing or custom runtimes). */
  fetchImpl?: typeof fetch;
}

export interface RequestOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  query?: Record<string, string | number | boolean | undefined>;
  body?: unknown;
  headers?: Record<string, string>;
  timeoutMs?: number;
}

export class HttpTransport {
  readonly baseUrl: string;
  private readonly apiKey?: string;
  private readonly bearerToken?: string;
  private readonly timeoutMs: number;
  private readonly defaultHeaders: Record<string, string>;
  private readonly fetchImpl: typeof fetch;

  constructor(options: HttpClientOptions = {}) {
    this.baseUrl = (options.baseUrl ?? "http://127.0.0.1:9180").replace(/\/+$/, "");
    this.apiKey = options.apiKey;
    this.bearerToken = options.bearerToken;
    this.timeoutMs = options.timeoutMs ?? 30_000;
    this.defaultHeaders = { ...(options.headers ?? {}) };
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch;
  }

  async request<T>(path: string, opts: RequestOptions = {}): Promise<T> {
    const method = opts.method ?? "GET";
    const url = new URL(path.startsWith("/") ? path : `/${path}`, `${this.baseUrl}/`);

    if (opts.query) {
      for (const [k, v] of Object.entries(opts.query)) {
        if (v !== undefined) {
          url.searchParams.set(k, String(v));
        }
      }
    }

    const headers: Record<string, string> = {
      Accept: "application/json",
      ...this.defaultHeaders,
      ...(opts.headers ?? {}),
    };

    if (this.apiKey) {
      headers["X-API-Key"] = this.apiKey;
    }
    if (this.bearerToken) {
      headers["Authorization"] = `Bearer ${this.bearerToken}`;
    }

    let payload: string | undefined;
    if (opts.body !== undefined) {
      headers["Content-Type"] = "application/json";
      payload = JSON.stringify(opts.body);
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), opts.timeoutMs ?? this.timeoutMs);

    try {
      const response = await this.fetchImpl(url.toString(), {
        method,
        headers,
        body: payload,
        signal: controller.signal,
      });

      const rawText = await response.text();
      let parsed: unknown = undefined;
      if (rawText.length > 0) {
        try {
          parsed = JSON.parse(rawText);
        } catch {
          parsed = rawText;
        }
      }

      if (!response.ok) {
        const errObj =
          parsed && typeof parsed === "object"
            ? (parsed as { error?: unknown; message?: unknown; guide?: unknown })
            : undefined;
        const msg =
          typeof errObj?.error === "string"
            ? errObj.error
            : typeof errObj?.message === "string"
              ? errObj.message
              : `HTTP ${response.status} ${response.statusText}`;
        const guide = typeof errObj?.guide === "string" ? errObj.guide : undefined;
        throw new IncordHttpError(response.status, msg, { guide, body: parsed });
      }

      return parsed as T;
    } finally {
      clearTimeout(timeout);
    }
  }
}
