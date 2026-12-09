# `incord-sdk` — Official Python SDK for Incord

Thin, zero-dependency Python SDK (stdlib only, PEP 561 typed) for all five Incord engines:

- **`client.inmem`** — Persistent project memory, progressive recall (`recall_index` / `recall_get`), deterministic secret/boundary commit scans, audit findings, and zero-MCP tools.
- **`client.insi`** — Zero-AI deterministic pre-audit verification (`check`, `check_docker`), local GitHub CI (`ci`), `doctor`, and `context` over the prebuilt SHA-256 verified `insi` binary.
- **`client.inveda`** — Live markets, crypto, SEC EDGAR filings, 19 isolated news categories, official docs, and URL extraction (embedded Watchman or standalone server).
- **`client.incode`** — Headless autonomous coding tasks (`run_task`, NDJSON `stream_task`), local code `review`, and Watchman provider-pool HTTP routes.
- **`client.inagent`** — Autonomous personal & company agent runtime (approvals, 30-second undo, connector dispatch, briefings, social scheduling, calendar, WhatsApp status).

## Quickstart

```bash
pip install incord-sdk
```

```python
from incord import IncordClient

# Local keyless Watchman engine (http://127.0.0.1:9180)
# or Incord Cloud: IncordClient(base_url="https://api.incord.ai", api_key="...")
incord = IncordClient()

hits = incord.inmem.recall_index("auth migration", cwd=".", top_k=5)
scan = incord.inmem.commit_scan(".")
report = incord.insi.check(".")
ctx = incord.inveda.context(query="NVDA earnings", category="equity", window="24h")
```

Documentation & source: https://github.com/incordai/incord-sdk
