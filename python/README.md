<p align="center">
  <a href="https://incord.ai/docs">
    <img src="https://raw.githubusercontent.com/incordai/incord-sdk/main/assets/banner-python.svg" alt="Incord Python SDK (incord-sdk)" width="100%" />
  </a>
</p>

<p align="center">
  <a href="https://pypi.org/project/incord-sdk/"><img src="https://img.shields.io/pypi/v/incord-sdk?color=0d57b8&label=PyPI" alt="PyPI version" /></a>
  <a href="https://pypi.org/project/incord-sdk/"><img src="https://img.shields.io/badge/python-%3E%3D3.9-3776ab" alt="Python 3.9+" /></a>
  <a href="https://pypi.org/project/incord-sdk/"><img src="https://img.shields.io/badge/dependencies-0%20(stdlib%20only)-10b981" alt="Zero dependencies" /></a>
  <a href="https://github.com/incordai/incord-sdk/blob/main/LICENSE"><img src="https://img.shields.io/badge/license-MIT-3b82f6" alt="MIT License" /></a>
  <a href="https://incord.ai/benchmarks/"><img src="https://img.shields.io/badge/benchmarks-Terminal--Bench%204.1-d97757" alt="Watchman Benchmarks" /></a>
</p>

# `incord-sdk` — Official Python SDK for Incord

Thin, zero-dependency Python SDK (**stdlib only, PEP 561 typed**) for **Watchman (`v1.0.9`)** and all eight Incord engines — works locally over zero-MCP loopback HTTP or against **Incord Cloud** (`https://api.incord.ai`).

## Engines & Services

| | Namespace | What It Does |
| :---: | :--- | :--- |
| <img src="https://raw.githubusercontent.com/incordai/incord-sdk/main/assets/icons/watchman.svg" width="20" height="20" alt="Watchman" /> | **`client.watchman`** | Unified headless CLI runner (`status`, `update`, `install_connectors`, `run`, `login`, `pair`, `devices`, `orch`, `guard`, `handoff`, `recall`, `doctor`, `config`). |
| <img src="https://raw.githubusercontent.com/incordai/incord-sdk/main/assets/icons/inmem.svg" width="20" height="20" alt="Inmem" /> | **`client.inmem`** | Persistent project memory, progressive recall, deterministic guards & escalation limits, agent peer messaging, orchestrator routes, Owner Mobile App pairing, and zero-MCP tools (`:9180`). |
| <img src="https://raw.githubusercontent.com/incordai/incord-sdk/main/assets/icons/insi.svg" width="20" height="20" alt="Insi" /> | **`client.insi`** | Deterministic pre-audit verification (`check`, `check_docker` with staged checks), local GitHub CI (`ci`), `doctor`, `context`, `config` (`:9184` 0-MCP HTTP + signed binary). |
| <img src="https://raw.githubusercontent.com/incordai/incord-sdk/main/assets/icons/insbx.svg" width="20" height="20" alt="Insbx" /> | **`client.insbx`** | OS-isolated sandboxes (`create_sandbox`, `run_in_sandbox`, `read_file`, `write_file`, `check_policy`, `doctor`) over `:9190` 0-MCP HTTP + signed `insbx` binary. |
| <img src="https://raw.githubusercontent.com/incordai/incord-sdk/main/assets/icons/inveda.svg" width="20" height="20" alt="Inveda" /> | **`client.inveda`** | Live markets, crypto, SEC EDGAR filings, 19 isolated news categories, official docs, and URL extraction (embedded Watchman `:9180` or standalone `:9090`). |
| <img src="https://raw.githubusercontent.com/incordai/incord-sdk/main/assets/icons/incode.svg" width="20" height="20" alt="Incode" /> | **`client.incode`** | Headless autonomous coding tasks (`run_task`, streaming NDJSON `stream_task`), local code `review`, and multi-key provider pool routes. |
| <img src="https://raw.githubusercontent.com/incordai/incord-sdk/main/assets/icons/incu.svg" width="20" height="20" alt="Incu" /> | **`client.incu`** | Desktop computer use (`list_windows`, `screenshot`, `routine_list`, `routine_match`, UI accessibility automation) over `:9189` 0-MCP HTTP + signed `incu` binary. |
| <img src="https://raw.githubusercontent.com/incordai/incord-sdk/main/assets/icons/inbrowse.svg" width="20" height="22" alt="Inbrowse" /> | **`client.inbrowse`** | Headless web research, DOM extraction, PDF/Office `extract`, `social_search`, `media`, `ocr`, and `:9187` 0-MCP HTTP API (`inbrowse` / `web-reader`). |
| <img src="https://raw.githubusercontent.com/incordai/incord-sdk/main/assets/icons/inagent.svg" width="20" height="20" alt="Inagent" /> | **`client.inagent`** | Autonomous personal & company agent runtime — approvals, 30-second undo, connector dispatch, briefings, social scheduling, calendar, and WhatsApp status (`:9186`). |

## Quickstart

```bash
pip install incord-sdk
```

```python
from incord import IncordClient

# Local keyless Watchman engine (http://127.0.0.1:9180)
# or Incord Cloud: IncordClient(base_url="https://api.incord.ai", api_key="...")
incord = IncordClient()

# 1. Inmem — progressive recall + deterministic commit scan
hits = incord.inmem.recall_index("auth migration", cwd=".", top_k=5)
scan = incord.inmem.commit_scan(".")

# 2. Insi — deterministic verification (CLI or :9184 0-MCP HTTP)
report = incord.insi.check(".", stage="security")

# 3. Insbx — OS-isolated sandboxes (:9190 0-MCP HTTP)
box = incord.insbx.create_sandbox(network="deny")
incord.insbx.run_in_sandbox(box["id"], script="echo confined")

# 4. Inveda — live markets, filings, docs, and isolated news feeds
ctx = incord.inveda.context(query="NVDA earnings", category="equity", window="24h")

# 5. Incode & Incu — headless coding tasks + desktop automation (:9189 0-MCP HTTP)
result = incord.incode.run_task("Add unit tests for src/auth.py", workspace=".")
windows = incord.incu.list_windows()

# 6. Inbrowse — headless web research, document extraction & :9187 0-MCP HTTP
page = incord.inbrowse.fetch("https://incord.ai/docs")

# 7. Watchman — unified headless status, guard escalation limits & Owner Mobile App pairing
status = incord.watchman.status()
incord.inmem.set_guard_escalation_limits(repeat_block_limit=2, max_revise_rounds=2)
link = incord.inmem.link_status()
```

## Watchman & Benchmarks

<p align="center">
  <a href="https://incord.ai/download">
    <img src="https://raw.githubusercontent.com/incordai/incord-sdk/main/assets/watchman-demo.jpg" alt="Watchman AI Engineering Workspace" width="840" />
  </a>
</p>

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

- **Zero dependencies:** Pure Python 3.9+ standard library with full PEP 561 type annotations (`py.typed`).
- **Automatic retries with jitter:** Retries transient `408`, `429` (`Retry-After`), `502`, `503`, `504`, and network blips safely.
- **Typed error hierarchy:** `IncordAuthenticationError`, `IncordValidationError`, `IncordNotFoundError`, `IncordRateLimitError`, `IncordServerError`, `IncordBinaryError`.
- **Supply-chain binary verification:** SHA-256 verified, HTTPS-only, atomic binary staging.

MIT License · Copyright © Incord AI
