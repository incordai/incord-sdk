<p align="center">
  <a href="https://incord.ai/docs">
    <img src="https://raw.githubusercontent.com/incordai/incord-sdk/main/assets/banner-ts.svg" alt="Incord SDK for JavaScript / TypeScript" width="100%" />
  </a>
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/@incordai/sdk"><img src="https://img.shields.io/npm/v/@incordai/sdk?color=2dd4bf&label=npm" alt="npm version" /></a>
  <a href="https://www.npmjs.com/package/@incordai/sdk"><img src="https://img.shields.io/badge/dependencies-0-10b981" alt="Zero dependencies" /></a>
  <a href="https://github.com/incordai/incord-sdk/blob/main/LICENSE"><img src="https://img.shields.io/badge/license-MIT-3b82f6" alt="MIT License" /></a>
  <a href="https://incord.ai/benchmarks/"><img src="https://img.shields.io/badge/benchmarks-Terminal--Bench%204.1-d97757" alt="Watchman Benchmarks" /></a>
  <a href="https://incord.ai/download"><img src="https://img.shields.io/badge/Watchman-Desktop%20%26%20CLI-f59e0b" alt="Download Watchman" /></a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Watchman-d97757?style=flat-square" alt="Watchman" />
  <img src="https://img.shields.io/badge/Inmem-8b5cf6?style=flat-square" alt="Inmem" />
  <img src="https://img.shields.io/badge/Insi-10b981?style=flat-square" alt="Insi" />
  <img src="https://img.shields.io/badge/Insbx-6366f1?style=flat-square" alt="Insbx" />
  <img src="https://img.shields.io/badge/Inveda-f59e0b?style=flat-square" alt="Inveda" />
  <img src="https://img.shields.io/badge/Incode-3b82f6?style=flat-square" alt="Incode" />
  <img src="https://img.shields.io/badge/Incu-ec4899?style=flat-square" alt="Incu" />
  <img src="https://img.shields.io/badge/Inbrowse-06b6d4?style=flat-square" alt="Inbrowse" />
  <img src="https://img.shields.io/badge/Inagent-a855f7?style=flat-square" alt="Inagent" />
</p>

Official thin, zero-dependency **TypeScript / JavaScript SDK** for **Watchman (`v1.0.9`)** and all eight Incord engines — works locally over zero-MCP loopback HTTP or against **Incord Cloud** (`https://api.incord.ai`).

<p align="center">
  <a href="https://incord.ai/download">
    <img src="https://raw.githubusercontent.com/incordai/incord-sdk/main/assets/watchman-demo.jpg" alt="Watchman AI Engineering Workspace powered by Incord engines" width="840" />
  </a>
</p>

## Engines & Services

| | Engine | Namespace | What It Does | Transport |
| :---: | :--- | :--- | :--- | :--- |
| <img src="https://raw.githubusercontent.com/incordai/incord-sdk/main/assets/icons/watchman.svg" width="22" height="22" alt="Watchman" /> | **Watchman** | `client.watchman` | Unified headless CLI runner (`status`, `update`, `installConnectors`, `run`, `login`, `pair`, `devices`, `orch`, `guard`, `handoff`, `recall`, `doctor`, `config`) + smart activity heartbeat | Prebuilt signed `watchman` binary |
| <img src="https://raw.githubusercontent.com/incordai/incord-sdk/main/assets/icons/inmem.svg" width="22" height="22" alt="Inmem" /> | **Inmem** | `client.inmem` | Persistent project memory, progressive recall, deterministic guards & escalation limits, agent peer messaging, orchestrator routes, Owner Mobile App relay pairing | Local HTTP (`:9180`) or Incord Cloud |
| <img src="https://raw.githubusercontent.com/incordai/incord-sdk/main/assets/icons/insi.svg" width="22" height="22" alt="Insi" /> | **Insi** | `client.insi` | Zero-AI deterministic pre-audit verification (`check`, `checkDocker` with staged checks), local GitHub CI (`ci`), `doctor`, `context`, `config` | 0-MCP HTTP (`:9184`) + signed `insi` binary |
| <img src="https://raw.githubusercontent.com/incordai/incord-sdk/main/assets/icons/insbx.svg" width="22" height="22" alt="Insbx" /> | **Insbx** | `client.insbx` | OS-isolated sandboxes (`createSandbox`, `runInSandbox`, `readFile`, `writeFile`, `checkPolicy`, `doctor`) with strict network/filesystem confinement | 0-MCP HTTP (`:9190`) + signed `insbx` binary |
| <img src="https://raw.githubusercontent.com/incordai/incord-sdk/main/assets/icons/inveda.svg" width="22" height="22" alt="Inveda" /> | **Inveda** | `client.inveda` | Live markets, crypto, SEC EDGAR filings, 19 isolated news categories, official docs, URL extraction | Embedded (`:9180`), Standalone (`:9090`), or Cloud |
| <img src="https://raw.githubusercontent.com/incordai/incord-sdk/main/assets/icons/incode.svg" width="22" height="22" alt="Incode" /> | **Incode** | `client.incode` | Headless autonomous coding tasks (`runTask`, streaming NDJSON `streamTask`), local code `review`, multi-key provider pool | Prebuilt signed `incode` binary + HTTP |
| <img src="https://raw.githubusercontent.com/incordai/incord-sdk/main/assets/icons/incu.svg" width="22" height="22" alt="Incu" /> | **Incu** | `client.incu` | Desktop computer use (`listWindows`, `screenshot`, `routineList`, `routineMatch`, UI accessibility automation) | 0-MCP HTTP (`:9189`) + signed `incu` binary |
| <img src="https://raw.githubusercontent.com/incordai/incord-sdk/main/assets/icons/inbrowse.svg" width="22" height="22" alt="Inbrowse" /> | **Inbrowse** | `client.inbrowse` | Headless web research, DOM extraction, document `extract`, `socialSearch`, `media`, `ocr`, screenshots | 0-MCP HTTP (`:9187`) + signed `inbrowse` / `web-reader` binary |
| <img src="https://raw.githubusercontent.com/incordai/incord-sdk/main/assets/icons/inagent.svg" width="22" height="22" alt="Inagent" /> | **Inagent** | `client.inagent` | Autonomous personal & company agent runtime — approvals, 30s undo, connector dispatch, briefings, social & calendar | Local HTTP (`:9186`) or Incord Cloud |

