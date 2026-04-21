# Natural Language Linux Terminal - Implementation Plan (Stage 1 Artifact)

## Objective
Build a CLI that converts natural language intents into safe Linux shell actions, with:
- command explanation before execution
- explicit confirmation layer
- sandbox mode

The target behavior is to let a user type requests like:
- "delete files larger than 1GB in downloads"
and then review a generated command plan before any command is executed.

## Scope and Non-Goals
In scope:
- NL request ingestion and intent-to-command translation
- safety policy checks and risk scoring
- explanation and confirmation UX in terminal
- sandboxed/dry-run execution path
- execution logging for auditability

Out of scope (initial release):
- autonomous background jobs
- GUI application
- remote machine orchestration
- destructive actions without confirmation

## Proposed Delivery Stages

### Stage 2 - Product/UX Specification (Role: Lead_UI_UX_Designer)
Purpose:
- Define terminal interaction model and user-facing safety flow.

Deliverables:
- CLI conversation patterns and command preview format
- confirmation prompts by risk level
- error and recovery messaging
- help/usage text patterns

Acceptance criteria:
- Every action path includes: intent summary, generated command(s), expected effect, and confirmation step.
- Destructive intents require explicit high-friction confirmation (e.g., typed confirmation token).
- Sandbox mode interaction is clear and reversible.

File ownership proposal:
- `docs/specs/ux/**`
- `docs/specs/content/**`
- `docs/handoffs/**`

Primary risks:
- ambiguous prompt design can mislead users about command impact
- inconsistent confirmation wording can reduce trust

### Stage 3 - Core Translation and Safety Engine (Role: developer)
Purpose:
- Implement parser/orchestrator that maps natural language to command plans and safety gates.

Deliverables:
- intent normalization and extraction pipeline
- command generation templates for supported operations
- policy engine for block/allow/rewrite decisions
- risk classifier (low/medium/high)

Acceptance criteria:
- For supported intents, system produces deterministic command plan + rationale.
- Unsupported or ambiguous requests fail safely with alternatives.
- Blocklist policies prevent unsafe direct execution (e.g., wide `rm`, unsafe glob patterns).

File ownership proposal:
- `src/nlp/**`
- `src/planner/**`
- `src/safety/**`
- `config/policies/**`
- `tests/unit/**`
- `docs/handoffs/**`

Primary risks:
- model/output hallucination leading to wrong command synthesis
- edge-case parsing of file sizes, paths, and shell operators

### Stage 4 - Execution Layer and Sandbox Mode (Role: developer)
Purpose:
- Add execution runtime with dry-run/sandbox and confirmation enforcement.

Deliverables:
- execution adapter for shell command invocation
- sandbox mode (dry-run by default in initial build)
- confirmation middleware bound to risk level
- structured logs for executed and blocked commands

Acceptance criteria:
- `--sandbox` guarantees no destructive filesystem changes.
- High-risk commands cannot run without explicit confirmation.
- Execution logs include timestamp, user intent, generated command, decision, and outcome.

File ownership proposal:
- `src/runtime/**`
- `src/confirm/**`
- `src/logging/**`
- `tests/integration/**`
- `docs/handoffs/**`

Primary risks:
- sandbox bypass through shell expansion/substitution
- environment-specific command behavior differences

### Stage 5 - Validation, Hardening, and Release Readiness (Role: developer)
Purpose:
- Verify safety guarantees and stabilize behavior for initial release.

Deliverables:
- safety regression tests and abuse-case suite
- end-to-end CLI tests for core scenarios
- release checklist and operational runbook

Acceptance criteria:
- Core scenarios pass end-to-end:
  - file cleanup with size filters
  - listing/report intents
  - blocked destructive patterns
- Safety tests cover confirmation bypass attempts and policy failures.
- Documentation includes known limitations and fallback guidance.

File ownership proposal:
- `tests/e2e/**`
- `tests/security/**`
- `docs/runbooks/**`
- `docs/release/**`
- `docs/handoffs/**`

Primary risks:
- insufficient adversarial tests for shell injection variants
- unclear rollback procedure after faulty execution

## Cross-Stage Safety Requirements
- Preview before run: always show intent summary + exact command(s).
- Explainability: include plain-language explanation of each command and expected effect.
- Confirmation: required for all write/delete/move operations; stricter for high-risk.
- Sandbox-first: default mode should be non-destructive until user opts into live execution.
- Policy-first execution: command execution must pass safety policy checks before shell invocation.

## Definition of Ready for Implementation
- UX flow approved for intent preview, confirmation, and sandbox indicators.
- Supported intent catalog prioritized (MVP operations list).
- Safety policy baseline defined (blocklist + risk thresholds).
- Test matrix drafted for normal, edge, and abuse scenarios.

## Dependencies
- Role handoff from planning to UX spec completion
- Agreement on supported command families for MVP
- Standardized policy config format for safety rules

## Global Risk Register
- Misinterpretation of natural language causing harmful commands.
- Shell injection risk via user text in generated commands.
- Incomplete sandbox isolation leading to unintended writes.
- User confusion between dry-run output and real execution.
- Permission/environment drift across Linux distributions.

## Mitigation Strategy Summary
- Restrict MVP to whitelisted command templates.
- Use argument-safe command construction (no raw string concatenation).
- Enforce mandatory confirmation + typed acknowledgments for high-risk actions.
- Maintain explicit sandbox/live mode banners in every run.
- Expand test coverage with adversarial prompt corpus and filesystem fixtures.
