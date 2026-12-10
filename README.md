# Incord SDK (`@incordai/sdk` & `incord-sdk`)

Official thin, zero-dependency **TypeScript** and **Python** SDKs for **Watchman** and all six mandatory Incord connectors:

| Engine | Client Namespace | What It Does | Transport |
| :--- | :--- | :--- | :--- |
| **Watchman** | `client.watchman` | Unified headless CLI runner (`status`, `run`, `login`, `pair`, `devices`, `orch`, `config`) coordinating all 6 connectors + smart activity heartbeat | Prebuilt signed `watchman` binary |
| **Inmem** | `client.inmem` | Persistent project memory, progressive recall, deterministic guards & escalation limits, LLM auditor, Owner Mobile App relay pairing, zero-MCP tools | Local HTTP (`:9180`) or Incord Cloud |
| **Insi** | `client.insi` | Zero-AI deterministic pre-audit verification (`check`, `checkDocker`), local GitHub CI (`ci`), `doctor`, `context` | Prebuilt signed `insi` binary |
| **Inveda** | `client.inveda` | Live markets, crypto, SEC EDGAR filings, 19 isolated news categories, official docs, URL extraction | Embedded Watchman (`:9180`), Standalone (`:9090`), or Cloud |
| **Incode** | `client.incode` | Headless coding tasks (`runTask`, streaming NDJSON `streamTask`), local code `review`, multi-key provider pool | Prebuilt signed `incode` binary + Watchman HTTP |
| **Inbrowse** | `client.inbrowse` | Headless web research, DOM extraction, screenshots, and browser automation for agents | Prebuilt signed `inbrowse` binary |
| **Inagent** | `client.inagent` | Autonomous personal/company agent runtime — approvals, 30s undo, connector dispatch, briefings, social & calendar | Local HTTP (`:9186`) or Incord Cloud |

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

// 2. Insi — deterministic zero-AI pre-audit check (host repo or Docker container)
const report = await incord.insi.check(process.cwd());

// 3. Inveda — one-call live context (markets, crypto, filings, docs, 19 isolated news feeds)
const ctx = await incord.inveda.context({ query: "NVDA earnings", category: "equity", window: "24h" });

// 4. Incode — headless autonomous coding task (or incord.incode.streamTask(...) for NDJSON events)
const task = await incord.incode.runTask("Add unit tests for src/auth.ts", {
  workspace: process.cwd(),
  permissionMode: "workspace-write",
});
// 5. Inbrowse — headless web research & DOM extraction
const page = await incord.inbrowse.fetch("https://docs.incord.ai");

// 6. Watchman — unified headless run + Owner Mobile App relay status
const wm = await incord.watchman.status();
const link = await incord.inmem.linkStatus();
```

Tree-shakeable subpath imports are exported for every engine:
`@incordai/sdk/watchman`, `@incordai/sdk/inmem`, `@incordai/sdk/insi`, `@incordai/sdk/inveda`, `@incordai/sdk/incode`, `@incordai/sdk/inbrowse`, `@incordai/sdk/inagent`, `@incordai/sdk/binary`.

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
report = incord.insi.check(".")

# 3. Inveda
ctx = incord.inveda.context(query="NVDA earnings", category="equity", window="24h")

# 4. Incode
result = incord.incode.run_task("Add unit tests for src/auth.py", workspace=".")

# 5. Inbrowse
page = incord.inbrowse.fetch("https://docs.incord.ai")

# 6. Watchman unified CLI + Guard escalation & Owner Mobile App pairing
status = incord.watchman.status()
incord.inmem.set_guard_escalation_limits(repeat_block_limit=2, max_revise_rounds=2)
link = incord.inmem.link_status()
```

---

## Production Guarantees

- **Automatic retries with jitter:** Retries transient `408`, `429` (honoring `Retry-After`), `502`, `503`, `504`, and network blips on safe/idempotent calls; never blindly retries non-idempotent `POST` on `500` unless `idempotencyKey` is supplied.
- **Typed error hierarchy:** `IncordAuthenticationError` (401/403), `IncordValidationError` (400/422), `IncordNotFoundError` (404), `IncordRateLimitError` (429 with `retryAfterSecs`), `IncordServerError` (5xx), `IncordBinaryError`.
- **Supply-chain binary verification:** Refuses unsigned/unpinned archives, rejects non-`https://` URLs, rejects archives with path traversal or extra files, and stages binaries atomically.

See [docs/DISTRIBUTION.md](docs/DISTRIBUTION.md), [SECURITY.md](SECURITY.md), and [CHANGELOG.md](CHANGELOG.md).
