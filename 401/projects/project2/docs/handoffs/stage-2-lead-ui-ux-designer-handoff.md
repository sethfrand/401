# Stage 2 Handoff - Lead_UI_UX_Designer

## Summary of Design Decisions and Rationale
1. Adopted a fixed six-state CLI interaction model (`intent_received` through `result_and_next_step`) to ensure no execution occurs before preview and confirmation.
Rationale: deterministic sequencing reduces safety regressions and preserves user trust.

2. Standardized preview format to always include intent, exact commands, expected effect, risk level, and required next action.
Rationale: users need both shell transparency and plain-language impact before approval.

3. Defined risk-based confirmation friction with mandatory typed token for high-risk actions.
Rationale: irreversible operations need intentional, contextual confirmation to prevent accidental loss.

4. Specified explicit sandbox/live mode banners and mode-dependent behavior.
Rationale: users must never confuse simulated outcomes with real filesystem changes.

5. Introduced copy deck conventions emphasizing unambiguous destructive wording.
Rationale: wording quality is part of the safety system; vague language increases harmful misclick/mistype risk.

## Changed Files
- `docs/specs/natural-language-terminal-interaction-spec.md`
- `docs/ux/natural-language-terminal-copy-deck.md`
- `docs/design/sandbox-and-confirmation-behavior.md`
- `docs/handoffs/stage-2-lead-ui-ux-designer-handoff.md`

## Open Risks, Assumptions, and Unresolved Questions
- Risk: path normalization may map "downloads" incorrectly in nonstandard environments.
Assumption: runtime path resolver can surface disambiguation options before command generation.

- Risk: predicted impact in sandbox mode (file counts/size reclaimed) may differ at live execution time.
Assumption: implementation will timestamp preview and re-validate targets right before execution.

- Risk: token format may be too strict for accessibility needs.
Unresolved: should there be an optional accessible alternate confirmation path with equivalent safety?

- Risk: risk classification thresholds may vary by operation context (single directory vs wildcard paths).
Unresolved: exact safety policy thresholds need Stage 3/4 alignment.

## Explicit Implementation Boundaries for Next Role
- Next role may implement command planning, risk classification, confirmation middleware, and sandbox execution behavior.
- Next role must preserve exact UX ordering and mandatory preview-before-run contract from Stage 2 specs.
- Next role may refine copy only if semantic safety constraints remain intact:
  - destructive actions must explicitly state permanence
  - high-risk flows must require typed confirmation token with target context
  - sandbox output must explicitly state no destructive changes are applied
- Next role must not remove or bypass mode banners, risk labels, or confirmation gates.

Ready for: developer
