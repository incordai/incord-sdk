import { IncodeClient, type IncodeClientOptions } from "./incode.js";
import { InmemClient, type InmemClientOptions } from "./inmem.js";
import { InsiClient, type InsiClientOptions } from "./insi.js";
import { InvedaClient, type InvedaClientOptions } from "./inveda.js";

export interface IncordClientOptions {
  /** Shared base URL for HTTP engines (`inmem` & embedded `inveda` local `http://127.0.0.1:9180` or Incord Cloud). */
  baseUrl?: string;
  /** Shared API key for Cloud or keyed local engines (`X-API-Key`). */
  apiKey?: string;
  /** Shared OAuth / Bearer token (`Authorization: Bearer`). */
  bearerToken?: string;
  /** Default HTTP timeout in milliseconds. */
  timeoutMs?: number;
  /** Default automatic retry count for transient HTTP errors (default: 2). */
  maxRetries?: number;
  /** Per-engine overrides for Inmem. */
  inmem?: InmemClientOptions;
  /** Per-engine overrides for Insi. */
  insi?: InsiClientOptions;
  /** Per-engine overrides for Inveda. */
  inveda?: InvedaClientOptions;
  /** Per-engine overrides for Incode. */
  incode?: IncodeClientOptions;
}

/**
 * Unified thin Incord SDK entry point covering all 4 engines:
 * - `client.inmem`  — memory, progressive recall, guards, audit, zero-MCP tools
 * - `client.insi`   — deterministic zero-AI verification (`check`, `checkDocker`, `ci`, `doctor`, `context`)
 * - `client.inveda` — live markets, crypto, SEC EDGAR, 19 isolated news categories, docs, URL extraction
 * - `client.incode` — headless autonomous coding tasks (`runTask`, `streamTask`, `review`) & API-pool chat
 */
export class IncordClient {
  readonly inmem: InmemClient;
  readonly insi: InsiClient;
  readonly inveda: InvedaClient;
  readonly incode: IncodeClient;

  constructor(options: IncordClientOptions = {}) {
    const sharedHttp = {
      baseUrl: options.baseUrl,
      apiKey: options.apiKey,
      bearerToken: options.bearerToken,
      timeoutMs: options.timeoutMs,
      maxRetries: options.maxRetries,
    };
    this.inmem = new InmemClient({
      ...sharedHttp,
      ...(options.inmem ?? {}),
    });
    this.insi = new InsiClient(options.insi ?? {});
    this.inveda = new InvedaClient({
      ...sharedHttp,
      ...(options.inveda ?? {}),
    });
    this.incode = new IncodeClient({
      ...(options.incode ?? {}),
      http: {
        ...sharedHttp,
        ...(options.incode?.http ?? {}),
      },
    });
  }
}

export * from "./binary.js";
export * from "./errors.js";
export * from "./http.js";
export * from "./incode.js";
export * from "./inmem.js";
export * from "./insi.js";
export * from "./inveda.js";
