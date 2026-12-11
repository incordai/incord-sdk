# Changelog

All notable changes to `@incordai/sdk` and `incord-sdk` are documented in this file.

## [0.2.4] - 2026-12-11

### Fixed
- Restored PEP 740 Sigstore digital attestations (provenance metadata) on PyPI Trusted Publishing now that Sigstore Rekor is healthy again.

## [0.2.3] - 2026-12-11

### Changed
- Upgraded `@incordai/sdk` (npm), `incord-sdk` (PyPI), and repository READMEs with custom hero banners, per-engine service icons (`Watchman`, `Inmem`, `Insi`, `Inveda`, `Incode`, `Inbrowse`, `Inagent`), Watchman demo preview, and Terminal-Bench 4.1 benchmark links.

### Fixed
- Disabled Sigstore Rekor attestation uploads in `publish-pypi` (`attestations: false`) so PyPI OIDC Trusted Publishing succeeds reliably during upstream Rekor `500` outages.

## [0.2.2] - 2026-12-11

### Added
- **`WatchmanClient`** (`client.watchman`) and **`InbrowseClient`** (`client.inbrowse`) in both TypeScript and Python SDKs.
- Configurable **Guard Escalation Limits** APIs and **Headless Owner Link / QR Pairing** APIs across TypeScript and Python.

## [0.2.1] - 2026-12-09

### Added
- Zero-config **Watchman Desktop sidecar auto-discovery** in `findLocalBinary` / `find_local_binary` across macOS (`/Applications/Watchman.app/Contents/MacOS`), Windows (`%LOCALAPPDATA%\Watchman`, `%ProgramFiles%\Watchman`), Linux, and `~/.incord/bin` so `client.insi` and `client.incode` work out of the box alongside `client.inmem`, `client.inveda`, and `client.inagent` whenever Watchman Desktop is installed.

## [0.2.0] - 2026-12-09

### Added
- **`InagentClient`** (`client.inagent` / `@incordai/sdk/inagent`) in both TypeScript and Python covering Inagent's autonomous runtime (`/health`, `/v1/personal/classify`, `/v1/personal/context/live`, `/v1/personal/feed`, `/v1/personal/actions/{id}/undo`, `/v1/personal/approvals`, `/v1/personal/connectors/dispatch`, scheduler, daily briefings, social scheduling, calendar, and WhatsApp status).
- Added `"inagent"` to the SHA-256 verified binary product registry.

## [0.1.1] - 2026-12-09

### Fixed
- Bundled `python/README.md` inside the Python package directory so PyPI sdist/wheel builds succeed cleanly via OIDC Trusted Publishing.

## [0.1.0] - 2026-12-09

### Added
- Unified `IncordClient` in TypeScript (`@incordai/sdk`) and Python (`incord-sdk`) with zero runtime dependencies.
- `InmemClient`: full `/v1/memory/*` REST client (health, ingest, batch ingest, hybrid search, progressive recall index/get/timeline, one-call context, lessons, zero-MCP tools, commit secret/boundary scan, audit findings, session entries, handoff).
- `InsiClient`: typed wrapper for prebuilt `insi` binary (`check`, `checkDocker`, `ci`, `doctor`, `context`, `runRaw`).
- `InvedaClient`: embedded Watchman (`/v1/memory/research/*`) and standalone (`/v1/*`) live data client (`health`, `categories`, `context`, `research`, `markets`, `crypto`, `edgar`, `news`, `docs`, `extract`).
- `IncodeClient`: headless coding task runner (`runTask`, streaming NDJSON `streamTask`, `review`) plus Watchman provider-pool HTTP routes (`apiPool`, `credits`, `poolChat`).
- Enterprise HTTP transport with exponential backoff + jitter, `Retry-After` handling, `Idempotency-Key`, `AbortSignal`, and typed error classes (`IncordAuthenticationError`, `IncordValidationError`, `IncordNotFoundError`, `IncordRateLimitError`, `IncordServerError`).
- Hardened SHA-256 verified binary installer/resolver with atomic staging and single-file archive checks.
- Cross-platform GitHub Actions CI (`ubuntu`, `macos`, `windows`) and OIDC provenance release workflow (`npm` + `PyPI`).
