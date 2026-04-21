# Stage 2 UI/UX Handoff

## Summary Of Design Decisions And Rationale
- The game is specified as a split-screen experience because the core deduction loop depends on seeing surface movement and radar feedback at the same time.
- Movement stays grid-snapped and scans stay heuristic so the developer can build a readable static-browser game without overcommitting to realistic GPR simulation.
- The radar language separates metal, caves, streams, and terrain transitions through shape, width, repeatability, and color so players can learn the difference through repeated passes.
- Narrow-screen behavior keeps both core panels visible in a stacked layout because hiding either panel would break the intended interpretation workflow.
- Accessibility is part of the core design, not a later add-on: keyboard play, live status text, reduced-motion behavior, and non-color-only signal differentiation are required.

## Changed Files
- `docs/specs/gpr-game-ui-spec.md`
- `docs/handoffs/stage-2-ui-ux-handoff.md`

## Open Risks, Assumptions, And Unresolved Questions
- The implementation still needs to choose whether a wrong marker ends the run immediately or consumes one limited attempt. The UI spec supports either, but one rule should be selected and applied consistently.
- Terrain patch generation must stay broad enough to read as intentional regions; overly fragmented terrain will make boundary signals feel noisy instead of informative.
- The radar summary text needs to stay synchronized with the underlying rendered pattern or accessibility will degrade quickly.
- The requested file ownership and the required handoff path conflict slightly because this handoff lives in `docs/handoffs/**`. This artifact was created because the stage instructions explicitly required it.

## Explicit Implementation Boundaries For The Next Role
- Build only the gameplay structure and behaviors defined in `docs/specs/gpr-game-ui-spec.md`.
- Keep the split-screen desktop layout and stacked narrow-screen layout; do not replace them with tabs, overlays, or alternate views.
- Keep movement grid-snapped and radar behavior pattern-based rather than physics-driven.
- Preserve the documented signal families:
  - metal is tight and repeatable
  - caves are broad and hollow
  - streams are ribbon-like and continuous
  - terrain transitions shift the baseline across a wider seam
- Include an always-visible textual radar summary and accessible status messaging.
- Do not add extra systems such as inventory, upgrades, minimaps, or realism-heavy simulation in Stage 3.

Ready for: developer
