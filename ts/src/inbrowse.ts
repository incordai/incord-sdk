import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { ensureBinary, findLocalBinary } from "./binary.js";
import { IncordBinaryError } from "./errors.js";
import { defaultLoopbackUrl, HttpClientOptions, HttpTransport } from "./http.js";

const execFileAsync = promisify(execFile);

export interface InbrowseClientOptions extends Omit<HttpClientOptions, "baseUrl"> {
  /** Base URL of `inbrowse api` / `web-reader api` (default: INBROWSE_HTTP_ADDR or http://127.0.0.1:9187). */
  baseUrl?: string;
  binaryPath?: string;
  version?: string;
  releaseRepo?: string;
  checksums?: Record<string, string>;
  downloadBase?: string;
  cacheDir?: string;
  timeoutMs?: number;
  env?: NodeJS.ProcessEnv;
}

export interface InbrowseExecResult {
  exitCode: number;
  stdout: string;
  stderr: string;
}

/**
 * Thin SDK wrapper around `inbrowse` (`web-reader`) headless CLI & native REST HTTP API (`:9187`, 0-MCP).
 */
export class InbrowseClient {
  private readonly options: InbrowseClientOptions;
  private readonly http: HttpTransport;
  private resolvedPath?: string;

  constructor(options: InbrowseClientOptions = {}) {
    this.options = options;
    this.http = new HttpTransport({
      baseUrl: options.baseUrl ?? defaultLoopbackUrl("INBROWSE_HTTP_ADDR", "http://127.0.0.1:9187", options.env),
      apiKey: options.apiKey,
      bearerToken: options.bearerToken,
      timeoutMs: options.timeoutMs ?? 30_000,
      maxRetries: options.maxRetries,
      retryBaseDelayMs: options.retryBaseDelayMs,
      headers: options.headers,
      fetchImpl: options.fetchImpl,
    });
  }

  async resolveBinary(): Promise<string> {
    if (this.resolvedPath) return this.resolvedPath;
    const env = this.options.env ?? process.env;
    const local = findLocalBinary("inbrowse", { binaryPath: this.options.binaryPath, env });
    if (local) {
      this.resolvedPath = local;
      return local;
    }
    const resolved = await ensureBinary(
      {
        product: "inbrowse",
        version: this.options.version ?? "0.4.2",
        releaseRepo: this.options.releaseRepo ?? "incordai/Inbrowse",
        checksums: this.options.checksums,
        downloadBase: this.options.downloadBase,
        cacheDir: this.options.cacheDir,
        binaryPath: this.options.binaryPath,
      },
      env,
    );
    this.resolvedPath = resolved;
    return resolved;
  }

  async runRaw(args: string[], options?: { cwd?: string; timeoutMs?: number }): Promise<InbrowseExecResult> {
    const exe = await this.resolveBinary();
    try {
      const { stdout, stderr } = await execFileAsync(exe, args, {
        cwd: options?.cwd,
        timeout: options?.timeoutMs ?? this.options.timeoutMs ?? 120_000,
        env: this.options.env ?? process.env,
        maxBuffer: 16 * 1024 * 1024,
      });
      return { exitCode: 0, stdout, stderr };
    } catch (err: unknown) {
      const e = err as { code?: number | string; stdout?: string; stderr?: string; message?: string };
      if (typeof e.code === "number") {
        return { exitCode: e.code, stdout: e.stdout ?? "", stderr: e.stderr ?? "" };
      }
      throw new IncordBinaryError(`Failed to execute inbrowse: ${e.message ?? String(err)}`);
    }
  }

  fetch(
    url: string,
    options?: {
      allowPrivateNetwork?: boolean;
      stealth?: boolean;
      dump?: "html" | "text" | "links" | "markdown" | "json" | "original" | "assets" | "cookies";
      selector?: string;
      waitUntil?: string;
      storageDir?: string;
      screenshot?: string;
      timeoutMs?: number;
    },
  ): Promise<InbrowseExecResult> {
    const args: string[] = [];
    if (options?.allowPrivateNetwork) args.push("--allow-private-network");
    if (options?.stealth) args.push("--stealth");
    if (options?.storageDir) args.push("--storage-dir", options.storageDir);
    args.push("fetch");
    if (options?.dump) args.push("--dump", options.dump);
    if (options?.selector) args.push("--selector", options.selector);
    if (options?.waitUntil) args.push("--wait-until", options.waitUntil);
    if (options?.screenshot) args.push("--screenshot", options.screenshot);
    args.push(url);
    return this.runRaw(args, { timeoutMs: options?.timeoutMs });
  }

  /** Batch-scrape multiple URLs via CLI (`inbrowse scrape ...`). */
  scrape(
    urls: string[],
    options?: {
      format?: string;
      concurrency?: number;
      allowPrivateNetwork?: boolean;
      stealth?: boolean;
      timeoutMs?: number;
    },
  ): Promise<InbrowseExecResult> {
    const args: string[] = [];
    if (options?.allowPrivateNetwork) args.push("--allow-private-network");
    if (options?.stealth) args.push("--stealth");
    args.push("scrape");
    if (options?.format) args.push("--format", options.format);
    if (options?.concurrency !== undefined) args.push("--concurrency", String(options.concurrency));
    args.push(...urls);
    return this.runRaw(args, { timeoutMs: options?.timeoutMs });
  }

