# Binary Distribution & Engine Rollout Plan

This document explains how Incord ships developer SDKs publicly without exposing core Rust engine source code.

## 1. Repository Split (Core Private vs. SDK Public)

| Component | Source Visibility | What Ships Publicly |
| :--- | :--- | :--- |
| **`Inmem`** | Private repo (local + private CI) | REST wire contract in `@incordai/sdk` & `incord-sdk` + signed stripped `inmem` binary via Watchman / Cloud |
| **`Insi`** | Private core repo | Thin CLI/SDK wrapper in `@incordai/sdk` & `incord-sdk` + signed stripped `insi-v<ver>-<target>.tar.gz` + `checksums.json` |
| **`Incode`** (Next) | Private core repo | `client.incode` module (headless run / patch / provider pool client) + signed stripped `incode` binary |
| **`Inveda`** (Next) | Private core repo | `client.inveda` module (`search`, `context`, `categories`, `fetch`) over local HTTP or signed `inveda` binary |

## 2. Hardening Release Binaries

In each private Rust engine's `Cargo.toml`:

```toml
[profile.release]
lto = "fat"
codegen-units = 1
strip = "symbols"
panic = "abort"
opt-level = 3
```

Release workflow steps (in the private core repo):
1. Build matrix targets:
   - `x86_64-unknown-linux-gnu`
   - `aarch64-unknown-linux-gnu`
   - `x86_64-apple-darwin`
   - `aarch64-apple-darwin`
   - `x86_64-pc-windows-msvc`
2. Package each target as a single-file archive `<product>-v<version>-<target>.tar.gz` containing ONLY `<product>` (or `<product>.exe`).
3. Compute SHA-256 digests and publish `checksums.json` + signed archives to the public release host (`https://downloads.incord.ai/<product>/v<version>/` or a releases-only GitHub repository).
4. Pin those exact SHA-256 digests in the SDK release before publishing to npm (`@incordai/sdk`) and PyPI (`incord-sdk`).

## 3. Stretching to `Incode` and `Inveda`

Both `ts/src/binary.ts` and `python/src/incord/binary.py` already register `"insi" | "inmem" | "incode" | "inveda"`:

1. **`client.inveda` (Phase 2):**
   - HTTP transport mode via Inmem's live routes (`POST /v1/memory/research/context`, `GET /v1/memory/research/categories`, `POST /v1/memory/research`) OR standalone local `inveda` binary via `ensureBinary({ product: "inveda", ... })`.
2. **`client.incode` (Phase 3):**
   - Headless coding runner + provider-key pool client (`IncodeClient`) invoking the signed `incode` binary or Incord Cloud sandbox API.
3. **Zero breaking changes:** `new IncordClient()` simply gains `.inveda` and `.incode` properties alongside `.inmem` and `.insi`.
