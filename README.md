<p align="center">
  <a href="https://incord.ai/docs">
    <img src="https://raw.githubusercontent.com/incordai/incord-sdk/main/assets/banner-sdk.svg" alt="Incord SDK — Official TypeScript and Python SDKs" width="100%" />
  </a>
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/@incordai/sdk"><img src="https://img.shields.io/npm/v/@incordai/sdk?color=2dd4bf&label=npm%20%40incordai%2Fsdk" alt="npm version" /></a>
  <a href="https://pypi.org/project/incord-sdk/"><img src="https://img.shields.io/pypi/v/incord-sdk?color=0d57b8&label=PyPI%20incord-sdk" alt="PyPI version" /></a>
  <a href="https://github.com/incordai/incord-sdk/blob/main/LICENSE"><img src="https://img.shields.io/badge/license-MIT-3b82f6" alt="MIT License" /></a>
  <a href="https://incord.ai/benchmarks/"><img src="https://img.shields.io/badge/benchmarks-Terminal--Bench%204.1-d97757" alt="Benchmarks" /></a>
  <a href="https://incord.ai/download"><img src="https://img.shields.io/badge/Watchman-Download-f59e0b" alt="Download Watchman" /></a>
</p>

Official thin, zero-dependency **TypeScript (`@incordai/sdk`)** and **Python (`incord-sdk`)** SDKs for **Watchman** (`v1.0.9`) and all eight mandatory Incord engines:

| | Engine | Client Namespace | What It Does | Transport |
| :---: | :--- | :--- | :--- | :--- |
| <img src="assets/icons/watchman.svg" width="22" height="22" alt="Watchman" /> | **Watchman** | `client.watchman` | Unified headless CLI runner (`status`, `update`, `installConnectors`, `run`, `login`, `pair`, `devices`, `orch`, `guard`, `handoff`, `recall`, `doctor`, `config`) + smart activity heartbeat | Prebuilt signed `watchman` binary |
| <img src="assets/icons/inmem.svg" width="22" height="22" alt="Inmem" /> | **Inmem** | `client.inmem` | Persistent project memory, progressive recall, deterministic guards & escalation limits, agent peer messaging, orchestrator state machine, Owner Mobile App pairing, zero-MCP tools | Local HTTP (`:9180`) or Incord Cloud |
| <img src="assets/icons/insi.svg" width="22" height="22" alt="Insi" /> | **Insi** | `client.insi` | Deterministic pre-audit verification (`check`, `checkDocker` with `stage`/`requireCommitted`), local GitHub CI (`ci`), `doctor`, `context`, `config` | 0-MCP HTTP (`:9184`) + signed `insi` binary |
| <img src="assets/icons/insbx.svg" width="22" height="22" alt="Insbx" /> | **Insbx** | `client.insbx` | OS-isolated sandboxes (`createSandbox`, `runInSandbox`, `readFile`, `writeFile`, `checkPolicy`, `doctor`) with strict network/filesystem confinement | 0-MCP HTTP (`:9190`) + signed `insbx` binary |
| <img src="assets/icons/inveda.svg" width="22" height="22" alt="Inveda" /> | **Inveda** | `client.inveda` | Live markets, crypto, SEC EDGAR filings, 19 isolated news categories, official docs, URL extraction | Embedded Watchman (`:9180`), Standalone (`:9090`), or Cloud |
| <img src="assets/icons/incode.svg" width="22" height="22" alt="Incode" /> | **Incode** | `client.incode` | Headless coding tasks (`runTask`, streaming NDJSON `streamTask`), local code `review`, multi-key provider pool | Prebuilt signed `incode` binary + Watchman HTTP |
| <img src="assets/icons/incu.svg" width="22" height="22" alt="Incu" /> | **Incu** | `client.incu` | Desktop computer use (`listWindows`, `screenshot`, `routineList`, `routineMatch`, accessibility & UI actions) | 0-MCP HTTP (`:9189`) + signed `incu` binary |
| <img src="assets/icons/inbrowse.svg" width="22" height="22" alt="Inbrowse" /> | **Inbrowse** | `client.inbrowse` | Headless web research, DOM extraction, PDF/Office `extract`, `socialSearch`, `media`, `ocr`, screenshots | 0-MCP HTTP (`:9187`) + signed `inbrowse` / `web-reader` binary |
| <img src="assets/icons/inagent.svg" width="22" height="22" alt="Inagent" /> | **Inagent** | `client.inagent` | Autonomous personal/company agent runtime — approvals, 30s undo, connector dispatch, briefings, social & calendar | Local HTTP (`:9186`) or Incord Cloud |

<p align="center">
  <a href="https://incord.ai/download">
    <img src="assets/watchman-demo.jpg" alt="Watchman AI Engineering Workspace" width="840" />
  </a>
</p>

> **IP-Safe Distribution:** This repository contains **only** the MIT-licensed thin client interfaces, wire types, retry/error handling, and SHA-256 verified binary launcher. All proprietary Rust engine source code stays private and is distributed strictly as stripped, signed prebuilt binaries or accessed through Incord Cloud.

---

## TypeScript / Node.js (`@incordai/sdk`)

Requires Node.js >= 18. Zero runtime dependencies.

