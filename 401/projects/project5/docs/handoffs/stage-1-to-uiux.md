# Stage 1 Handoff To Lead_UI_UX_Designer

## Scope For Next Stage

Design the terminal UX specification for the MVP defined in `docs/plans/terminal-subway-runner-plan.md`.

## Required Next-Stage Outputs

- Terminal layout for:
  - start screen
  - in-run HUD
  - game-over screen
- Symbol system for player, obstacles, and coins
- Color usage guidance with a readable fallback for terminals without color
- Control mapping and input feedback guidance
- Accessibility/readability notes for fast-moving terminal gameplay
- Explicit implementation boundaries for `developer`

## Boundaries

- Do not implement code.
- Do not edit runtime files.
- Limit edits to design-owned documentation paths only.

## Proposed Design Questions To Resolve

- Which ASCII symbols best distinguish jumpable, slide-required, and blocking obstacles?
- How dense should HUD information be without obscuring the playfield?
- Which keys are most reliable for movement in a standard terminal?
- How should motion and lane depth be conveyed with simple characters?

## Handoff Contract

Summary:
- Created the implementation plan for a Python standard-library terminal endless runner and defined a three-stage delivery sequence.

Changed files:
- `docs/plans/terminal-subway-runner-plan.md`
- `docs/handoffs/stage-1-to-uiux.md`

Open risks/blockers:
- Final terminal UX decisions are still pending and may affect the exact renderer structure.
- `curses` assumptions are acceptable for local macOS/Linux terminals but not yet specified for Windows.

Ready for: Lead_UI_UX_Designer
