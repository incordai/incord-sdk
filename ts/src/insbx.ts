import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { BinaryInstallOptions, ensureBinary, findLocalBinary } from "./binary.js";
import { IncordBinaryError } from "./errors.js";
import { defaultLoopbackUrl, HttpClientOptions, HttpTransport } from "./http.js";

const execFileAsync = promisify(execFile);

export type InsbxNetworkMode = "deny" | "proxy" | "allow";
export type InsbxFsMode = "off" | "read-only" | "workspace-write";

export interface InsbxClientOptions extends BinaryInstallOptions, Omit<HttpClientOptions, "baseUrl"> {
  /** Base URL of `insbx http` (default: INSBX_HTTP_ADDR or http://127.0.0.1:9190). */
  baseUrl?: string;
  /** Default command timeout in milliseconds (default: 120_000). */
  timeoutMs?: number;
  /** Optional override environment variables passed to `insbx`. */
  env?: NodeJS.ProcessEnv;
}

export interface InsbxCreateSandboxRequest {
  network?: InsbxNetworkMode;
  allow_hosts?: string[];
}

export interface InsbxRunRequest {
  command?: string[];
  script?: string;
  interpreter?: string;
  stdin?: string;
  cwd?: string;
  timeout_secs?: number;
}

export interface InsbxExecResult {
  exitCode: number;
  stdout: string;
  stderr: string;
}

/**
 * Thin client for Incord `insbx` (OS-confined sandboxes over 0-MCP loopback HTTP `:9190` or signed CLI).
 */
export class InsbxClient {
  private readonly options: InsbxClientOptions;
  private readonly http: HttpTransport;
  private resolvedPath?: string;

  constructor(options: InsbxClientOptions = {}) {
    this.options = options;
    this.http = new HttpTransport({
      baseUrl: options.baseUrl ?? defaultLoopbackUrl("INSBX_HTTP_ADDR", "http://127.0.0.1:9190", options.env),
      apiKey: options.apiKey,
      bearerToken: options.bearerToken,
      timeoutMs: options.timeoutMs ?? 60_000,
      maxRetries: options.maxRetries,
      retryBaseDelayMs: options.retryBaseDelayMs,
      headers: options.headers,
      fetchImpl: options.fetchImpl,
    });
  }

