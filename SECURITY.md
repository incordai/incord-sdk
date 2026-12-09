# Security Policy

## Supported Versions

Only the latest minor release on `main` receives security patches.

## Binary Verification Guarantees

The Incord SDK enforces strict supply-chain controls whenever downloading or invoking prebuilt engine binaries (`insi`, `inmem`, `incode`, `inveda`):

1. **Pinned SHA-256 required:** Archives without a matching lowercase 64-character SHA-256 digest in `checksums` are rejected before extraction.
2. **HTTPS-only remote transport:** Non-`https://` remote URLs (e.g., `http://`, `ftp://`) are rejected. Local directory mirrors are permitted only when explicitly configured.
3. **Single-binary archive validation:** Archives containing multiple entries, symlinks, absolute paths, or `..` path traversal are rejected.
4. **Atomic staging:** Verified binaries are staged to a temporary file and atomically published so concurrent readers never observe partial executables.

## Reporting a Vulnerability

Please report security issues privately to **security@incord.ai** (do not open public GitHub issues for unpatched vulnerabilities). We acknowledge reports within 48 hours.
