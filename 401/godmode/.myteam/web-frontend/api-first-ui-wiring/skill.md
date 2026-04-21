---
name: "api-first-ui-wiring"
description: "Wire the UI to local `/api/*` endpoints as the primary truth while preserving provider honesty and accessibility."
tags: ["frontend", "api", "state", "a11y", "ux"]
use_when: ["moving from mock UI state to backend truth", "adding pagination/search wiring", "fixing drift between contracts and UI behavior"]
---

# API-First UI Wiring

Use this skill when the UI must stop owning the “truth” (providers, capabilities, connection status, conversations/messages) and instead render from the backend and policy layer.

Do not use this skill to paper over backend gaps by faking capabilities (especially for iMessage, WhatsApp, Messenger).

## Resources

- `data-client.js` (API fetch + fallback modes)
- `integrations/provider-policy.json` (connect modal trust copy + prerequisites)
- `contracts/*` and `data/mock-domain.json` (shape truth)
- `app.js`, `ui.js`, `state.js` (rendering + UI prefs)

## Workflow

1. Prefer `/api/health` then `/api/*` endpoints to determine whether API mode is available.
2. Keep fallback modes explicit and honest:
   - `api`: actions enabled if the API says so
   - `mock-domain`: read-only; no fake connect/send mutations
   - `legacy-mock`: last resort for local dev only
3. Drive UI affordances from *effective* capability:
   - `effective = connected && provider.capability && not error/degraded` (provider- and connector-level)
   - Never show “reply here” if `send` is not effectively true.
4. Keep accessibility stable while refactoring:
   - preserve focus-visible styles
   - avoid `aria-live` on the full app shell
   - keep modals trap/escape/restore focus
5. Validate:
   - `node --check app.js data-client.js server.js`
   - Manual: open Connections, connect/disconnect in API mode, verify capability gating in Inbox/Conversation.

## Handoff

- If complete: describe which endpoints were wired, which actions are now API-backed, and how fallback behavior works.
- If blocked: name the missing endpoint/field and the minimum contract change needed.