```bash
npm install @incordai/sdk
```

```ts
import { IncordClient } from "@incordai/sdk";

// Keyless local Watchman engine (http://127.0.0.1:9180)
// or Incord Cloud: new IncordClient({ baseUrl: "https://api.incord.ai", apiKey: process.env.INCORD_API_KEY })
const incord = new IncordClient();

// 1. Inmem — progressive recall + secret/private-boundary commit scan
const hits = await incord.inmem.recallIndex({ query: "auth migration", cwd: process.cwd(), top_k: 5 });
const scan = await incord.inmem.commitScan(process.cwd());

// 2. Insi — deterministic pre-audit verification (host CLI or :9184 0-MCP HTTP)
const report = await incord.insi.check(process.cwd(), { stage: "security" });

// 3. Insbx — OS-isolated sandbox execution (:9190 0-MCP HTTP)
const box = await incord.insbx.createSandbox({ network: "deny" });
await incord.insbx.runInSandbox(String(box.id), { script: "echo confined" });

// 4. Inveda — one-call live context (markets, crypto, filings, docs, 19 isolated news feeds)
const ctx = await incord.inveda.context({ query: "NVDA earnings", category: "equity", window: "24h" });

// 5. Incode & Incu — headless coding tasks + desktop computer use (:9189 0-MCP HTTP)
const task = await incord.incode.runTask("Add unit tests for src/auth.ts", {
  workspace: process.cwd(),
  permissionMode: "workspace-write",
});
const windows = await incord.incu.listWindows();

// 6. Inbrowse — headless web research, document extraction & :9187 HTTP API
const page = await incord.inbrowse.fetch("https://incord.ai/docs");

// 7. Watchman — unified headless status, updates & Owner Mobile App relay status
const wm = await incord.watchman.status();
const link = await incord.inmem.linkStatus();
```

Tree-shakeable subpath imports are exported for every engine:
`@incordai/sdk/watchman`, `@incordai/sdk/inmem`, `@incordai/sdk/insi`, `@incordai/sdk/insbx`, `@incordai/sdk/inveda`, `@incordai/sdk/incode`, `@incordai/sdk/incu`, `@incordai/sdk/inbrowse`, `@incordai/sdk/inagent`, `@incordai/sdk/binary`.

---

## Python (`incord-sdk`)

Requires Python >= 3.9. Zero runtime dependencies (stdlib only, PEP 561 typed).

```bash
pip install incord-sdk
```

```python
from incord import IncordClient

incord = IncordClient()  # or base_url="https://api.incord.ai", api_key=...

# 1. Inmem
hits = incord.inmem.recall_index("auth migration", cwd=".", top_k=5)
scan = incord.inmem.commit_scan(".")

# 2. Insi
report = incord.insi.check(".", stage="security")

# 3. Insbx (OS-confined sandboxes over :9190 0-MCP HTTP)
box = incord.insbx.create_sandbox(network="deny")
incord.insbx.run_in_sandbox(box["id"], script="echo confined")

# 4. Inveda
ctx = incord.inveda.context(query="NVDA earnings", category="equity", window="24h")

# 5. Incode & Incu
result = incord.incode.run_task("Add unit tests for src/auth.py", workspace=".")
windows = incord.incu.list_windows()

# 6. Inbrowse
page = incord.inbrowse.fetch("https://incord.ai/docs")

# 7. Watchman unified CLI + Guard escalation & Owner Mobile App pairing
status = incord.watchman.status()
incord.inmem.set_guard_escalation_limits(repeat_block_limit=2, max_revise_rounds=2)
link = incord.inmem.link_status()
```

---

## Benchmarks

<p align="center">
  <a href="https://incord.ai/benchmarks/">
    <img src="assets/terminal-bench-4-1.png" alt="Watchman Terminal-Bench 4.1 Resolution Rate vs Cost per Rollout" width="840" />
  </a>
</p>

<p align="center">
  <a href="https://incord.ai/benchmarks/"><strong>Live Benchmarks Dashboard (incord.ai/benchmarks) →</strong></a> ·
  <a href="https://github.com/incordai/watchman-benchmarks">Reproducible Benchmark Suite</a> ·
  <a href="https://www.tbench.ai/">Official tbench.ai Leaderboard</a>
</p>

---

## Production Guarantees

- **Automatic retries with jitter:** Retries transient `408`, `429` (honoring `Retry-After`), `502`, `503`, `504`, and network blips on safe/idempotent calls; never blindly retries non-idempotent `POST` on `500` unless `idempotencyKey` is supplied.
- **Typed error hierarchy:** `IncordAuthenticationError` (401/403), `IncordValidationError` (400/422), `IncordNotFoundError` (404), `IncordRateLimitError` (429 with `retryAfterSecs`), `IncordServerError` (5xx), `IncordBinaryError`.
- **Supply-chain binary verification:** Refuses unsigned/unpinned archives, rejects non-`https://` URLs, rejects archives with path traversal or extra files, and stages binaries atomically.

See [docs/DISTRIBUTION.md](docs/DISTRIBUTION.md), [SECURITY.md](SECURITY.md), and [CHANGELOG.md](CHANGELOG.md).
