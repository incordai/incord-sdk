import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { ensureBinary, findLocalBinary } from "./binary.js";
import { IncordBinaryError } from "./errors.js";

const execFileAsync = promisify(execFile);

export interface WatchmanClientOptions {
  binaryPath?: string;
  version?: string;
  releaseRepo?: string;
  checksums?: Record<string, string>;
  downloadBase?: string;
  cacheDir?: string;
  timeoutMs?: number;
  env?: NodeJS.ProcessEnv;
}

export interface WatchmanRunOptions {
  workdir?: string;
  logDir?: string;
  harness?: string;
  model?: string;
  auditorModel?: string;
  fallbackModel?: string;
  effort?: string;
  idleTimeoutSecs?: number;
  retries?: number;
  enableAuditor?: boolean;
  ephemeralInmem?: boolean;
  timeoutMs?: number;
}

export interface WatchmanRunResult {
  exitCode: number;
  report: Record<string, unknown>;
  stdout: string;
  stderr: string;
}

/** Thin SDK wrapper around the unified headless `watchman` binary (all 6 connectors, setup, run, orch). */
export class WatchmanClient {
  private resolvedPath?: string;

  constructor(private readonly options: WatchmanClientOptions = {}) {}

  async resolveBinary(): Promise<string> {
    if (this.resolvedPath) return this.resolvedPath;
    const env = this.options.env ?? process.env;
    const local = findLocalBinary("watchman", { binaryPath: this.options.binaryPath, env });
    if (local) {
      this.resolvedPath = local;
      return local;
    }
    const resolved = await ensureBinary(
      {
        product: "watchman",
        version: this.options.version ?? "1.0.7",
        releaseRepo: this.options.releaseRepo ?? "incordai/Watchman",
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

  async runRaw(
    args: string[],
    options?: { cwd?: string; timeoutMs?: number },
  ): Promise<{ exitCode: number; stdout: string; stderr: string }> {
    const exe = await this.resolveBinary();
    try {
      const { stdout, stderr } = await execFileAsync(exe, args, {
        cwd: options?.cwd,
        timeout: options?.timeoutMs ?? this.options.timeoutMs ?? 3_600_000,
        env: this.options.env ?? process.env,
        maxBuffer: 32 * 1024 * 1024,
      });
      return { exitCode: 0, stdout, stderr };
    } catch (err: unknown) {
      const e = err as { code?: number | string; stdout?: string; stderr?: string; message?: string };
      if (typeof e.code === "number") {
        return { exitCode: e.code, stdout: e.stdout ?? "", stderr: e.stderr ?? "" };
      }
      throw new IncordBinaryError(`Failed to execute watchman: ${e.message ?? String(err)}`);
    }
  }

  async status(): Promise<Record<string, unknown>> {
    const res = await this.runRaw(["status", "--json"], { timeoutMs: 30_000 });
    if (res.exitCode !== 0) {
      throw new IncordBinaryError(`watchman status failed (${res.exitCode}): ${res.stderr.trim()}`);
    }
    return JSON.parse(res.stdout) as Record<string, unknown>;
  }

  installConnectors(options?: { fromDir?: string; baseUrl?: string }) {
    const args = ["install-connectors"];
    if (options?.fromDir) args.push("--from-dir", options.fromDir);
    if (options?.baseUrl) args.push("--base-url", options.baseUrl);
    return this.runRaw(args, { timeoutMs: 300_000 });
  }

  setup(jsonOutput = true) {
    return this.runRaw(jsonOutput ? ["setup", "--json"] : ["setup"], { timeoutMs: 60_000 });
  }

  async run(prompt: string, options: WatchmanRunOptions = {}): Promise<WatchmanRunResult> {
    const args = [
      "run",
      "--prompt",
      prompt,
      "--workdir",
      options.workdir ?? ".",
      "--harness",
      options.harness ?? "agy",
      "--model",
      options.model ?? "google/gemini-4-hydrogen",
      "--idle-timeout",
      String(options.idleTimeoutSecs ?? 300),
      "--retries",
      String(options.retries ?? 1),
      "--json",
    ];
    if (options.logDir) args.push("--log-dir", options.logDir);
    if (options.auditorModel) args.push("--auditor-model", options.auditorModel);
    if (options.fallbackModel) args.push("--fallback-model", options.fallbackModel);
    if (options.effort) args.push("--effort", options.effort);
    if (options.enableAuditor === false) args.push("--no-auditor");
    if (options.ephemeralInmem) args.push("--ephemeral-inmem");

    const res = await this.runRaw(args, { cwd: options.workdir, timeoutMs: options.timeoutMs });
    let report: Record<string, unknown> = {};
    if (res.stdout.trim()) {
      try {
        report = JSON.parse(res.stdout) as Record<string, unknown>;
      } catch {
        report = { raw_stdout: res.stdout };
      }
    }
    return { exitCode: res.exitCode, report, stdout: res.stdout, stderr: res.stderr };
  }
}
