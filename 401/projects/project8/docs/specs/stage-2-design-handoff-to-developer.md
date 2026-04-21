# Stage 2 Design Handoff To Developer

## Summary

This design package defines a desktop-first browser training simulator with a realistic instructional tone, a stabilized in-air starting state, and a single guided lesson that teaches elevator, aileron, rudder, and throttle through direct cause-and-effect feedback.

## Required Runtime Surfaces

- landing/briefing screen
- control familiarization overlay
- main flight viewport
- floating lesson panel
- right-side instrument stack
- lower control reference strip
- pause overlay
- completion summary card

## Required Control Mapping

Keyboard is the primary input.

| Function | Primary Input | UI Feedback |
| --- | --- | --- |
| Pitch up | `ArrowDown` or `S` | elevator hint flashes in control strip |
| Pitch down | `ArrowUp` or `W` | elevator hint flashes in control strip |
| Roll left | `ArrowLeft` or `A` | bank hint flashes |
| Roll right | `ArrowRight` or `D` | bank hint flashes |
| Rudder left | `Q` | yaw hint flashes |
| Rudder right | `E` | yaw hint flashes |
| Throttle up | `=` or `]` | throttle gauge animates upward |
| Throttle down | `-` or `[` | throttle gauge animates downward |
| Pause/resume | `Space` | pause card toggles |
| Reset | `R` | reset confirmation pulse |

Mouse support is secondary and limited to UI buttons for start, pause, resume, reset, and control help.

## Lesson Logic Expectations

- Begin with the aircraft already trimmed near straight-and-level cruise.
- Present only one training objective at a time.
- Advance the lesson after the learner demonstrates the requested control effect, not after a fixed timer alone.
- Keep coaching language plain and short.
- When the learner destabilizes the aircraft too far, show a recovery prompt instead of failing the lesson immediately.

## Layout Specification

### Desktop

- Use a wide layout with the flight viewport as the dominant canvas.
- Anchor the lesson panel left of center without blocking the horizon reference.
- Dock the instrument stack on the right edge.
- Keep utility actions in a thin top bar.
- Keep the controls legend along the bottom edge.

### Narrow Layout

- Preserve the flight viewport height as much as possible.
- Collapse the instrument stack into a two-column compact block if needed.
- Keep the lesson panel above the control reference strip.
- If the viewport becomes too small for active training, show a warning that a desktop keyboard is recommended.

## Instrument Behavior Expectations

- Attitude indicator should be the most visually prominent instrument.
- Airspeed and altitude should update continuously enough for cause-and-effect learning.
- Heading should visibly drift when rudder or bank input is applied.
- Vertical speed can be simplified but must communicate climb versus descent clearly.
- Throttle readout should display a percentage plus a directional change cue while adjusting.

## Copy Tone

- Clear and instructional.
- Avoid aviation jargon unless immediately explained.
- Prefer phrases such as:
  - "Raise the nose gently."
  - "Bank left and return to level."
  - "Add power to support the climb."

## Accessibility Requirements

- All critical controls must be visible in on-screen text.
- The current objective must remain available while flying.
- Status changes must use text labels in addition to color.
- Focus order on menus and overlays must be logical for keyboard users.
- Pause and reset buttons must be reachable without pointer-only interaction.

## Implementation Boundaries

- Do not add extra lessons, aircraft, weather systems, or airports.
- Do not replace the training-first layout with a game HUD.
- Do not hide core instrument data behind tabs or modal dialogs during flight.
- Do not make mouse steering mandatory for MVP.
- Keep runtime assets lightweight and implementation-friendly; no design-only dependencies are required.

## Changed Design Inputs

- `docs/ux/basic-controls-lesson-flow.md`
- `docs/design/flight-simulator-visual-spec.md`

## Open Risks And Assumptions

- The exact realism of the flight model still depends on implementation choices, so feedback should emphasize plausibility over simulation purity.
- Keyboard pitch mapping may feel inverted to some learners; the developer should keep the on-screen legend explicit.
- Narrow browser windows may support review and briefing well but remain suboptimal for active control.

Ready for: developer
