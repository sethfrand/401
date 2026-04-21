# Stage Reveal Clarity B-Scan Handoff

## Summary Of Design Decisions And Rationale

- The current reveal feature is not mechanically confusing, but it is weakly explained by the interface. The player has to mentally connect the reveal button, the map highlight, and the truth panel instead of seeing one obvious inspection flow.
- The recommended fix is to make reveal behave like a temporary inspection tool with a clearer source-to-output relationship: highlight the local footprint more strongly, label it explicitly, and make the truth panel feel like the direct view of that exact area.
- The biggest usability gap is timer and availability feedback. A visible countdown plus clearer `reveals left` messaging will make the feature feel understandable at a glance.
- The truth panel should more clearly distinguish inactive, active, and debrief states so the player always knows whether they are looking at a temporary local inspection or the final full-map answer.

## Changed Files

- `docs/specs/gpr-bscan-reveal-clarity-spec.md`
- `docs/ux/stage-reveal-clarity-bscan-handoff.md`

## Open Risks, Assumptions, And Unresolved Questions

- The reveal footprint can become visually heavy if the tint and perimeter styling are both too strong, especially on rocky or sandy terrain.
- A live countdown improves clarity, but it adds one more moving UI element; the implementation should keep it compact and stable.
- If the truth panel meta area becomes too crowded, the developer may need to choose one primary countdown location and one secondary availability location rather than duplicating both everywhere.

## Explicit Implementation Boundaries For The Next Role

- Treat `docs/specs/gpr-bscan-reveal-clarity-spec.md` as the authoritative UX addendum for this pass.
- Keep the reveal rules unchanged: `5 x 5`, `3` charges, `4` seconds, full debrief after run end only.
- Improve reveal communication, labeling, state clarity, and panel relationship only.
- Do not add new mechanics, new reveal modes, or hidden views.
- Keep all implementation changes inside `bscan/`.

Ready for: developer
