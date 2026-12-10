import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { ensureBinary, findLocalBinary } from "./binary.js";
import { IncordBinaryError } from "./errors.js";

const execFileAsync = promisify(execFile);

export interface InbrowseClientOptions {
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

/** Thin SDK wrapper around the headless `inbrowse` binary (research, fetch, scrape, extract). */
export class InbrowseClient {
  private resolvedPath?: string;

  constructor(private readonly options: InbrowseClientOptions = {}) {}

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
        version: this.options.version ?? "0.1.0",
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
    options?: { allowPrivateNetwork?: boolean; stealth?: boolean; timeoutMs?: number },
  ): Promise<InbrowseExecResult> {
    const args: string[] = [];
    if (options?.allowPrivateNetwork) args.push("--allow-private-network");
    if (options?.stealth) args.push("--stealth");
    args.push("fetch", url);
    return this.runRaw(args, { timeoutMs: options?.timeoutMs });
  }
}