  /** Resolve a local `insbx` binary or install the SHA-256 verified binary archive. */
  async resolveBinary(): Promise<string> {
    if (this.resolvedPath) return this.resolvedPath;
    const env = this.options.env ?? process.env;
    const local = findLocalBinary("insbx", { binaryPath: this.options.binaryPath, env });
    if (local) {
      this.resolvedPath = local;
      return local;
    }
    const resolved = await ensureBinary(
      {
        product: "insbx",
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

  /** Query `insbx http` liveness and operator ceilings (`GET /v1/health`). */
  health(): Promise<Record<string, unknown>> {
    return this.http.request<Record<string, unknown>>("/v1/health");
  }

  /** Inspect what the host OS can enforce (`GET /v1/doctor`). */
  doctor(): Promise<Record<string, unknown>> {
    return this.http.request<Record<string, unknown>>("/v1/doctor");
  }

  /** Check what the host enforces for a sandbox policy (`POST /v1/check`). */
  checkPolicy(policy: Record<string, unknown> = {}): Promise<Record<string, unknown>> {
    return this.http.request<Record<string, unknown>>("/v1/check", {
      method: "POST",
      body: policy,
    });
  }

  /** List all `insbx` tools (`GET /v1/tools`). */
  listTools(): Promise<Record<string, unknown>> {
    return this.http.request<Record<string, unknown>>("/v1/tools");
  }

  /** Call one `insbx` tool directly (`POST /v1/tools/{name}`). */
  callTool(name: string, args: Record<string, unknown> = {}): Promise<Record<string, unknown>> {
    return this.http.request<Record<string, unknown>>(`/v1/tools/${encodeURIComponent(name)}`, {
      method: "POST",
      body: args,
    });
  }

  /** Call one `insbx` tool via unified dispatcher (`POST /v1/call`). */
  call(tool: string, args: Record<string, unknown> = {}): Promise<Record<string, unknown>> {
    return this.http.request<Record<string, unknown>>("/v1/call", {
      method: "POST",
      body: { tool, arguments: args },
    });
  }

  /** Create an isolated sandbox directory (`POST /v1/sandboxes`). */
  createSandbox(req: InsbxCreateSandboxRequest = {}): Promise<Record<string, unknown>> {
    return this.http.request<Record<string, unknown>>("/v1/sandboxes", {
      method: "POST",
      body: req,
    });
  }

  /** Fetch enforcement details and folder metadata for one sandbox (`GET /v1/sandboxes/{id}`). */
  getSandbox(id: string): Promise<Record<string, unknown>> {
    return this.http.request<Record<string, unknown>>(`/v1/sandboxes/${encodeURIComponent(id)}`);
  }

  /** Destroy a sandbox and remove its directory (`DELETE /v1/sandboxes/{id}`). */
  destroySandbox(id: string): Promise<Record<string, unknown>> {
    return this.http.request<Record<string, unknown>>(`/v1/sandboxes/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
  }

  /** Execute a command argv list or script inside a sandbox (`POST /v1/sandboxes/{id}/run`). */
  runInSandbox(id: string, req: InsbxRunRequest): Promise<Record<string, unknown>> {
    return this.http.request<Record<string, unknown>>(
      `/v1/sandboxes/${encodeURIComponent(id)}/run`,
      {
        method: "POST",
        body: req,
      },
    );
  }

  /** Read a file inside a sandbox (`GET /v1/sandboxes/{id}/files`). */
  readFile(id: string, filePath: string, maxBytes?: number): Promise<Record<string, unknown>> {
    return this.http.request<Record<string, unknown>>(
      `/v1/sandboxes/${encodeURIComponent(id)}/files`,
      {
        query: { path: filePath, max_bytes: maxBytes },
      },
    );
  }

  /** Write a file inside a sandbox (`POST /v1/sandboxes/{id}/files`). */
  writeFile(
    id: string,
    filePath: string,
    content: string,
    opts?: { executable?: boolean },
  ): Promise<Record<string, unknown>> {
    return this.http.request<Record<string, unknown>>(
      `/v1/sandboxes/${encodeURIComponent(id)}/files`,
      {
        method: "POST",
        body: { path: filePath, content, ...(opts?.executable !== undefined ? { executable: opts.executable } : {}) },
      },
    );
  }

  /** List entries inside a sandbox directory (`sandbox_list`). */
  listFiles(id: string, filePath?: string): Promise<Record<string, unknown>> {
    return this.callTool("sandbox_list", { id, ...(filePath ? { path: filePath } : {}) });
  }

  /** Gracefully stop the running `insbx http` server (`POST /v1/stop`). */
  stop(): Promise<Record<string, unknown>> {
    return this.http.request<Record<string, unknown>>("/v1/stop", {
      method: "POST",
      body: {},
    });
  }

  /** Run raw `insbx` CLI arguments and capture stdout/stderr. */
  async runRaw(
    args: string[],
    opts?: { cwd?: string; timeoutMs?: number },
  ): Promise<InsbxExecResult> {
    const bin = await this.resolveBinary();
    const env = { ...process.env, ...(this.options.env ?? {}) };
    try {
      const { stdout, stderr } = await execFileAsync(bin, args, {
        cwd: opts?.cwd,
        env,
        timeout: opts?.timeoutMs ?? this.options.timeoutMs ?? 120_000,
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
      throw new IncordBinaryError(`Failed executing insbx ${args.join(" ")}: ${e.message}`, {
        stdout: e.stdout,
        stderr: e.stderr,
        cause: err,
      });
    }
  }

  /** Inspect host sandbox enforcement capabilities via CLI (`insbx doctor`). */
  doctorCli(): Promise<InsbxExecResult> {
    return this.runRaw(["doctor"]);
  }

  /** Execute one command directly under an inline `insbx run` sandbox policy. */
  runCommand(
    command: string[],
    opts?: {
      fs?: InsbxFsMode;
      write?: string[];
      net?: InsbxNetworkMode;
      allowHosts?: string[];
      wallSecs?: number;
      cwd?: string;
      bestEffort?: boolean;
      quiet?: boolean;
      timeoutMs?: number;
    },
  ): Promise<InsbxExecResult> {
    const args = ["run"];
    if (opts?.fs) args.push("--fs", opts.fs);
    if (opts?.write) {
      for (const w of opts.write) args.push("-w", w);
    }
    if (opts?.net) args.push("--net", opts.net);
    if (opts?.allowHosts) {
      for (const h of opts.allowHosts) args.push("--allow-host", h);
    }
    if (opts?.wallSecs !== undefined) args.push("--wall", String(opts.wallSecs));
    if (opts?.cwd) args.push("--cwd", opts.cwd);
    if (opts?.bestEffort) args.push("--best-effort");
    if (opts?.quiet) args.push("--quiet");
    args.push("--", ...command);
    return this.runRaw(args, { cwd: opts?.cwd, timeoutMs: opts?.timeoutMs });
  }
}
