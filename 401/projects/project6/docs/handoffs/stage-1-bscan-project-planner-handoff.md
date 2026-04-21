# Stage 1 B-Scan Variant Handoff

## Concise Summary
Stage 1 planning is complete for the second GPR game variant. The project now has a four-stage plan covering planning, UX/design specification, isolated implementation in a separate `bscan/` folder, and a final balance/verification pass for a B-scan-based radar game with a subsurface-map feature.

## Changed Files
- `docs/plans/gpr-bscan-variant-staged-plan.md`
- `docs/handoffs/stage-1-bscan-project-planner-handoff.md`

## Open Risks/Blockers
- The UX stage must define the subsurface-map feature carefully so it helps the player learn without making the search trivial.
- The B-scan needs a clear signal language for metal, caves, streams, and terrain seams or the implementation will drift into guesswork.
- The isolated `bscan/` folder should remain the default implementation target unless a later stage explicitly proposes a safer coexistence structure.

## Ready Checkpoint
- Next stage scope: produce design and interaction artifacts only for the second B-scan variant.
- Next stage editable paths:
  - `docs/design/**`
  - `docs/ux/**`
  - `docs/specs/**`
  - `assets/design/**`
- Next stage must not edit implementation files.

Ready for: Lead_UI_UX_Designer
