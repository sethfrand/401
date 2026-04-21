---
name: "local-dev-mvp-security-review"
description: "Review the local API-backed MVP for privacy/security honesty and footguns before enabling any real tokens or deployment."
tags: ["security", "privacy", "review", "local-dev", "risk"]
use_when: ["a new /api endpoint is added", "runtime persistence is introduced", "moving from mock connectors toward real OAuth/tokens", "preparing C2/C3 ship/no-ship assessment"]
---

# Local Dev MVP Security Review

Use this skill to review changes that affect data handling (even in a local demo): what gets persisted, what is served, and what the UI claims.

Do not use this skill as a substitute for a real security review before deployment. It is a checkpoint gate for local development.

## Resources

- `server.js`
- `api/router.js`, `api/domain-store.js`, `api/activity-store.js`
- `.gitignore` (ensure runtime state stays uncommitted)
- `app.js` (user-facing disclosures)
- `integrations/provider-policy.json` (provider limitations copy)

## Workflow

1. Confirm the app is safe-by-default for local dev:
   - server binds to localhost
   - no auth implies “not deployable”
2. Review persistence and disclosure:
   - runtime state files (`data/runtime-*.json`) exist and are ignored by git
   - UI copy discloses local persistence and that connectors are mock unless real OAuth is implemented
3. Check for obvious web security footguns:
   - no raw HTML injection (`innerHTML`) for message bodies
   - CSP/headers are present for a local server
   - no tokens/passwords stored client-side (no `localStorage` for secrets)
4. Verify provider honesty:
   - iMessage is bridge-required
   - WhatsApp/Messenger are business/Page only
   - UI never implies personal inbox access where impossible
5. Flag deployment blockers explicitly:
   - debug endpoints (`/api/debug/*`)
   - static serving scope too broad
   - missing authn/authz/CSRF

## Handoff

- If complete: report `OK for local dev` or `BLOCK` with concrete reasons and file pointers.
- If blocked: provide the smallest acceptable changes to unblock (remove debug endpoint, tighten static serving, add auth gate).
