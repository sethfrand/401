# Integrations/Auth Policy (C2 Mock Mode)

This document defines the **connection policy layer** for providers and the **mock server-side connector semantics** used in C2 before real OAuth/provider APIs are implemented.

## Goals

- Keep provider truth honest:
  - Gmail/Outlook are direct OAuth connectors (future real OAuth).
  - WhatsApp/Messenger are business/Page connectors only.
  - iMessage requires a user-controlled device bridge.
- Provide machine-readable prerequisites, consent scope intent, and capability gating.
- Avoid unsafe shortcuts: no passwords, no scraping, no personal inbox claims for WhatsApp/Messenger/iMessage.

## Files Of Record

- Machine-readable policy: [integrations/provider-policy.json](/Users/sethfrandsen/Desktop/school/Winter-2026/401/godmode/integrations/provider-policy.json)
- Provider modules (mock connect/disconnect): `integrations/providers/*.cjs`
- Aggregator API: [integrations/index.cjs](/Users/sethfrandsen/Desktop/school/Winter-2026/401/godmode/integrations/index.cjs)
- Policy loader (single source of truth): [integrations/policy.cjs](/Users/sethfrandsen/Desktop/school/Winter-2026/401/godmode/integrations/policy.cjs)

## How To Use (Backend)

The backend should treat these modules as the *policy engine* for connector lifecycle.

- Load policy JSON for UI copy/prerequisites: `loadProviderPolicy()`
- Evaluate eligibility for a connect attempt: `evaluateEligibility(providerId, ctx)`
- Create a mock connector account record: `connect(providerId, ctx)`

`ctx` is intentionally small and must not contain secrets:

- `userId` (required)
- `accountType` (`"business"` or `"personal"`, for Meta/WhatsApp)
- `bridgePaired` (boolean, for iMessage bridge pairing placeholder)
- Optional display metadata: `displayName`, `address`, `externalAccountId` (mock only)

## How To Use (Frontend)

In C2, the frontend should fetch or import `integrations/provider-policy.json` to render:

- provider cards and requirement notes
- business-only and bridge-required gating copy
- scope intent (as "what we will request later")
- readiness notes (to avoid implying real OAuth exists yet)

Do not show raw OAuth scope strings as definitive until real OAuth implementations exist.

## Vocabulary And Readiness (C3 Hardening)

`integrations/provider-policy.json` now includes:

- `vocabulary.connectorStatuses`: allowed connector status values (`disconnected`, `pending`, `connected`, `error`, `needs_reauth`).
- `vocabulary.eligibilityCodes`: canonical eligibility failure codes (for example `business_required`, `page_required`, `bridge_required`).
- `providers[*].readiness`: machine-readable connector readiness for this repo (mock supported, real OAuth not yet implemented, app-review likelihood, and notes).
- `providers[*].ui.statusLabels`: recommended UI pill labels per connector status, per provider.

These fields exist to prevent policy/copy drift during C3 polish and hardening. They do not imply that real OAuth/provider APIs have been implemented.

## Mock Semantics (Important)

- Gmail/Outlook `connect()` returns `status: "connected"` with capabilities enabled (mock, no OAuth).
- WhatsApp/Messenger `connect()` requires `accountType: "business"`. Otherwise it returns `ok:false` and a connector in `status:"error"` with capabilities disabled.
- iMessage `connect()` requires `bridgePaired:true` to return `ok:true`, but capabilities remain disabled (bridge not implemented). Status remains `pending` so the UI does not imply a usable integration.

## Validation

Run:

```sh
node integrations/validate.js
```
