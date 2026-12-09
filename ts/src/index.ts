import { InmemClient, type InmemClientOptions } from "./inmem.js";
import { InsiClient, type InsiClientOptions } from "./insi.js";

export interface IncordClientOptions {
  /** Shared base URL for HTTP engines (`inmem` local `http://127.0.0.1:9180` or Incord Cloud). */
  baseUrl?: string;
  /** Shared API key for Cloud or keyed local engines. */
  apiKey?: string;
  /** Shared OAuth / Bearer token. */
  bearerToken?: string;
  /** Per-engine overrides for Inmem. */
  inmem?: InmemClientOptions;
  /** Per-engine overrides for Insi. */
  insi?: InsiClientOptions;
}

/**
 * Unified thin Incord SDK entry point.
 *
 * Today exposes `inmem` (memory, recall, guards, audit, tools) and `insi` (deterministic check,
 * local CI, doctor, context), with the same architecture ready to extend to `incode` and `inveda`.
 */
export class IncordClient {
  readonly inmem: InmemClient;
  readonly insi: InsiClient;

  constructor(options: IncordClientOptions = {}) {
    this.inmem = new InmemClient({
      baseUrl: options.baseUrl,
      apiKey: options.apiKey,
      bearerToken: options.bearerToken,
      ...(options.inmem ?? {}),
    });
    this.insi = new InsiClient(options.insi ?? {});
  }
}

export * from "./binary.js";
export * from "./errors.js";
export * from "./http.js";
export * from "./inmem.js";
export * from "./insi.js";
