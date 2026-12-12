import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { IncordBinaryError } from "./errors.js";

/** Engine binaries distributed as prebuilt signed archives (core source stays private). */
export type BinaryProduct =
  | "insi"
  | "inmem"
  | "incode"
  | "inveda"
  | "inagent"
  | "inbrowse"
  | "incu"
  | "insbx"
  | "watchman";

export interface BinarySpec {
  product: BinaryProduct;
  version: string;
  /** GitHub release repo (`owner/repo`) used when no custom downloadBase is supplied. */
  releaseRepo: string;
  /** Map of `<archiveName>` -> lowercase 64-char SHA-256 hex digest. */
  checksums?: Record<string, string>;
  /** Override download base URL (`https://...`) or local directory (for mirrors/offline tests). */
  downloadBase?: string;
  /** Override cache directory (defaults to XDG / LOCALAPPDATA / ~/.cache/incord/bin). */
  cacheDir?: string;
  /** Explicit binary path (bypasses download/cache when provided). */
  binaryPath?: string;
}

export type BinaryInstallOptions = Partial<Omit<BinarySpec, "product">>;

const TARGET_TABLE: Record<string, string> = {
  "linux-x64": "x86_64-unknown-linux-gnu",
  "linux-arm64": "aarch64-unknown-linux-gnu",
  "darwin-x64": "x86_64-apple-darwin",
  "darwin-arm64": "aarch64-apple-darwin",
  "win32-x64": "x86_64-pc-windows-msvc",
};

export function rustTarget(
  platform: NodeJS.Platform = process.platform,
  arch: string = process.arch,
): string | null {
  return TARGET_TABLE[`${platform}-${arch}`] ?? null;
}

export function archiveName(product: BinaryProduct, version: string, target: string): string {
  return `${product}-v${version}-${target}.tar.gz`;
}

export function executableName(
  product: BinaryProduct,
  platform: NodeJS.Platform = process.platform,
): string {
  return platform === "win32" ? `${product}.exe` : product;
}

export function sha256Hex(bytes: Buffer | Uint8Array): string {
  return crypto.createHash("sha256").update(bytes).digest("hex");
}

export function expectedSha256(checksums: Record<string, string> | undefined, fileName: string): string {
  const want = checksums?.[fileName];
  if (typeof want !== "string" || !/^[0-9a-f]{64}$/.test(want)) {
    throw new IncordBinaryError(`No pinned SHA-256 checksum for ${fileName}; refusing unverified download.`);
  }
  return want;
}

export function defaultCacheDir(env: NodeJS.ProcessEnv = process.env): string {
  if (env.INCORD_CACHE_DIR) {
    return env.INCORD_CACHE_DIR;
  }
  if (process.platform === "win32" && env.LOCALAPPDATA) {
    return path.join(env.LOCALAPPDATA, "incord", "bin");
  }
  const base = env.XDG_CACHE_HOME || path.join(os.homedir(), ".cache");
  return path.join(base, "incord", "bin");
}

function tarBinary(platform: NodeJS.Platform = process.platform, env: NodeJS.ProcessEnv = process.env): string {
  if (platform !== "win32") return "tar";
  const root = env.SystemRoot || env.SYSTEMROOT || "C:\\Windows";
  return path.join(root, "System32", "tar.exe");
}

function bundleAliases(product: BinaryProduct): BinaryProduct[] {
  if (product === "inbrowse") return ["inbrowse", "web-reader" as BinaryProduct];
  if (product === "inmem") return ["inmem", "incord-memory-service" as BinaryProduct];
  return [product];
}

/**
 * Standard Watchman Desktop & `~/.incord/bin` install locations where bundled sidecar binaries
 * (`insi`, `insbx`, `incode`, `incu`, `inmem`, `inagent`, `inveda`, `inbrowse`/`web-reader`) live
 * across macOS, Windows, and Linux.
 */
export function watchmanBundleCandidates(
  product: BinaryProduct,
  platform: NodeJS.Platform = process.platform,
  env: NodeJS.ProcessEnv = process.env,
): string[] {
  const exes = bundleAliases(product).map((name) => executableName(name, platform));
  const home = env.HOME || env.USERPROFILE || os.homedir();
  const dirs: string[] = [path.join(home, ".incord", "bin")];

  if (platform === "darwin") {
    dirs.push(
      "/Applications/Watchman.app/Contents/MacOS",
      path.join(home, "Applications", "Watchman.app", "Contents", "MacOS"),
    );
  } else if (platform === "win32") {
    if (env.LOCALAPPDATA) {
      dirs.push(
        path.join(env.LOCALAPPDATA, "Watchman"),
        path.join(env.LOCALAPPDATA, "Programs", "Watchman"),
      );
    }
    if (env.ProgramFiles) {
      dirs.push(path.join(env.ProgramFiles, "Watchman"));
    }
    if (env["ProgramFiles(x86)"]) {
      dirs.push(path.join(env["ProgramFiles(x86)"], "Watchman"));
    }
  } else {
    dirs.push(path.join(home, ".local", "bin"), "/usr/local/bin", "/usr/bin");
  }

  return dirs.flatMap((d) => exes.map((exe) => path.join(d, exe)));
}

/**
 * Locate a local binary on explicit path, product env override (`INCORD_INSI_BIN`, etc.),
 * system PATH, or Watchman Desktop's bundled sidecar directory. Returns null if not installed.
 */
