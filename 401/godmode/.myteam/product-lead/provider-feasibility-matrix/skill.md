---
name: "provider-feasibility-matrix"
description: "Produce an explicit, policy-aware feasibility matrix for requested providers and map it to MVP scope and phased rollout."
tags: ["product", "scope", "integrations", "mvp", "risk"]
use_when: ["user asks to integrate multiple comms providers", "scope is unclear and depends on provider policy/API constraints", "planning C0/C3 provider roadmap"]
---

# Provider Feasibility Matrix

Use this skill when the product goal depends on integrating multiple communication providers (email + messaging) and you need to be explicit about what is technically and policy-feasible for a normal web app.

Do not use this skill to hand-wave provider constraints. The output must include concrete limitations and a phased plan that still respects the user’s intent.

## Resources

- `.myteam/CHECKPOINTS.md`: which checkpoint this matrix gates and who needs it next.
- `docs/integrations-auth-policy.md` (if present): provider auth/policy constraints from `integrations-auth`.
- `docs/backend-architecture.md` (if present): architecture constraints that affect feasibility (bridge vs web-only).

## Workflow

1. Write a one-sentence definition of what “integrate” means for this project (connect, sync, read, send/reply, attachments, search, notifications).
2. List the requested providers and classify each into one of:
   - `direct (supported)`: official API + OAuth path for a web app
   - `limited (business/page only)`: official API exists but only for specific account types
   - `bridge required`: no official web API; requires a user-controlled device/agent
   - `unsupported`: would require scraping/unofficial access or violates policy
3. For each provider, fill a capability table:
   - `connect/auth`, `read history`, `incremental updates`, `send/reply`, `attachments`, `search`, `realtime hints`, `app-review risk`
4. Write the “truth-in-advertising” UX implications per provider:
   - what must be stated on the Connections screen and connect modal
   - what actions must be hidden/disabled in Inbox/Conversation
5. Define a phased rollout (C1/C2/C3) that includes all requested providers honestly:
   - which are real in C2
   - which are business-gated in C2
   - which require a bridge in C3 (or explicitly remain out-of-scope)
6. Add acceptance criteria for each phase (what “done” looks like for users).

## Handoff

- If complete: return a markdown matrix and rollout plan, plus 3-5 explicit “user expectation resets” (one-liners) that must appear in UI copy.
- If blocked: list exactly what’s unknown (account type assumptions, deployment model, whether a bridge is acceptable) and what decision is needed from the user.
