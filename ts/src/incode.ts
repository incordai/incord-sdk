import { execFile, spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { promisify } from "node:util";
import { ensureBinary, findLocalBinary } from "./binary.js";
import { IncordBinaryError } from "./errors.js";
import { HttpTransport, type HttpClientOptions } from "./http.js";

const execFileAsync = promisify(execFile);

export interface IncodeClientOptions {
  /** Explicit path to the prebuilt `incode` binary (optional; auto-discovered from env/PATH/cache). */
  binaryPath?: string;
  /** Pinned release version used when auto-downloading the signed binary. */
  version?: string;
  /** Release repository hosting prebuilt binaries (default: `incordai/Incode`). */
  releaseRepo?: string;
  /** Pinned archive SHA-256 digests (`<archiveName>` -> 64-hex sha256). */
  checksums?: Record<string, string>;
  /** Custom mirror URL (`https://...`) or local folder for binary archives. */
  downloadBase?: string;
  /** Custom binary cache directory. */
  cacheDir?: string;
  /** Default command timeout in milliseconds (default: 300_000). */
  timeoutMs?: number;
  /** Environment variables forwarded to `incode` invocations. */
  env?: NodeJS.ProcessEnv;
  /** Optional HTTP options for Watchman/Inmem API-pool chat/translate/credits routes. */
  http?: HttpClientOptions;
}

export type IncodePermissionMode =
  | "read-only"
  | "workspace-write"
  | "danger-full-access"
  | "prompt"
  | "allow";

export interface IncodeTaskUsage {
  inputTokens: number;
  outputTokens: number;
  cacheCreationTokens: number;
  cacheReadTokens: number;
}

export interface IncodeTaskResult {
  isError: boolean;
  result: string | null;
  error: string | null;
  sessionId: string;
  agent: string | null;
  model: string | null;
  agentSessionId: string | null;
  stopReason: string | null;
  servedBy: string[];
  usage: IncodeTaskUsage;
  costUsd: number | null;
  durationMs: number | null;
  specGate: string | null;
  exitCode: number | null;
  stderr: string;
  raw: Record<string, unknown>;
}

export interface IncodeRunTaskOptions {
  workspace?: string;
  model?: string;
  permissionMode?: IncodePermissionMode;
  effort?: string;
  specGate?: "on" | "off";
  resume?: string;
  addDirs?: string[];
  extraArgs?: string[];
  timeoutMs?: number;
  signal?: AbortSignal;
}

export interface IncodeStreamEvent {
  type: string;
  [key: string]: unknown;
}

export interface IncodeExecResult {
  exitCode: number;
  stdout: string;
  stderr: string;
}

function asString(v: unknown): string | null {
  return typeof v === "string" ? v : null;
}

function asNumber(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

function buildTaskArgs(task: string, format: "json" | "stream-json", opts: IncodeRunTaskOptions): string[] {
  const args = ["-t", task, "--output-format", format];
  if (opts.workspace) args.push("-w", opts.workspace);
  if (opts.model) args.push("-m", opts.model);
  if (opts.permissionMode) args.push("-p", opts.permissionMode);
  if (opts.effort) args.push("--effort", opts.effort);
  if (opts.specGate) args.push("--spec-gate", opts.specGate);
  if (opts.resume) args.push("--resume", opts.resume);
  if (opts.addDirs) {
    for (const dir of opts.addDirs) {
      args.push("--add-dir", dir);
    }
  }
  if (opts.extraArgs) {
    args.push(...opts.extraArgs);
  }
  return args;
}

export function parseIncodeTaskResult(
  data: Record<string, unknown>,
  exitCode: number | null = 0,
  stderr = "",
): IncodeTaskResult {
  const usage =
    data.usage && typeof data.usage === "object" ? (data.usage as Record<string, unknown>) : {};
  return {
    isError: data.is_error === true,
    result: asString(data.result),
    error: asString(data.error),
    sessionId: asString(data.session_id) ?? "",
    agent: asString(data.agent),
    model: asString(data.model),
    agentSessionId: asString(data.agent_session_id),
    stopReason: asString(data.stop_reason),
    servedBy: Array.isArray(data.served_by)
      ? data.served_by.filter((x): x is string => typeof x === "string")
      : [],
    usage: {
      inputTokens: asNumber(usage.input_tokens) ?? 0,
      outputTokens: asNumber(usage.output_tokens) ?? 0,
      cacheCreationTokens: asNumber(usage.cache_creation_tokens) ?? 0,
      cacheReadTokens: asNumber(usage.cache_read_tokens) ?? 0,
    },
    costUsd: asNumber(data.cost_usd),
    durationMs: asNumber(data.duration_ms),
    specGate: asString(data.spec_gate),
    exitCode,
    stderr,
    raw: data,
  };
}

/**
 * Thin SDK wrapper around the prebuilt signed `incode` coding harness binary
 * plus optional HTTP endpoints for the Watchman/Inmem API provider pool.
 * Ships zero Rust engine internals.
 */
export class IncodeClient {
  private readonly opts: IncodeClientOptions;
  private readonly http: HttpTransport;
  private resolvedBin: string | null = null;

  constructor(options: IncodeClientOptions = {}) {
    this.opts = options;
    this.http = new HttpTransport(options.http ?? {});
  }

  /** Resolve or lazily download the SHA-256 verified `incode` binary path. */
  async resolveBinary(): Promise<string> {
    if (this.resolvedBin) return this.resolvedBin;
    const local = findLocalBinary("incode", {
      binaryPath: this.opts.binaryPath,
      env: this.opts.env,
    });
    if (local) {
      this.resolvedBin = local;
      return local;
    }
    const downloaded = await ensureBinary(
      {
        product: "incode",
        version: this.opts.version ?? "0.1.0",
        releaseRepo: this.opts.releaseRepo ?? "incordai/Incode",
        checksums: this.opts.checksums,
        downloadBase: this.opts.downloadBase,
        cacheDir: this.opts.cacheDir,
        binaryPath: this.opts.binaryPath,
      },
      this.opts.env,
    );
    this.resolvedBin = downloaded;
    return downloaded;
  }

  /** Run any raw `incode` CLI arguments and capture exitCode/stdout/stderr. */
  async runRaw(
    args: string[],
    options?: { cwd?: string; timeoutMs?: number },
  ): Promise<IncodeExecResult> {
    const bin = await this.resolveBinary();
    try {
      const { stdout, stderr } = await execFileAsync(bin, args, {
        cwd: options?.cwd,
        timeout: options?.timeoutMs ?? this.opts.timeoutMs ?? 300_000,
        maxBuffer: 32 * 1024 * 1024,
        env: { ...process.env, ...(this.opts.env ?? {}) },
      });
      return { exitCode: 0, stdout, stderr };
    } catch (err: unknown) {
      const e = err as { code?: number | string; stdout?: string; stderr?: string; message?: string };
      if (typeof e.code === "number") {
        return { exitCode: e.code, stdout: e.stdout ?? "", stderr: e.stderr ?? "" };
      }
      throw new IncordBinaryError(e.message ?? `Failed executing incode ${args.join(" ")}`, {
        stdout: e.stdout,
        stderr: e.stderr,
        cause: err,
      });
    }
  }

  /** Run a single headless coding instruction (`incode -t <task> --output-format json`). */
  async runTask(task: string, options: IncodeRunTaskOptions = {}): Promise<IncodeTaskResult> {
    const args = buildTaskArgs(task, "json", options);
    const res = await this.runRaw(args, {
      cwd: options.workspace,
      timeoutMs: options.timeoutMs,
    });
    const trimmed = res.stdout.trim();
    if (!trimmed) {
      throw new IncordBinaryError(
        `incode -t returned empty stdout (exit ${res.exitCode}): ${res.stderr.trim()}`,
        { exitCode: res.exitCode, stdout: res.stdout, stderr: res.stderr },
      );
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch (err) {
      throw new IncordBinaryError(
        `incode -t emitted invalid JSON (exit ${res.exitCode}): ${trimmed.slice(0, 200)}`,
        { exitCode: res.exitCode, stdout: res.stdout, stderr: res.stderr, cause: err },
      );
    }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new IncordBinaryError("incode -t output was not a JSON object", {
        exitCode: res.exitCode,
        stdout: res.stdout,
        stderr: res.stderr,
      });
    }
    return parseIncodeTaskResult(parsed as Record<string, unknown>, res.exitCode, res.stderr);
  }

  /** Stream NDJSON events (`init`, `text`, `thinking`, `tool_use`, `tool_result`, `usage`, `result`). */
  async *streamTask(
    task: string,
    options: IncodeRunTaskOptions = {},
  ): AsyncGenerator<IncodeStreamEvent, void, void> {
    const bin = await this.resolveBinary();
    const args = buildTaskArgs(task, "stream-json", options);
    const child = spawn(bin, args, {
      cwd: options.workspace,
      env: { ...process.env, ...(this.opts.env ?? {}) },
      stdio: ["ignore", "pipe", "pipe"],
    });

    let stderr = "";
    child.stderr.setEncoding("utf8");
    child.stderr.on("data", (chunk: string) => {
      stderr += chunk;
    });

    const onAbort = () => {
      child.kill("SIGTERM");
    };
    options.signal?.addEventListener("abort", onAbort, { once: true });

    const timeoutHandle =
      options.timeoutMs !== undefined
        ? setTimeout(() => {
            child.kill("SIGTERM");
          }, options.timeoutMs)
        : undefined;

    try {
      const rl = createInterface({ input: child.stdout, crlfDelay: Infinity });
      for await (const line of rl) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        let parsed: unknown;
        try {
          parsed = JSON.parse(trimmed);
        } catch (err) {
          throw new IncordBinaryError(`Invalid NDJSON event from incode: ${trimmed.slice(0, 200)}`, {
            stderr,
            cause: err,
          });
        }
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          yield parsed as IncodeStreamEvent;
        }
      }
      const exitCode: number | null = await new Promise((resolve) => {
        if (child.exitCode !== null) resolve(child.exitCode);
        else child.once("close", (code) => resolve(code));
      });
      if (exitCode !== 0 && options.signal?.aborted) {
        throw new IncordBinaryError("incode streamTask aborted", { exitCode, stderr });
      }
    } finally {
      if (timeoutHandle) clearTimeout(timeoutHandle);
      options.signal?.removeEventListener("abort", onAbort);
    }
  }

  /** Run local code review (`incode review [--base <ref>]`). */
  review(options?: { workspace?: string; base?: string; timeoutMs?: number }): Promise<IncodeExecResult> {
    const args = ["review"];
    if (options?.base) args.push("--base", options.base);
    return this.runRaw(args, { cwd: options?.workspace, timeoutMs: options?.timeoutMs });
  }

  /** Inspect configured multi-key provider pool over Watchman/Inmem HTTP (`GET /v1/memory/agents/api-pool`). */
  apiPool(): Promise<Record<string, unknown>> {
    return this.http.request<Record<string, unknown>>("/v1/memory/agents/api-pool");
  }

  /** Read remaining provider credits over Watchman/Inmem HTTP (`GET /v1/memory/agents/incode/credits`). */
  credits(): Promise<Record<string, unknown>> {
    return this.http.request<Record<string, unknown>>("/v1/memory/agents/incode/credits");
  }

  /** Send a direct provider-pooled chat request (`POST /v1/memory/agents/api-pool/chat`). */
  poolChat(payload: Record<string, unknown>): Promise<Record<string, unknown>> {
    return this.http.request<Record<string, unknown>>("/v1/memory/agents/api-pool/chat", {
      method: "POST",
      body: payload,
    });
  }
}
