import { InagentClient, type InagentClientOptions } from "./inagent.js";
import { InbrowseClient, type InbrowseClientOptions } from "./inbrowse.js";
import { IncodeClient, type IncodeClientOptions } from "./incode.js";
import { InmemClient, type InmemClientOptions } from "./inmem.js";
import { InsiClient, type InsiClientOptions } from "./insi.js";
import { InvedaClient, type InvedaClientOptions } from "./inveda.js";
import { WatchmanClient, type WatchmanClientOptions } from "./watchman.js";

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
  /** Per-engine overrides for Inagent (defaults to local `http://127.0.0.1:9186`). */
  inagent?: InagentClientOptions;
  /** Per-engine overrides for Inbrowse (headless research/fetch CLI). */
  inbrowse?: InbrowseClientOptions;
  /** Per-engine overrides for unified headless Watchman CLI. */
  watchman?: WatchmanClientOptions;
}

/**
 * Unified thin Incord SDK entry point covering all 5 engines:
 * - `client.inmem`   — memory, progressive recall, guards, audit, zero-MCP tools
 * - `client.insi`    — deterministic zero-AI verification (`check`, `checkDocker`, `ci`, `doctor`, `context`)
 * - `client.inveda`  — live markets, crypto, SEC EDGAR, 19 isolated news categories, docs, URL extraction
 * - `client.incode`  — headless autonomous coding tasks (`runTask`, `streamTask`, `review`) & API-pool chat
 * - `client.inagent` — autonomous personal/company agent runtime (approvals, connectors, briefings, social, calendar)
 */
export class IncordClient {
  readonly inmem: InmemClient;
  readonly insi: InsiClient;
  readonly inveda: InvedaClient;
  readonly incode: IncodeClient;
  readonly inagent: InagentClient;
  readonly inbrowse: InbrowseClient;
  readonly watchman: WatchmanClient;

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
    this.inagent = new InagentClient({
      apiKey: options.apiKey,
      bearerToken: options.bearerToken,
      timeoutMs: options.timeoutMs,
      maxRetries: options.maxRetries,
      ...(options.inagent ?? {}),
    });
    this.inbrowse = new InbrowseClient(options.inbrowse ?? {});
    this.watchman = new WatchmanClient(options.watchman ?? {});
  }
}

export * from "./binary.js";
export * from "./errors.js";
export * from "./http.js";
export * from "./inagent.js";
export * from "./inbrowse.js";
export * from "./incode.js";
export * from "./inmem.js";
export * from "./insi.js";
export * from "./inveda.js";
export * from "./watchman.js";
