# Changelog

All notable changes to `@incordai/sdk` and `incord-sdk` are documented in this file.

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
