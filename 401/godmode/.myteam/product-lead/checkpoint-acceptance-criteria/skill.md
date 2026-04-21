---
name: "checkpoint-acceptance-criteria"
description: "Define testable acceptance criteria for C1/C2/C3 that reflect provider constraints and security gates."
tags: ["product", "acceptance-criteria", "checkpoints", "risk"]
use_when: ["a checkpoint is starting and needs explicit exit criteria", "engineering is blocked on ambiguous 'done' definition", "provider limitations require scope tradeoffs"]
---

# Checkpoint Acceptance Criteria

Use this skill to turn a vague milestone (C1/C2/C3) into testable, user-facing acceptance criteria that engineering and security can implement and verify.

Do not use this skill to restate tasks. The output must be verifiable (a human can check it).

## Resources

- `.myteam/CHECKPOINTS.md`
- Provider feasibility output (for example from `product-lead/provider-feasibility-matrix`)
- Security gate list from `privacy-security` for the target checkpoint

## Workflow

1. Identify the target checkpoint (`C1`, `C2`, or `C3`) and list the owned roles from `.myteam/CHECKPOINTS.md`.
2. Write a short “user-visible promise” paragraph for this checkpoint (what a user can do).
3. Write acceptance criteria grouped by surface:
   - `Connections` (connect, disconnect, reconnect, eligibility gating)
   - `Inbox` (list, sort, unread semantics, provider badges)
   - `Conversation` (render, reply/send gating, attachments behavior)
   - `Search` (scope truth, filters, pagination)
   - `Activity/Health` (sync status, error states)
   - `Settings/Privacy` (what we store, retention, disconnect delete behavior)
4. For each criterion, include:
   - the supported providers and any provider-specific exceptions
   - the minimum test steps (“Given/When/Then” is fine)
   - an explicit “out of scope” statement for any requested provider that cannot be delivered in this checkpoint without a bridge/business requirements
5. Add “no-ship” blockers (1-5 bullets) that would halt the checkpoint if violated.

## Handoff

- If complete: deliver a single page of acceptance criteria with explicit provider caveats and a clear pass/fail checklist.
- If blocked: name the exact decision needed (for example: “bridge acceptable?” or “business-only connectors OK?”) and what changes based on the answer.
