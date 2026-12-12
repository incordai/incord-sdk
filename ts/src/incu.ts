import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { BinaryInstallOptions, ensureBinary, findLocalBinary } from "./binary.js";
import { IncordBinaryError } from "./errors.js";
import { defaultLoopbackUrl, HttpClientOptions, HttpTransport } from "./http.js";

const execFileAsync = promisify(execFile);

export interface IncuClientOptions extends BinaryInstallOptions, Omit<HttpClientOptions, "baseUrl"> {
  /** Base URL of `incu http` (default: INCU_HTTP_ADDR or http://127.0.0.1:9189). */
  baseUrl?: string;
  /** Default execution timeout in milliseconds (default: 60_000). */
  timeoutMs?: number;
  /** Optional override environment variables passed to `incu`. */
  env?: NodeJS.ProcessEnv;
}

export interface IncuExecResult {
  exitCode: number;
  stdout: string;
  stderr: string;
}

/**
 * Thin client for Incord `incu` (computer use over 0-MCP loopback HTTP `:9189` or signed CLI).
 */
export class IncuClient {
  private readonly options: IncuClientOptions;
  private readonly http: HttpTransport;
  private resolvedPath?: string;

  constructor(options: IncuClientOptions = {}) {
    this.options = options;
    this.http = new HttpTransport({
      baseUrl: options.baseUrl ?? defaultLoopbackUrl("INCU_HTTP_ADDR", "http://127.0.0.1:9189", options.env),
      apiKey: options.apiKey,
      bearerToken: options.bearerToken,
      timeoutMs: options.timeoutMs ?? 30_000,
      maxRetries: options.maxRetries,
      retryBaseDelayMs: options.retryBaseDelayMs,
      headers: options.headers,
      fetchImpl: options.fetchImpl,
    });
  }

  /** Resolve a local `incu` binary or install the SHA-256 verified binary archive. */
  async resolveBinary(): Promise<string> {
    if (this.resolvedPath) return this.resolvedPath;
    const env = this.options.env ?? process.env;
    const local = findLocalBinary("incu", { binaryPath: this.options.binaryPath, env });
    if (local) {
      this.resolvedPath = local;
      return local;
    }
    const resolved = await ensureBinary(
      {
        product: "incu",
        version: this.options.version ?? "0.1.0",
        releaseRepo: this.options.releaseRepo ?? "incordai/Incode",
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

  /** Query `incu http` liveness (`GET /v1/health`). */
  health(): Promise<Record<string, unknown>> {
    return this.http.request<Record<string, unknown>>("/v1/health");
  }

  /** List all desktop automation & routine tools (`GET /v1/tools`). */
  listTools(): Promise<Record<string, unknown>> {
    return this.http.request<Record<string, unknown>>("/v1/tools");
  }

  /** Execute one `incu` tool over HTTP (`POST /v1/tools/{name}`). */
  callTool(name: string, args: Record<string, unknown> = {}): Promise<Record<string, unknown>> {
    return this.http.request<Record<string, unknown>>(`/v1/tools/${encodeURIComponent(name)}`, {
      method: "POST",
      body: args,
    });
  }

  /** Execute one `incu` tool via unified dispatcher (`POST /v1/call`). */
  call(tool: string, args: Record<string, unknown> = {}): Promise<Record<string, unknown>> {
    return this.http.request<Record<string, unknown>>("/v1/call", {
      method: "POST",
      body: { tool, arguments: args },
    });
  }

  /** Gracefully stop the running `incu http` desktop server (`POST /v1/stop`). */
  stop(): Promise<Record<string, unknown>> {
    return this.http.request<Record<string, unknown>>("/v1/stop", {
      method: "POST",
      body: {},
    });
  }

  /** List top-level desktop windows (`list_windows`). */
  listWindows(): Promise<Record<string, unknown>> {
    return this.callTool("list_windows", {});
  }

  /** Capture a desktop/window screenshot (`screenshot`). */
  screenshot(args: Record<string, unknown> = {}): Promise<Record<string, unknown>> {
    return this.callTool("screenshot", args);
  }

  /** List learned UI routines (`routine_list`). */
  routineList(): Promise<Record<string, unknown>> {
    return this.callTool("routine_list", {});
  }

  /** Preview which saved routine a phrase matches (`routine_match`). */
  routineMatch(phrase: string): Promise<Record<string, unknown>> {
    return this.callTool("routine_match", { phrase });
  }

  /** Run raw `incu` CLI arguments and capture stdout/stderr. */
  async runRaw(
    args: string[],
    opts?: { cwd?: string; timeoutMs?: number },
  ): Promise<IncuExecResult> {
    const bin = await this.resolveBinary();
    const env = { ...process.env, ...(this.options.env ?? {}) };
    try {
      const { stdout, stderr } = await execFileAsync(bin, args, {
        cwd: opts?.cwd,
        env,
        timeout: opts?.timeoutMs ?? this.options.timeoutMs ?? 60_000,
        maxBuffer: 16 * 1024 * 1024,
      });
      return { exitCode: 0, stdout, stderr };
    } catch (err) {
      const e = err as NodeJS.ErrnoException & {
        code?: number | string;
        stdout?: string;
        stderr?: string;
      };
      if (typeof e.code === "number") {
        return { exitCode: e.code, stdout: e.stdout ?? "", stderr: e.stderr ?? "" };
      }
      throw new IncordBinaryError(`Failed executing incu ${args.join(" ")}: ${e.message}`, {
        stdout: e.stdout,
        stderr: e.stderr,
        cause: err,
      });
    }
  }

  /** Request a permanent stop for a desktop automation journal (`incu stop`). */
  stopCli(opts?: { journal?: string; workspace?: string }): Promise<IncuExecResult> {
    const args = ["stop"];
    if (opts?.journal) args.push("--journal", opts.journal);
    if (opts?.workspace) args.push("--workspace", opts.workspace);
    return this.runRaw(args);
  }
}
