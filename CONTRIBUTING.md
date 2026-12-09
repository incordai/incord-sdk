# Contributing to `incord-sdk`

This repository holds the thin MIT-licensed TypeScript (`ts/`) and Python (`python/`) SDKs.

## Local Development

### TypeScript (`@incordai/sdk`)
```bash
cd ts
npm install
npm run typecheck
npm run build
npm test
```

### Python (`incord-sdk`)
```bash
cd python
PYTHONPATH=src python -m unittest discover -s tests -p 'test_*.py' -v
```

## Guidelines
- Keep **zero third-party runtime dependencies** in both TypeScript and Python packages.
- Keep **1:1 API parity** between TypeScript and Python clients.
- Never commit proprietary engine source code, credentials, or unverified binary blobs.