## Quickstart

Requires **Node.js >= 18**. Zero runtime dependencies.

```bash
npm install @incordai/sdk
```

```ts
import { IncordClient } from "@incordai/sdk";

// Keyless local Watchman engine (http://127.0.0.1:9180)
// or Cloud: new IncordClient({ baseUrl: "https://api.incord.ai", apiKey: process.env.INCORD_API_KEY })
const incord = new IncordClient();

// Inmem — progressive recall + deterministic commit secret/boundary scan
const hits = await incord.inmem.recallIndex({ query: "auth migration", cwd: process.cwd(), top_k: 5 });
const scan = await incord.inmem.commitScan(process.cwd());

// Insi — zero-AI pre-audit check (CLI or :9184 0-MCP HTTP)
const report = await incord.insi.check(process.cwd(), { stage: "security" });

// Insbx — OS-isolated sandbox execution (:9190 0-MCP HTTP)
const box = await incord.insbx.createSandbox({ network: "deny" });
await incord.insbx.runInSandbox(String(box.id), { script: "echo confined" });

// Inveda — live markets, filings, docs, and isolated news feeds
const ctx = await incord.inveda.context({ query: "NVDA earnings", category: "equity", window: "24h" });

// Incode & Incu — headless coding tasks + desktop computer use (:9189 0-MCP HTTP)
const task = await incord.incode.runTask("Add unit tests for src/auth.ts", {
  workspace: process.cwd(),
  permissionMode: "workspace-write",
});
const windows = await incord.incu.listWindows();

// Inbrowse — headless web research, document extraction & :9187 0-MCP HTTP
const page = await incord.inbrowse.fetch("https://incord.ai/docs");

// Watchman — unified headless status + Owner Mobile App relay link
const status = await incord.watchman.status();
const link = await incord.inmem.linkStatus();
```

### Tree-Shakeable Subpath Imports

Import only what you need:

```ts
import { InmemClient } from "@incordai/sdk/inmem";
import { InsiClient } from "@incordai/sdk/insi";
import { InsbxClient } from "@incordai/sdk/insbx";
import { InvedaClient } from "@incordai/sdk/inveda";
import { IncodeClient } from "@incordai/sdk/incode";
import { IncuClient } from "@incordai/sdk/incu";
import { InbrowseClient } from "@incordai/sdk/inbrowse";
import { InagentClient } from "@incordai/sdk/inagent";
import { WatchmanClient } from "@incordai/sdk/watchman";
```

## Benchmarks

<p align="center">
  <a href="https://incord.ai/benchmarks/">
    <img src="https://raw.githubusercontent.com/incordai/incord-sdk/main/assets/terminal-bench-4-1.png" alt="Watchman Terminal-Bench 4.1 Resolution Rate vs Cost per Rollout" width="840" />
  </a>
</p>

<p align="center">
  <a href="https://incord.ai/benchmarks/"><strong>Live Benchmarks Dashboard →</strong></a> ·
  <a href="https://github.com/incordai/watchman-benchmarks">Benchmark Suite</a> ·
  <a href="https://incord.ai/docs">Documentation</a> ·
  <a href="https://incord.ai/download">Download Watchman</a> ·
  <a href="https://github.com/incordai/incord-sdk">GitHub</a>
</p>

## Production Guarantees

- **Automatic retries with jitter:** Handles `408`, `429` (`Retry-After`), `502`, `503`, `504`, and transient network blips on safe calls; never retries non-idempotent writes without an explicit `idempotencyKey`.
- **Typed error hierarchy:** `IncordAuthenticationError`, `IncordValidationError`, `IncordNotFoundError`, `IncordRateLimitError`, `IncordServerError`, `IncordBinaryError`.
- **Supply-chain binary verification:** SHA-256 verified, HTTPS-only, atomic staging for prebuilt Watchman & engine binaries.

MIT License · Copyright © Incord AI
