import { httpErrorForStatus, IncordError } from "./errors.js";

export const SDK_VERSION = "0.3.0";

export interface HttpClientOptions {
  /** Base URL of the local engine (default: http://127.0.0.1:9180) or Incord Cloud gateway. */
  baseUrl?: string;
  /** Optional API key sent as `X-API-Key` (required for Cloud or keyed servers; omitted for local keyless loopback). */
  apiKey?: string;
  /** Optional OAuth / Bearer token sent as `Authorization: Bearer <token>`. */
  bearerToken?: string;
  /** Request timeout in milliseconds (default: 30_000). */
  timeoutMs?: number;
  /** Maximum automatic retries on transient errors (429, 502, 503, 504, network). Default: 2. */
  maxRetries?: number;
  /** Initial backoff delay in milliseconds before retry jitter (default: 250). */
  retryBaseDelayMs?: number;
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
  /** Optional idempotency key forwarded as `Idempotency-Key` for safe retries on writes. */
  idempotencyKey?: string;
  /** Override max retries for this single request (0 disables retries). */
  maxRetries?: number;
  /** Optional AbortSignal to cancel the request externally. */
  signal?: AbortSignal;
}

const RETRYABLE_STATUSES = new Set([408, 429, 500, 502, 503, 504]);

function parseRetryAfterSecs(headerVal: string | null, errorMsg: string): number | undefined {
  if (headerVal) {
    const num = Number(headerVal);
    if (Number.isFinite(num) && num >= 0) return num;
  }
  const match = /retry_after_secs=(\d+(?:\.\d+)?)/.exec(errorMsg);
  if (match?.[1]) {
    const parsed = Number(match[1]);
    if (Number.isFinite(parsed) && parsed >= 0) return parsed;
  }
  return undefined;
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new IncordError("Request aborted"));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new IncordError("Request aborted"));
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

/** Resolve a loopback HTTP base URL from an optional env var override (adds `http://` if bare host:port). */
export function defaultLoopbackUrl(
  envVar: string,
  fallback: string,
  env: NodeJS.ProcessEnv = process.env,
): string {
  const raw = env[envVar]?.trim();
  if (!raw) return fallback;
  if (raw.startsWith("http://") || raw.startsWith("https://")) return raw.replace(/\/+$/, "");
  return `http://${raw}`;
}

export class HttpTransport {
  readonly baseUrl: string;
  private readonly apiKey?: string;
  private readonly bearerToken?: string;
  private readonly timeoutMs: number;
  private readonly maxRetries: number;
  private readonly retryBaseDelayMs: number;
  private readonly defaultHeaders: Record<string, string>;
  private readonly fetchImpl: typeof fetch;

  constructor(options: HttpClientOptions = {}) {
    this.baseUrl = (options.baseUrl ?? "http://127.0.0.1:9180").replace(/\/+$/, "");
    this.apiKey = options.apiKey;
    this.bearerToken = options.bearerToken;
    this.timeoutMs = options.timeoutMs ?? 30_000;
    this.maxRetries = Math.max(0, options.maxRetries ?? 2);
    this.retryBaseDelayMs = Math.max(10, options.retryBaseDelayMs ?? 250);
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
      "User-Agent": `@incordai/sdk/${SDK_VERSION}`,
      ...this.defaultHeaders,
      ...(opts.headers ?? {}),
    };

    if (this.apiKey) {
      headers["X-API-Key"] = this.apiKey;
    }
    if (this.bearerToken) {
      headers["Authorization"] = `Bearer ${this.bearerToken}`;
    }
    if (opts.idempotencyKey) {
      headers["Idempotency-Key"] = opts.idempotencyKey;
    }

    let payload: string | undefined;
    if (opts.body !== undefined) {
      headers["Content-Type"] = "application/json";
      payload = JSON.stringify(opts.body);
    }

    const maxRetries = opts.maxRetries ?? this.maxRetries;
    const isMutatingWithoutKey = method !== "GET" && !opts.idempotencyKey;

    for (let attempt = 0; ; attempt++) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), opts.timeoutMs ?? this.timeoutMs);
      const onExternalAbort = () => controller.abort();
      opts.signal?.addEventListener("abort", onExternalAbort, { once: true });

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

        if (response.ok) {
          return parsed as T;
        }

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
        const requestId = response.headers.get("x-request-id") ?? undefined;
        const retryAfterSecs = parseRetryAfterSecs(response.headers.get("retry-after"), msg);

        const canRetryStatus =
          RETRYABLE_STATUSES.has(response.status) &&
          attempt < maxRetries &&
          // Never auto-retry non-idempotent POST/PATCH/DELETE on 500 without Idempotency-Key; 429/502/503/504 are safe.
          !(isMutatingWithoutKey && response.status === 500);

        if (canRetryStatus) {
          const baseDelay =
            retryAfterSecs !== undefined
              ? Math.min(retryAfterSecs * 1000, 10_000)
              : this.retryBaseDelayMs * 2 ** attempt;
          const jitter = Math.floor(Math.random() * Math.max(25, baseDelay * 0.25));
          clearTimeout(timeout);
          opts.signal?.removeEventListener("abort", onExternalAbort);
          await sleep(baseDelay + jitter, opts.signal);
          continue;
        }

        throw httpErrorForStatus(response.status, msg, {
          guide,
          body: parsed,
          requestId,
          retryAfterSecs,
        });
      } catch (err) {
        if (err instanceof IncordError) {
          throw err;
        }
        if (opts.signal?.aborted) {
          throw new IncordError("Request aborted", { cause: err });
        }
        if (attempt < maxRetries && !isMutatingWithoutKey) {
          const baseDelay = this.retryBaseDelayMs * 2 ** attempt;
          const jitter = Math.floor(Math.random() * Math.max(25, baseDelay * 0.25));
          clearTimeout(timeout);
          opts.signal?.removeEventListener("abort", onExternalAbort);
          await sleep(baseDelay + jitter, opts.signal);
          continue;
        }
        const message = err instanceof Error ? err.message : String(err);
        throw new IncordError(`Network request failed (${method} ${url.pathname}): ${message}`, {
          cause: err,
        });
      } finally {
        clearTimeout(timeout);
        opts.signal?.removeEventListener("abort", onExternalAbort);
      }
    }
  }
}
