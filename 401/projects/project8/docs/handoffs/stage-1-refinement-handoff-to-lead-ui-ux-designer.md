# Stage 1 Refinement Handoff: Project Planner to Lead_UI_UX_Designer

## Summary

The existing flight trainer should be refined, not expanded. The user wants the controls to feel cooler, the simulator to be easier to play, the outside field to feel self-generating, and the pitch arrows to stop feeling backwards.

## Required Design Focus

- Redefine the pitch mapping and control language so the expected arrow direction is unambiguous.
- Improve the control strip and active control feedback so the controls feel more intentional and polished.
- Specify how the simulator should become easier to play without changing the lesson structure:
  - calmer early handling
  - clearer control affordances
  - stronger recovery guidance
- Define a procedural field treatment for the outside view that can be implemented with lightweight browser rendering.
- Keep the app desktop-first and keyboard-first.

## Constraints

- Stay within the current MVP and single lesson.
- Do not add new game systems, aircraft, airports, or weather.
- Do not require complex rendering technology or heavy runtime assets.
- Do not edit implementation files.

## Developer-Relevant Questions To Resolve In Design

- Should pitch arrows follow screen direction or aircraft-control convention? The user feedback indicates screen-direction expectation should win here.
- What concrete UI changes make the controls feel “cooler”: richer active states, grouped flight axes, more cockpit-like styling, or stronger motion feedback?
- What procedural field style is both visually useful and simple to implement: scrolling patchwork farmland, contour bands, grid sectors, or layered strips?
- What specific easing changes should the implementation target for beginner-friendly handling?

## Reference Inputs

- `docs/plans/browser-flight-simulator-mvp-plan.md`
- `docs/specs/stage-2-design-handoff-to-developer.md`
- `src/sim.js`

## Open Risks

- If the design handoff stays subjective on “cooler,” implementation may drift into arbitrary polish.
- Procedural terrain can add visual noise if it competes with horizon readability.
- Easier handling can undermine realism if the guidance does not set acceptable tuning bounds.

Ready for: Lead_UI_UX_Designer
