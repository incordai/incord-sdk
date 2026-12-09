# Incord SDK (`@incord/sdk` & `incord-sdk`)

Thin, zero-dependency **TypeScript** and **Python** SDKs for Incord engines — starting with **Inmem** (memory, progressive recall, guards, audit, zero-MCP tools) and **Insi** (deterministic zero-AI verification, local CI, doctor, context), designed to extend seamlessly to **Incode** and **Inveda**.

> **IP-Safe Architecture:** This repository contains **only** the MIT-licensed client interfaces, wire types, and SHA-256 verified binary launcher. All proprietary Rust engine source code (`Inmem`, `Insi`, `Incode`, `Inveda`) remains private and is shipped strictly as stripped, signed prebuilt binaries or accessed over Incord Cloud.

---

## TypeScript / Node.js (`@incord/sdk`)

Requires Node.js >= 18 (zero runtime dependencies).

```ts
import { IncordClient } from "@incord/sdk";

// Local keyless Watchman engine (default http://127.0.0.1:9180)
// or Incord Cloud: new IncordClient({ baseUrl: "https://api.incord.ai", apiKey: process.env.INCORD_API_KEY })
const incord = new IncordClient();

// 1. Inmem — progressive recall, memory ingest, zero-MCP tools, commit secret/boundary scan
const health = await incord.inmem.health();
const hits = await incord.inmem.recallIndex({ query: "auth migration", cwd: process.cwd(), top_k: 5 });
const scan = await incord.inmem.commitScan(process.cwd());

// 2. Insi — deterministic zero-AI pre-audit verification (host repo or Docker container)
const report = await incord.insi.check(process.cwd());
if (!report.passed) {
  console.error("Insi gate findings:", report.findings);
}
```

Subpath imports are also supported (`@incord/sdk/inmem`, `@incord/sdk/insi`, `@incord/sdk/binary`).

---

## Python (`incord-sdk`)

Requires Python >= 3.9 (zero runtime dependencies — stdlib only).

```python
from incord import IncordClient

incord = IncordClient()  # or base_url="https://api.incord.ai", api_key=...

# 1. Inmem
health = incord.inmem.health()
hits = incord.inmem.recall_index("auth migration", cwd=".", top_k=5)
scan = incord.inmem.commit_scan(".")

# 2. Insi
report = incord.insi.check(".")
if not report.passed:
    print("Insi gate findings:", report.findings)
```

---

## Binary Resolution & Security

When calling `insi` (and upcoming local engines), the SDK resolves executables in strict order:
1. Explicit `binaryPath` / `binary_path` option
2. Environment override (`INCORD_INSI_BIN` or `INSI_BIN`)
3. Local system `PATH` (e.g., bundled by Watchman Desktop)
4. Lazy download into user cache with **mandatory pinned 64-char SHA-256 verification**, `https://`-only transport (or explicit local mirror), single-binary archive validation (no path traversal), and atomic staging.

See [docs/DISTRIBUTION.md](docs/DISTRIBUTION.md) for the release pipeline and roadmap for adding **Incode** and **Inveda**.
