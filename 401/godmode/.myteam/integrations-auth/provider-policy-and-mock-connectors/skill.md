---
name: "provider-policy-and-mock-connectors"
description: "Maintain the provider policy layer and mock connector semantics without violating platform rules or faking personal inbox access."
tags: ["integrations", "auth", "policy", "providers", "mock"]
use_when: ["adding a new provider policy", "changing connect eligibility rules", "backend needs mock connect/disconnect semantics for local API"]
---

# Provider Policy And Mock Connectors

Use this skill to change how providers are presented and gated (direct vs business-only vs bridge-required), and to implement mock connect/disconnect semantics that stay honest and policy-compliant.

Do not use this skill to add unofficial APIs, scraping, or password collection.

## Resources

- `integrations/provider-policy.json`
- `integrations/providers/*.cjs`
- `integrations/validate.js`
- `docs/integrations-auth-policy.md`
- `contracts/providers.ts` (capability truth must not drift)

## Workflow

1. Update `integrations/provider-policy.json`:
   - prerequisites (business/Page/bridge)
   - intented future OAuth scopes (as “intent”, not implemented)
   - limitations copy that must appear in connect UI
2. Implement or update the provider module under `integrations/providers/<provider>.cjs`:
   - `evaluateEligibility(ctx)` returns a structured allow/deny + reason
   - `connect(ctx)` returns a connector-account shape without secrets
   - `disconnect(ctx)` returns the updated status
3. Enforce non-negotiables:
   - WhatsApp/Messenger: business/Page only
   - iMessage: bridge required; never imply personal inbox sync via web OAuth
4. Run `node integrations/validate.js` and fix any schema/consistency issues.
5. Cross-check capability drift against `contracts/providers.ts` and update one side so they match.

## Handoff

- If complete: report the provider(s) changed, the user-visible limitation copy that must be shown, and the validation output.
- If blocked: report the exact rule conflict (policy, app-review, account type) and what scope reduction is required.
