# Stage Usability And Accessibility B-Scan Handoff

## Summary Of Design Decisions And Rationale

- The current friction is primarily structural, not mechanical. The game already exposes the right information, but too much vertical space is spent on chrome, duplicated copy, and equal-weight panels.
- The recommended fix is to make the workspace flatter and more task-oriented: compact the top bar, introduce one primary status strip, keep the surface map and B-scan as the dominant row, and move the subsurface view into a shorter support row that remains visible at all times.
- The pass also simplifies the control hierarchy so `Scan`, `Reveal`, and `Mark` read as the primary gameplay actions, while `Pause` and `New Run` become quieter system controls.
- Accessibility improvements are focused on reducing cognitive load: one primary state region, clearer focus hierarchy, tighter copy, and more stable control placement on touch layouts.

## Changed Files

- `docs/specs/gpr-bscan-usability-accessibility-pass-spec.md`
- `docs/ux/stage-usability-accessibility-bscan-handoff.md`

## Open Risks, Assumptions, And Unresolved Questions

- The exact laptop fit will still depend on implementation details such as final padding, header height, and canvas minimum heights.
- The subsurface panel should become visually shorter during active play, but the developer still needs to preserve enough clarity for the local reveal and debrief map.
- The current wave-based B-scan renderer may still need small visual tuning after the layout is compacted, especially if the B-scan canvas becomes slightly shorter.

## Explicit Implementation Boundaries For The Next Role

- Treat `docs/specs/gpr-bscan-usability-accessibility-pass-spec.md` as the authoritative UX addendum for this pass.
- Keep the game inside `bscan/`; do not modify the root-level variant.
- Improve structure, spacing, status hierarchy, and control grouping, but do not add new mechanics.
- Do not hide any of the three core views behind tabs, drawers, or mode switches.
- Preserve the existing accessibility model and preferably simplify the spoken/visible status flow around one primary status region.

Ready for: developer