  /** Extract structured text from PDF, Word, PowerPoint, CSV, or OpenDocument (`inbrowse extract`). */
  extract(
    target: string,
    options?: { hint?: string; password?: string; timeoutMs?: number },
  ): Promise<InbrowseExecResult> {
    const args = ["extract"];
    if (options?.hint) args.push("--hint", options.hint);
    if (options?.password) args.push("--password", options.password);
    args.push(target);
    return this.runRaw(args, { timeoutMs: options?.timeoutMs });
  }

  /** Search social posts from Reddit, X, Hacker News, GitHub, or Polymarket (`inbrowse social search`). */
  socialSearch(
    source: "reddit" | "x" | "hackernews" | "github" | "polymarket",
    query: string,
    options?: { days?: number; limit?: number; sort?: "relevance" | "recent" | "top"; community?: string; timeoutMs?: number },
  ): Promise<InbrowseExecResult> {
    const args = ["social", "search"];
    if (options?.days !== undefined) args.push("--days", String(options.days));
    if (options?.limit !== undefined) args.push("--limit", String(options.limit));
    if (options?.sort) args.push("--sort", options.sort);
    if (options?.community) args.push("--community", options.community);
    args.push(source, query);
    return this.runRaw(args, { timeoutMs: options?.timeoutMs });
  }

  /** Fetch one social post and its top comments (`inbrowse social thread`). */
  socialThread(url: string, options?: { timeoutMs?: number }): Promise<InbrowseExecResult> {
    return this.runRaw(["social", "thread", url], { timeoutMs: options?.timeoutMs });
  }

  /** Extract frames/audio/captions from media files (`inbrowse media`). */
  media(
    target: string,
    options?: { outDir?: string; ocr?: boolean; noAudio?: boolean; timeoutMs?: number },
  ): Promise<InbrowseExecResult> {
    const args = ["media"];
    if (options?.outDir) args.push("--out-dir", options.outDir);
    if (options?.ocr) args.push("--ocr");
    if (options?.noAudio) args.push("--no-audio");
    args.push(target);
    return this.runRaw(args, { timeoutMs: options?.timeoutMs });
  }

  /** Run Incord memory-engine OCR on an image (`inbrowse ocr`). */
  ocr(target: string, options?: { timeoutMs?: number }): Promise<InbrowseExecResult> {
    return this.runRaw(["ocr", target], { timeoutMs: options?.timeoutMs });
  }

  /** Query `inbrowse api` health & active features (`GET /health`). */
  httpHealth(): Promise<Record<string, unknown>> {
    return this.http.request<Record<string, unknown>>("/health");
  }

  /** List all 43+ browser, document, social, media, and OCR tools (`GET /v1/tools`). */
  httpTools(): Promise<Record<string, unknown>> {
    return this.http.request<Record<string, unknown>>("/v1/tools");
  }

  /** Execute one `inbrowse` tool directly (`POST /v1/tools/{name}`). */
  httpCallTool(name: string, args: Record<string, unknown> = {}): Promise<Record<string, unknown>> {
    return this.http.request<Record<string, unknown>>(`/v1/tools/${encodeURIComponent(name)}`, {
      method: "POST",
      body: args,
    });
  }

  /** Execute one `inbrowse` tool via unified dispatcher (`POST /v1/call`). */
  httpCall(tool: string, args: Record<string, unknown> = {}): Promise<Record<string, unknown>> {
    return this.http.request<Record<string, unknown>>("/v1/call", {
      method: "POST",
      body: { tool, arguments: args },
    });
  }

  /** Navigate active browser tab (`POST /v1/navigate`). */
  httpNavigate(req: {
    url: string;
    waitUntil?: string;
    scriptTimeoutMs?: number;
  }): Promise<Record<string, unknown>> {
    return this.http.request<Record<string, unknown>>("/v1/navigate", {
      method: "POST",
      body: req,
    });
  }

  /** Read actionable element snapshot from active tab (`POST /v1/snapshot`). */
  httpSnapshot(req: { max_chars?: number } = {}): Promise<Record<string, unknown>> {
    return this.http.request<Record<string, unknown>>("/v1/snapshot", {
      method: "POST",
      body: req,
    });
  }

  /** Extract rendered page Markdown from active tab (`POST /v1/markdown`). */
  httpMarkdown(): Promise<Record<string, unknown>> {
    return this.http.request<Record<string, unknown>>("/v1/markdown", {
      method: "POST",
      body: {},
    });
  }

  /** Extract document text (`POST /v1/extract`). */
  httpExtract(req: {
    source: string;
    hint?: string;
    password?: string;
    timeout?: number;
  }): Promise<Record<string, unknown>> {
    return this.http.request<Record<string, unknown>>("/v1/extract", {
      method: "POST",
      body: req,
    });
  }

  /** Search social sources via native REST shorthand (`POST /v1/social/search`). */
  httpSocialSearch(req: {
    source: "reddit" | "x" | "hackernews" | "github" | "polymarket";
    query: string;
    days?: number;
    limit?: number;
    sort?: string;
    community?: string;
  }): Promise<Record<string, unknown>> {
    return this.http.request<Record<string, unknown>>("/v1/social/search", {
      method: "POST",
      body: req,
    });
  }

  /** Run OCR on an image URL (`POST /v1/ocr`). */
  httpOcr(req: { source: string; timeout?: number }): Promise<Record<string, unknown>> {
    return this.http.request<Record<string, unknown>>("/v1/ocr", {
      method: "POST",
      body: req,
    });
  }

  /** Close all open browser tabs (`POST /v1/close`). */
  httpClose(): Promise<Record<string, unknown>> {
    return this.http.request<Record<string, unknown>>("/v1/close", {
      method: "POST",
      body: {},
    });
  }
}
