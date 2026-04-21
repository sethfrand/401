# Stage 2 B-Scan Variant Handoff

## Summary Of Design Decisions And Rationale
- The second variant is centered on a live B-scan history instead of a single local radar snapshot, so the player learns by comparing echoes across repeated passes.
- The subsurface-map feature is intentionally limited during active play to a `5 x 5` local reveal window with `3` charges. That keeps the feature useful for learning without turning the game into a constant x-ray view.
- The full truth map is reserved for post-run debrief, which preserves the deduction loop while still satisfying the request to view the subsurface map.
- The layout keeps the surface map, B-scan, and subsurface panel visible at the same time because hiding one breaks the relationship between movement, scan accumulation, and truth-map interpretation.

## Changed Files
- `docs/specs/gpr-bscan-ui-spec.md`
- `docs/ux/stage-2-bscan-lead-ui-ux-handoff.md`

## Open Risks, Assumptions, And Unresolved Questions
- The developer will need to tune B-scan history length and signal intensity so the metal clue stays readable without making streams or caves irrelevant.
- The `4`-second reveal duration and `5 x 5` local window are intentionally conservative. Minor tuning may be needed if the first implementation feels either too generous or too restrictive.
- Narrow-screen layouts will need careful spacing so the B-scan and subsurface panel remain legible without becoming too short.

## Explicit Implementation Boundaries For The Next Role
- Treat `docs/specs/gpr-bscan-ui-spec.md` as the sole authoritative Stage 2 spec for the second variant.
- Implement the new game only inside `bscan/`.
- Keep the B-scan as a scrolling historical view, not a static single-column local readout.
- Keep the local reveal limited to `3` charges, a `5 x 5` footprint, and a `4`-second active window.
- Unlock the full truth map only after the run ends.
- Do not invent extra systems, progression layers, or permanent x-ray mechanics.

Ready for: developer
