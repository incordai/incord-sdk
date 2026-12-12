import { InagentClient, type InagentClientOptions } from "./inagent.js";
import { InbrowseClient, type InbrowseClientOptions } from "./inbrowse.js";
import { IncodeClient, type IncodeClientOptions } from "./incode.js";
import { IncuClient, type IncuClientOptions } from "./incu.js";
import { InmemClient, type InmemClientOptions } from "./inmem.js";
import { InsbxClient, type InsbxClientOptions } from "./insbx.js";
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
  /** Per-engine overrides for Inbrowse (headless research/fetch CLI + `:9187` 0-MCP HTTP). */
  inbrowse?: InbrowseClientOptions;
  /** Per-engine overrides for Incu (desktop automation `:9189` 0-MCP HTTP + CLI). */
  incu?: IncuClientOptions;
  /** Per-engine overrides for Insbx (OS-confined sandboxes `:9190` 0-MCP HTTP + CLI). */
  insbx?: InsbxClientOptions;
  /** Per-engine overrides for unified headless Watchman CLI. */
  watchman?: WatchmanClientOptions;
}

/**
 * Unified thin Incord SDK entry point covering Watchman and all 8 Incord engines:
 * - `client.watchman` — unified headless runner, auto-installer, pairing, orchestrator CLI
 * - `client.inmem`    — memory, progressive recall, guards, audit, peer messaging, zero-MCP tools
 * - `client.insi`     — deterministic zero-AI verification (`check`, `checkDocker`, `ci`, `doctor`, `context`) & `:9184` HTTP
 * - `client.insbx`    — OS-confined sandboxes (`:9190` 0-MCP HTTP + `insbx` CLI)
 * - `client.incode`   — headless autonomous coding tasks (`runTask`, `streamTask`, `review`) & API-pool chat
 * - `client.incu`     — desktop computer use (`:9189` 0-MCP HTTP + `incu` CLI)
 * - `client.inveda`   — live markets, crypto, SEC EDGAR, 19 isolated news categories, docs, URL extraction
 * - `client.inbrowse` — headless web research, extraction, social, media, OCR & `:9187` 0-MCP HTTP
 * - `client.inagent`  — autonomous personal/company agent runtime (approvals, connectors, briefings, social, calendar)
 */
export class IncordClient {
  readonly inmem: InmemClient;
  readonly insi: InsiClient;
  readonly insbx: InsbxClient;
  readonly inveda: InvedaClient;
  readonly incode: IncodeClient;
  readonly incu: IncuClient;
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
    const sharedAuth = {
      apiKey: options.apiKey,
      bearerToken: options.bearerToken,
      timeoutMs: options.timeoutMs,
      maxRetries: options.maxRetries,
    };
    this.inmem = new InmemClient({
      ...sharedHttp,
      ...(options.inmem ?? {}),
    });
    this.insi = new InsiClient({
      ...sharedAuth,
      ...(options.insi ?? {}),
    });
    this.insbx = new InsbxClient({
      ...sharedAuth,
      ...(options.insbx ?? {}),
    });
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
    this.incu = new IncuClient({
      ...sharedAuth,
      ...(options.incu ?? {}),
    });
    this.inagent = new InagentClient({
      ...sharedAuth,
      ...(options.inagent ?? {}),
    });
    this.inbrowse = new InbrowseClient({
      ...sharedAuth,
      ...(options.inbrowse ?? {}),
    });
    this.watchman = new WatchmanClient(options.watchman ?? {});
  }
}

export * from "./binary.js";
export * from "./errors.js";
export {
  defaultLoopbackUrl,
  HttpTransport,
  SDK_VERSION,
  type HttpClientOptions,
  type RequestOptions,
} from "./http.js";
export * from "./inagent.js";
export * from "./inbrowse.js";
export * from "./incode.js";
export * from "./incu.js";
export * from "./inmem.js";
export * from "./insbx.js";
export * from "./insi.js";
export * from "./inveda.js";
export * from "./watchman.js";