export function findLocalBinary(
  product: BinaryProduct,
  options?: { binaryPath?: string; env?: NodeJS.ProcessEnv },
): string | null {
  const env = options?.env ?? process.env;
  const exe = executableName(product);

  const envKey = `INCORD_${product.toUpperCase()}_BIN`;
  const candidates = [
    options?.binaryPath,
    env[envKey],
    env[`${product.toUpperCase()}_BIN`],
  ].filter((p): p is string => typeof p === "string" && p.trim().length > 0);

  for (const candidate of candidates) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      return candidate;
    }
  }

  const aliases = bundleAliases(product).map((name) => executableName(name));
  const pathDirs = (env.PATH ?? env.Path ?? "").split(path.delimiter).filter(Boolean);
  for (const dir of pathDirs) {
    for (const aliasExe of aliases) {
      const full = path.join(dir, aliasExe);
      if (fs.existsSync(full) && fs.statSync(full).isFile()) {
        return full;
      }
    }
  }

  if (env.INCORD_DISABLE_WATCHMAN_DISCOVERY !== "1") {
    for (const bundled of watchmanBundleCandidates(product, process.platform, env)) {
      if (fs.existsSync(bundled) && fs.statSync(bundled).isFile()) {
        return bundled;
      }
    }
  }

  return null;
}

/**
 * Ensure a SHA-256 verified engine binary exists on disk, downloading and
 * atomically staging it into the local cache on first use.
 *
 * Security invariants:
 * - Never executes an archive without a pinned 64-hex SHA-256 match.
 * - Only accepts `https://` URLs or a local directory mirror.
 * - Rejects archives containing path traversal (`..`), extra files, or unexpected names.
 */
export async function ensureBinary(
  spec: BinarySpec,
  env: NodeJS.ProcessEnv = process.env,
): Promise<string> {
  const existing = findLocalBinary(spec.product, { binaryPath: spec.binaryPath, env });
  if (existing) {
    return existing;
  }

  const target = rustTarget();
  if (!target) {
    throw new IncordBinaryError(
      `Unsupported platform ${process.platform}-${process.arch} for ${spec.product}.`,
    );
  }

  const cacheRoot = spec.cacheDir ?? defaultCacheDir(env);
  const exe = executableName(spec.product);
  const destination = path.join(cacheRoot, spec.product, spec.version, target, exe);
  if (fs.existsSync(destination) && fs.statSync(destination).isFile()) {
    return destination;
  }

  const fileName = archiveName(spec.product, spec.version, target);
  const want = expectedSha256(spec.checksums, fileName);
  const downloadBase =
    spec.downloadBase ??
    env[`INCORD_${spec.product.toUpperCase()}_DOWNLOAD_BASE`] ??
    env.INCORD_DOWNLOAD_BASE ??
    `https://github.com/${spec.releaseRepo}/releases/download/v${spec.version}`;

  let bytes: Buffer;
  if (downloadBase.startsWith("https://")) {
    const resp = await fetch(`${downloadBase.replace(/\/+$/, "")}/${fileName}`, {
      headers: { "User-Agent": `incord-sdk-ts/${spec.version}` },
    });
    if (!resp.ok) {
      throw new IncordBinaryError(
        `Failed to download ${fileName}: HTTP ${resp.status} ${resp.statusText}`,
      );
    }
    bytes = Buffer.from(await resp.arrayBuffer());
  } else if (downloadBase.includes("://")) {
    throw new IncordBinaryError(`Only https:// URLs or a local directory are permitted: ${downloadBase}`);
  } else {
    const localArchive = path.join(downloadBase, fileName);
    if (!fs.existsSync(localArchive)) {
      throw new IncordBinaryError(`Archive not found in local mirror: ${localArchive}`);
    }
    bytes = fs.readFileSync(localArchive);
  }

  const got = sha256Hex(bytes);
  if (got !== want) {
    throw new IncordBinaryError(
      `${fileName}: SHA-256 mismatch (got ${got}, expected ${want}); refusing to install.`,
    );
  }

  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), `incord-${spec.product}-`));
  try {
    const archivePath = path.join(workDir, fileName);
    fs.writeFileSync(archivePath, bytes);

    const tar = tarBinary(process.platform, env);
    const listOut = execFileSync(tar, ["-tzf", archivePath], { encoding: "utf8" });
    const members = listOut
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    if (members.length !== 1 || members[0] !== exe || members[0].includes("..") || path.isAbsolute(members[0])) {
      throw new IncordBinaryError(
        `${fileName} must contain only the single binary ${exe} (got: ${members.join(", ")})`,
      );
    }

    const extractDir = path.join(workDir, "out");
    fs.mkdirSync(extractDir, { recursive: true });
    execFileSync(tar, ["-xzf", archivePath, "-C", extractDir, exe]);

    const extracted = path.join(extractDir, exe);
    if (!fs.existsSync(extracted) || !fs.statSync(extracted).isFile()) {
      throw new IncordBinaryError(`${fileName} did not extract ${exe}`);
    }

    fs.mkdirSync(path.dirname(destination), { recursive: true });
    const staged = path.join(path.dirname(destination), `.${exe}.${process.pid}.${Date.now()}.part`);
    fs.copyFileSync(extracted, staged);
    if (process.platform !== "win32") {
      fs.chmodSync(staged, 0o755);
    }
    try {
      fs.renameSync(staged, destination);
    } catch {
      if (!fs.existsSync(destination)) {
        throw new IncordBinaryError(`Failed to publish ${destination}`);
      }
      fs.rmSync(staged, { force: true });
    }
    return destination;
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true });
  }
}
