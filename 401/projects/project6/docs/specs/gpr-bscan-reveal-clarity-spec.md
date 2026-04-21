# GPR B-Scan Reveal Clarity Addendum

This document is the authoritative UX addendum for improving the reveal-window interaction in the `bscan/` variant. It supplements [docs/specs/gpr-bscan-ui-spec.md](/Users/sethfrandsen/Desktop/school/Winter-2026/401/projects/project6/docs/specs/gpr-bscan-ui-spec.md) and [docs/specs/gpr-bscan-usability-accessibility-pass-spec.md](/Users/sethfrandsen/Desktop/school/Winter-2026/401/projects/project6/docs/specs/gpr-bscan-usability-accessibility-pass-spec.md).

## Goal

Make the reveal feature feel more obvious and easier to read without changing its core mechanics:

- local reveal remains `5 x 5`
- reveal still uses `3` charges
- reveal still lasts `4` seconds
- full truth map still unlocks only after the run ends

The improvement target is comprehension, not feature expansion.

## Diagnosed Reveal Problems

- The player sees a reveal button, a ring on the map, and a truth panel, but the relationship between those three elements is weak.
- The reveal state is communicated mainly through text, so the player has to read instead of immediately recognizing what is active.
- Reveal charges and reveal timing are separated conceptually, which makes the feature feel more abstract than it should.
- The truth panel does not currently read like a direct magnified view of the highlighted map area.
- The inactive and active reveal states are visually too similar, which increases cognitive load.

## Interaction Direction

### Core Mental Model

The reveal feature should read as:

1. choose the current cart position
2. open a temporary inspection window around that position
3. compare the highlighted map area to the truth slice shown below

The UI should make this feel like a temporary inspection tool, not a hidden mode.

### Reveal Button State

- Keep the button label `Reveal`.
- Add adjacent or embedded support text that clarifies the cost and duration at a glance.
- Recommended compact formats:
  - `3 charges`
  - `4s window`
- When active, the button should visibly change state:
  - highlighted or pressed appearance
  - label remains `Reveal`
  - supporting text shifts to a countdown-like state such as `3.2s left`
- When charges are exhausted, the button should remain visible but clearly disabled in appearance.

### Reveal Status Placement

- The primary status strip should carry one short reveal sentence when reveal is active:
  - `Inspecting local 5 x 5 slice around current position.`
- The truth panel should carry the direct contextual label:
  - `Local reveal centered on current cart`
- Avoid repeating the same long sentence in three places.

## Surface Map Affordance

### Reveal Footprint

- Keep the current `5 x 5` footprint highlight, but strengthen its role as the source area for the truth panel.
- The reveal footprint should feel distinct from the active cell and path trail.
- Recommended treatment:
  - tinted overlay across the entire `5 x 5` reveal area
  - dashed boundary around the perimeter
  - stronger center-cell emphasis where the cart sits
- Add a subtle directional cue from the footprint to the truth panel only if it can be done lightly and without clutter. This is optional.

### Reveal Labeling

- During active reveal, show a compact label near the surface map header or within the status strip:
  - `Reveal area: 5 x 5 around cart`
- Do not require the player to infer footprint size from the grid alone.

## Truth Panel Direction

### Inactive State

- When reveal is inactive, the truth panel should look clearly dormant.
- Use short instructional copy:
  - `Press Reveal to inspect the highlighted area around your cart.`
- The panel should not look like live data is missing; it should look intentionally locked until reveal is used.

### Active State

- When reveal is active, the truth panel should read as the direct output of the highlighted footprint.
- Add a compact active header cluster containing:
  - mode label: `Local reveal`
  - footprint label: `5 x 5 around cart`
  - countdown: `4.0s`, decreasing while active
- This active cluster should be more informative than the current generic mode label alone.

### Debrief State

- Preserve the existing full-map debrief behavior.
- The debrief state should remain visually separate from local reveal so the player does not confuse temporary inspection with end-of-run truth view.

## Charge And Timer Feedback

### Charges

- Keep the reveal charge count in the top HUD.
- Also surface reveal availability near the truth panel or reveal button in a more action-oriented form:
  - `3 reveals left`
- This should be easier to parse than a bare numeric chip.

### Timer

- The countdown should appear only while reveal is active.
- Recommended locations:
  - truth panel meta area
  - reveal button support text
- The countdown should be numeric and visible, not implied through disappearance alone.
- If the timer is paused, the paused state should preserve the remaining time visually.

## Accessibility Priorities

### Visual Clarity

- Reveal-active state must be identifiable by more than color:
  - footprint tint
  - perimeter outline
  - active label
  - countdown
- Ensure the reveal area remains readable against all terrain types.

### Cognitive Load

- Reveal should answer three questions immediately:
  - what area am I inspecting?
  - how long is it visible?
  - how many reveals do I have left?
- Those answers should be visible without cross-referencing multiple distant UI regions.

### Screen Reader Guidance

- Announce reveal activation as a structured message containing:
  - local reveal active
  - footprint size
  - remaining charges
  - countdown start
- Announce reveal expiration with:
  - local reveal expired
  - remaining charges if any
- Ensure the truth panel mode label remains short and stable.

## Implementation Priorities

1. Strengthen the visual relationship between the surface reveal footprint and the truth panel.
2. Add explicit countdown feedback while reveal is active.
3. Make reveal availability and remaining charges more action-oriented near the reveal affordance.
4. Differentiate inactive, active, and debrief truth-panel states more clearly.
5. Reduce repeated reveal copy while keeping one clear primary status message.

## Explicit Implementation Boundaries

- Keep the reveal mechanics unchanged:
  - `5 x 5` local footprint
  - `3` charges
  - `4` seconds active duration
- Do not add zoom, drag, minimap, or new reveal modes.
- Do not change the debrief full-map unlock rule.
- Keep all changes inside:
  - `bscan/index.html`
  - `bscan/styles.css`
  - `bscan/game.js`

## Acceptance Criteria For The Developer

- A player can quickly tell what surface area is being revealed and where it appears in the truth panel.
- Reveal timing is visible as an explicit countdown while active.
- Reveal charges are easier to understand near the reveal interaction, not only in the top HUD.
- Inactive, active, and debrief states of the truth panel are visually distinct.
- The reveal interaction feels easier to understand without changing the underlying game rules.
