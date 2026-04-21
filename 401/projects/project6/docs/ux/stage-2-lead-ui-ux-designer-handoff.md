# Stage 2 Handoff

## Summary Of Design Decisions And Rationale
- The game uses a two-panel structure so the player can correlate movement on the surface map with immediate underground feedback without opening separate views.
- Movement is grid-snapped and scanning is heuristic rather than physically realistic to keep the game readable, teachable, and small enough for a static browser implementation.
- The radar language separates anomaly types by both shape and behavior over repeated scans, not only by color, so the player can learn the difference between a target, a cave, a stream, and a terrain boundary.
- Narrow-screen behavior keeps both the map and radar visible at the same time because hiding either one would break the core deduction loop.
- Accessibility is built into the spec through keyboard support, text summaries, reduced-motion behavior, and non-color-only differentiation.

## Changed Files
- `docs/specs/gpr-game-ui-spec.md`
- `docs/specs/gpr-browser-game-ux-spec.md`
- `docs/ux/stage-2-lead-ui-ux-designer-handoff.md`

## Open Risks, Assumptions, And Unresolved Questions
- The authoritative spec now recommends a forgiving `3`-marker system. Stage 3 should implement that exact rule to avoid re-opening the UX decision.
- If the generated terrain patches are too small or too frequent, terrain transitions may become visual clutter instead of useful signal context.
- The radar summary text must stay synchronized with the visual signal patterns; if the text is too generic, accessibility will drop sharply.
- Touch controls are specified for narrow screens, but the exact arrangement may need minor adjustment once the real viewport constraints are visible in implementation.
- A superseded draft remains in `docs/specs/gpr-browser-game-ux-spec.md`; it has been labeled as non-authoritative to prevent ambiguity.

## Explicit Implementation Boundaries For The Next Role
- The next role should implement only the structures and behaviors described in [gpr-game-ui-spec.md](/Users/sethfrandsen/Desktop/school/Winter-2026/401/projects/project6/docs/specs/gpr-game-ui-spec.md).
- The next role may choose concrete colors, dimensions, and animation timings within the documented constraints, but it should not invent new mechanics, hidden views, or additional game systems.
- The next role should not replace the split-view model, remove the text radar summary, or convert movement into physics-driven freeform motion.
- The next role should keep the anomaly signal families distinct exactly by their documented footprint: metal is tight and repeatable, caves are wide and hollow, streams are ribbon-like, and terrain boundaries shift the baseline instead of acting like compact objects.
- The next role should implement the forgiving `3`-marker rule from the authoritative spec rather than choosing a different survey-failure model.

Ready for: developer
