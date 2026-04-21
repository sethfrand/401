# Local Dev Server (C3)

This repo uses a small Node server ([server.js](/Users/sethfrandsen/Desktop/school/Winter-2026/401/godmode/server.js)) intended for **localhost-only** demos.

## Defaults (Safe)

- Binds to `127.0.0.1` by default.
- Serves `/api/*` from in-repo modules under `api/`.
- Serves only an allowlisted set of static files needed by the UI (it does not expose the whole repo tree).
- Persists demo runtime state to:
  - `data/runtime-domain.json`
  - `data/runtime-activity.json`

## Environment Flags

- `PORT=7777`: choose a different port.
- `ALLOW_REMOTE=1`: bind to `0.0.0.0` (unsafe; no auth).
- `HOST=...`: override bind host explicitly.
- `ENABLE_DEBUG=1`: enables debug endpoints (example: `/api/debug/domain`).
- `PROXY_API=1 BACKEND_URL=http://127.0.0.1:3000`: proxy `/api/*` to another backend instead of using the in-repo API.
- `ALLOW_PROXY_REMOTE=1`: allow proxying `/api/*` to a non-loopback `BACKEND_URL` (unsafe).

## Warnings

- This server has **no auth**. Do not expose it to untrusted networks.
- Runtime JSON files contain message bodies in plain text for the demo.
