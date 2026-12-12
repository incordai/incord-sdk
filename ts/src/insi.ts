import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { ensureBinary, findLocalBinary } from "./binary.js";
import { IncordBinaryError } from "./errors.js";
import { defaultLoopbackUrl, HttpClientOptions, HttpTransport } from "./http.js";

const execFileAsync = promisify(execFile);

export type InsiCheckStage = "all" | "tests" | "security";

export interface InsiClientOptions extends Omit<HttpClientOptions, "baseUrl"> {
  /** Base URL of `insi http` (default: INSI_HTTP_ADDR or http://127.0.0.1:9184). */
  baseUrl?: string;
  /** Explicit path to the prebuilt `insi` executable (optional; auto-discovered from env/PATH/cache). */
  binaryPath?: string;
  /** Pinned release version used when auto-downloading the signed binary. */
  version?: string;
  /** Release repository hosting prebuilt binaries (default: `incordai/insi`). */
  releaseRepo?: string;
  /** Map of archive filename -> pinned 64-char SHA-256 hex digest (required for auto-download). */
  checksums?: Record<string, string>;
  /** Custom mirror URL (`https://...`) or local folder for binary archives. */
  downloadBase?: string;
  /** Custom binary cache directory. */
  cacheDir?: string;
  /** Default execution timeout in milliseconds (default: 180_000). */
  timeoutMs?: number;
  /** Environment variables forwarded to `insi` invocations. */
  env?: NodeJS.ProcessEnv;
}

export interface InsiCheckReport {
  passed: boolean;
  findings: string[];
  notes: string[];
}

export interface InsiExecResult {
  exitCode: number;
  stdout: string;
  stderr: string;
}

export interface InsiCiOptions {
  repo?: string;
  workflow?: string;
  job?: string;
  allJobs?: boolean;
  strict?: boolean;
  timeoutSecs?: number;
}

export interface InsiDoctorOptions {
  repo?: string;
  work?: string;
  markdown?: boolean;
}

export interface InsiContextOptions {
  repo?: string;
  topic?: string;
  query?: string;
  limit?: number;
  noCi?: boolean;
}

/**
 * Thin SDK wrapper around the prebuilt `insi` binary and `insi http` (`:9184`, 0-MCP).
 * Ships zero Rust engine internals — resolves a local or SHA-256 verified binary
 * and exposes typed methods for deterministic verification (`check`, `ci`, `doctor`, `context`).
 */
export class InsiClient {
  private readonly opts: InsiClientOptions;
  private readonly http: HttpTransport;
  private resolvedBin: string | null = null;

  constructor(options: InsiClientOptions = {}) {
    this.opts = options;
    this.http = new HttpTransport({
      baseUrl: options.baseUrl ?? defaultLoopbackUrl("INSI_HTTP_ADDR", "http://127.0.0.1:9184", options.env),
      apiKey: options.apiKey,
      bearerToken: options.bearerToken,
      timeoutMs: options.timeoutMs ?? 30_000,
      maxRetries: options.maxRetries,
      retryBaseDelayMs: options.retryBaseDelayMs,
      headers: options.headers,
      fetchImpl: options.fetchImpl,
    });
  }

