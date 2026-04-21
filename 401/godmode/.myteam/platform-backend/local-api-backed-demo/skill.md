---
name: "local-api-backed-demo"
description: "Implement and evolve the local API-backed demo backend (domain store, router, search, activity) while preserving provider truth."
tags: ["backend", "api", "demo", "data-model", "node"]
use_when: ["wiring the UI to real local endpoints", "adding endpoints/pagination/search", "changing the domain store/persistence model"]
---

# Local API-Backed Demo

Use this skill to implement or extend the in-repo local backend API used by the web UI. This is not production architecture; it is a truthful, local-only stepping stone.

Do not use this skill to add real OAuth or third-party API calls unless the checkpoint explicitly requires it.

## Resources

- `api/router.js`, `api/domain-store.js`, `api/activity-store.js`
- `data/mock-domain.json`, `data/runtime-domain.json`, `data/runtime-activity.json`
- `integrations/index.cjs` (eligibility/connect semantics)
- `docs/api-contract.md`

## Workflow

1. Treat `data/mock-domain.json` as the seed and `data/runtime-*.json` as overlay state.
2. For any mutation endpoint (connect/disconnect/send):
   - validate eligibility via `integrations/`
   - update the domain store idempotently
   - append an activity event (level + text + timestamp)
3. Keep provider truth consistent:
   - Gmail/Outlook can be `connected` in mock mode
   - WhatsApp/Messenger are business/Page gated
   - iMessage is bridge-gated and must not imply personal web OAuth access
4. For read endpoints:
   - return stable shapes the frontend can cache
   - support cursor pagination via `X-Next-Cursor` where relevant
5. Update `docs/api-contract.md` when endpoints or shapes change.
6. Validate:
   - `node --check server.js api/*.js`
   - `node integrations/validate.js`
   - `node data/validate-mock.js`

## Handoff

- If complete: list endpoints changed, any migrations to runtime data, and the validation commands run.
- If blocked: describe the shape mismatch or state model conflict and propose the smallest contract change that unblocks UI.
