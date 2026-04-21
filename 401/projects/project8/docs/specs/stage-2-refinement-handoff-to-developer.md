# Stage 2 Refinement Handoff To Developer

## Summary

This refinement package keeps the simulator as a single browser lesson but changes three key parts of the experience: pitch input must follow screen-direction expectation, the lower controls area becomes an active control deck, and the outside field becomes a lightweight procedural patchwork that reinforces motion and orientation. The overall handling should also become more forgiving for first-time players.

## Required Control Mapping

Keyboard remains the primary input.

| Function | Primary Input | Required UI Language |
| --- | --- | --- |
| Pitch up | `ArrowUp` or `W` | `Raise Nose` |
| Pitch down | `ArrowDown` or `S` | `Lower Nose` |
| Roll left | `ArrowLeft` or `A` | `Bank Left` |
| Roll right | `ArrowRight` or `D` | `Bank Right` |
| Rudder left | `Q` | `Yaw Left` |
| Rudder right | `E` | `Yaw Right` |
| Throttle up | `=` or `]` | `Power Up` |
| Throttle down | `-` or `[` | `Power Down` |
| Pause/resume | `Space` | `Pause` |
| Reset | `R` | `Reset` |

All lesson copy, visible legends, and pressed-state feedback must match this mapping exactly.

## Control Deck Specification

- Replace the current pill-only strip with a compact control deck made of grouped axis cards.
- Required parts for each flight-axis card:
  - axis label
  - paired keycaps
  - a slim live deflection meter
  - a short active-state label
- Utility controls may stay smaller and more compact than flight-axis cards.
- Active-state labels should update live:
  - `raising nose`
  - `lowering nose`
  - `banking left`
  - `banking right`
  - `yawing left`
  - `yawing right`
  - `power increasing`
  - `power decreasing`
- The control deck should feel more cockpit-like through state styling, not through decorative clutter.

## Easier Play Targets

- Tune the airplane for first-time control success:
  - reduce initial pitch sensitivity by roughly 20 to 30 percent
  - reduce initial roll onset by roughly 15 to 25 percent
  - increase damping and return-to-trim behavior when controls are released
  - surface recovery prompts earlier, before severe divergence
- Keep believable response lag and visible consequence; do not turn the simulator into binary on/off motion.
- Widen the combine-step corridor slightly so imperfect beginner recovery still counts as success.

## Lesson Copy And Feedback Adjustments

- Update pitch-language everywhere from pull/push to directional wording:
  - `Press Up to raise the nose`
  - `Press Down to lower the nose`
- Add one persistent helper line beneath the objective during active flight.
- During the first successful input in each new axis, show short, plain-language confirmation tied to the active control card.
- Recovery hints should appear before harsher caution copy when the learner begins drifting away from the target state.

## Procedural Field Specification

- Replace the mostly static lower terrain with runtime-generated parcels.
- Lightweight implementation guidance:
  - generate 24 to 36 parcel shapes or strips with deterministic rules
  - recycle them as the aircraft moves forward
  - offset them laterally from heading drift
  - tie a subtle rotation or skew response to bank
- Preferred visual read:
  - patchwork farmland
  - muted green, wheat, and soil palette
  - occasional seam lines or access roads
- The field must help with orientation and perceived motion, not become a high-detail texture layer.

## Runtime Surface Expectations

- Keep the existing briefing, overlay, lesson panel, instrument stack, pause state, and completion state.
- The main runtime surface changes are:
  - upgraded control deck presentation
  - corrected pitch mapping in all visible language
  - more forgiving control feel
  - procedural field motion in the viewport

## Accessibility Requirements

- Key bindings must remain readable in text at all times.
- Active control feedback must not rely on color alone; pair it with words and/or meter motion.
- Maintain adequate contrast on the control deck even when active.
- Keep motion subtle enough that the procedural field does not reduce legibility or trigger excessive distraction.

## Implementation Boundaries

- Do not add new lessons, aircraft, weather, airports, free roam, or scoring systems.
- Do not require mouse steering.
- Do not replace the training layout with a game HUD.
- Keep the terrain effect lightweight and browser-friendly.
- Limit behavior changes to beginner-friendly tuning, not a full flight-model rewrite.

## Changed Design Inputs

- `docs/ux/basic-controls-lesson-flow.md`
- `docs/design/flight-simulator-visual-spec.md`

## Open Risks And Assumptions

- Procedural field generation must stay visually quiet enough that the horizon remains the main pitch cue.
- Sensitivity reductions need implementation tuning; the percentages above are targets, not hard physics requirements.
- The stronger control deck treatment should still preserve a disciplined training tone rather than feeling arcade-like.

Ready for: developer