  /** Resolve or lazily download the verified `insi` binary path. */
  async resolveBinary(): Promise<string> {
    if (this.resolvedBin) return this.resolvedBin;
    const local = findLocalBinary("insi", {
      binaryPath: this.opts.binaryPath,
      env: this.opts.env,
    });
    if (local) {
      this.resolvedBin = local;
      return local;
    }
    const downloaded = await ensureBinary(
      {
        product: "insi",
        version: this.opts.version ?? "0.1.0",
        releaseRepo: this.opts.releaseRepo ?? "incordai/insi",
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

  /** Run any raw `insi` subcommand and capture exitCode/stdout/stderr without throwing on non-zero exit. */
  async runRaw(
    args: string[],
    options?: { cwd?: string; timeoutMs?: number },
  ): Promise<InsiExecResult> {
    const bin = await this.resolveBinary();
    try {
      const { stdout, stderr } = await execFileAsync(bin, args, {
        cwd: options?.cwd,
        timeout: options?.timeoutMs ?? this.opts.timeoutMs ?? 180_000,
        maxBuffer: 16 * 1024 * 1024,
        env: { ...process.env, ...(this.opts.env ?? {}) },
      });
      return { exitCode: 0, stdout, stderr };
    } catch (err: unknown) {
      const e = err as { code?: number | string; stdout?: string; stderr?: string; message?: string };
      if (typeof e.code === "number") {
        return {
          exitCode: e.code,
          stdout: e.stdout ?? "",
          stderr: e.stderr ?? "",
        };
      }
      throw new IncordBinaryError(e.message ?? `Failed executing insi ${args.join(" ")}`, {
        stdout: e.stdout,
        stderr: e.stderr,
        cause: err,
      });
    }
  }

  /**
   * Run deterministic zero-AI pre-audit verification (`insi check --repo <dir> --json`).
   * Parses and returns the structured `InsiCheckReport` even when findings fail the gate (exit code 1).
   */
  async check(
    repo: string,
    options?: { stage?: InsiCheckStage; requireCommitted?: boolean; timeoutMs?: number },
  ): Promise<InsiCheckReport> {
    const args = ["check", "--repo", repo];
    if (options?.stage) args.push("--stage", options.stage);
    if (options?.requireCommitted) args.push("--require-committed");
    args.push("--json");
    const res = await this.runRaw(args, { timeoutMs: options?.timeoutMs });
    return parseCheckJson(res);
  }

  /**
   * Run deterministic zero-AI pre-audit verification inside a running Docker container
   * (`insi check --docker <cid> --workdir <dir> --json`).
   */
  async checkDocker(
    containerId: string,
    options?: { workdir?: string; stage?: InsiCheckStage; requireCommitted?: boolean; timeoutMs?: number },
  ): Promise<InsiCheckReport> {
    const args = ["check", "--docker", containerId];
    if (options?.workdir) {
      args.push("--workdir", options.workdir);
    }
    if (options?.stage) {
      args.push("--stage", options.stage);
    }
    if (options?.requireCommitted) {
      args.push("--require-committed");
    }
    args.push("--json");
    const res = await this.runRaw(args, { timeoutMs: options?.timeoutMs });
    return parseCheckJson(res);
  }

  /** Manage `.insi/config.toml` from CLI (`insi config <path|show|get|set|price> ...`). */
  config(
    action: string,
    argsTail: string[] = [],
    options?: { repo?: string; timeoutMs?: number },
  ): Promise<InsiExecResult> {
    const args = ["config", action, ...argsTail];
    if (options?.repo) args.push("--repo", options.repo);
    return this.runRaw(args, { timeoutMs: options?.timeoutMs });
  }

  /** Query `insi http` liveness (`GET /v1/health`). */
  httpHealth(): Promise<Record<string, unknown>> {
    return this.http.request<Record<string, unknown>>("/v1/health");
  }

  /** Inspect host & repo health via `insi http` (`GET /v1/doctor`). */
  httpDoctor(): Promise<Record<string, unknown>> {
    return this.http.request<Record<string, unknown>>("/v1/doctor");
  }

  /** Run deterministic pre-audit verification via `insi http` (`POST /v1/check`). */
  httpCheck(req: {
    repo?: string;
    docker?: string;
    workdir?: string;
    stage?: InsiCheckStage;
    require_committed?: boolean;
  } = {}): Promise<InsiCheckReport> {
    return this.http.request<InsiCheckReport>("/v1/check", { method: "POST", body: req });
  }

  /** List advisory tools exposed by `insi http` (`GET /v1/tools`). */
  httpTools(): Promise<Record<string, unknown>> {
    return this.http.request<Record<string, unknown>>("/v1/tools");
  }

  /** Call one advisory tool directly over `insi http` (`POST /v1/tools/{name}`). */
  httpCallTool(name: string, args: Record<string, unknown> = {}): Promise<Record<string, unknown>> {
    return this.http.request<Record<string, unknown>>(`/v1/tools/${encodeURIComponent(name)}`, {
      method: "POST",
      body: args,
    });
  }

  /** Call one advisory tool via unified dispatcher (`POST /v1/call`). */
  httpCall(name: string, args: Record<string, unknown> = {}): Promise<Record<string, unknown>> {
    return this.http.request<Record<string, unknown>>("/v1/call", {
      method: "POST",
      body: { name, arguments: args },
    });
  }

  /** Fetch verified lesson briefing over `insi http` (`POST /v1/briefing`). */
  httpBriefing(req: {
    topic?: string;
    before?: string;
    max_chars?: number;
  } = {}): Promise<Record<string, unknown>> {
    return this.http.request<Record<string, unknown>>("/v1/briefing", { method: "POST", body: req });
  }

  /** Match lessons against normalized error text over `insi http` (`POST /v1/lessons/match`). */
  httpLessonsMatch(req: { error: string; topic?: string }): Promise<Record<string, unknown>> {
    return this.http.request<Record<string, unknown>>("/v1/lessons/match", {
      method: "POST",
      body: req,
    });
  }

  /** Fetch outside context over `insi http` (`POST /v1/context`). */
  httpContext(req: { topic?: string; query?: string } = {}): Promise<Record<string, unknown>> {
    return this.http.request<Record<string, unknown>>("/v1/context", { method: "POST", body: req });
  }

  /** Gracefully stop the running `insi http` server (`POST /v1/stop`). */
  httpStop(): Promise<Record<string, unknown>> {
    return this.http.request<Record<string, unknown>>("/v1/stop", { method: "POST", body: {} });
  }

  /** Run the repository's own GitHub workflow steps locally (`insi ci --json`). */
  async ci(options: InsiCiOptions = {}): Promise<{ passed: boolean; report: unknown; raw: InsiExecResult }> {
    const args = ["ci", "--json"];
    if (options.repo) args.push("--repo", options.repo);
    if (options.workflow) args.push("--workflow", options.workflow);
    if (options.job) args.push("--job", options.job);
    if (options.allJobs) args.push("--all-jobs");
    if (options.strict) args.push("--strict");
    if (options.timeoutSecs !== undefined) args.push("--timeout-secs", String(options.timeoutSecs));

    const raw = await this.runRaw(args);
    let report: unknown = raw.stdout;
    try {
      report = JSON.parse(raw.stdout);
    } catch {
      // Keep raw stdout if CLI emitted plain text on early configuration error.
    }
    return { passed: raw.exitCode === 0, report, raw };
  }

  /** Run environment & repository health diagnostics (`insi doctor`). */
  async doctor(options: InsiDoctorOptions = {}): Promise<InsiExecResult> {
    const args = ["doctor"];
    if (options.repo) args.push("--repo", options.repo);
    if (options.work) args.push("--work", options.work);
    if (options.markdown) args.push("--markdown");
    return this.runRaw(args);
  }

  /** Gather repository docs, failed CI runs, and runtime errors for a topic (`insi context`). */
  async context(options: InsiContextOptions = {}): Promise<InsiExecResult> {
    const args = ["context"];
    if (options.repo) args.push("--repo", options.repo);
    if (options.topic) args.push("--topic", options.topic);
    if (options.query) args.push("--query", options.query);
    if (options.limit !== undefined) args.push("--limit", String(options.limit));
    if (options.noCi) args.push("--no-ci");
    return this.runRaw(args);
  }
}

function parseCheckJson(res: InsiExecResult): InsiCheckReport {
  const trimmed = res.stdout.trim();
  if (!trimmed) {
    throw new IncordBinaryError(
      `insi check returned empty stdout (exit ${res.exitCode}): ${res.stderr.trim()}`,
      { exitCode: res.exitCode, stdout: res.stdout, stderr: res.stderr },
    );
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch (err) {
    throw new IncordBinaryError(
      `insi check emitted invalid JSON (exit ${res.exitCode}): ${trimmed.slice(0, 200)}`,
      { exitCode: res.exitCode, stdout: res.stdout, stderr: res.stderr, cause: err },
    );
  }
  const obj = parsed as Partial<InsiCheckReport>;
  if (typeof obj.passed !== "boolean" || !Array.isArray(obj.findings) || !Array.isArray(obj.notes)) {
    throw new IncordBinaryError("insi check JSON did not match CheckReport schema", {
      exitCode: res.exitCode,
      stdout: res.stdout,
      stderr: res.stderr,
    });
  }
  return {
    passed: obj.passed,
    findings: obj.findings.map(String),
    notes: obj.notes.map(String),
  };
}
