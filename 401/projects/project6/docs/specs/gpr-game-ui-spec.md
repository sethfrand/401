# GPR Game UI Specification

This is the authoritative Stage 2 implementation spec for the browser GPR game.

## Purpose
This spec defines the player-facing layout, interaction model, signal language, state behavior, and accessibility requirements for the browser-based ground-penetrating radar game. It is written for a small plain `HTML/CSS/JS` implementation and prioritizes readable gameplay over realistic GPR simulation.

## Core Play Loop
1. Move the radar cart across the surface map.
2. Watch the radar panel update in real time as the cart crosses terrain and subsurface features.
3. Use repeated passes and a focused scan to compare suspicious patterns.
4. Mark the current location when the player believes the buried metal target is below.
5. Receive a success or false-positive result with enough context to learn why.

## Layout Specification

### Desktop Split-Screen
- Breakpoint: `min-width: 960px`
- Use a fixed three-row page shell:
  - top status/header bar
  - two-panel gameplay row
  - bottom instruction/status strip
- Two-panel ratio: `54%` surface map, `46%` radar readout
- Panel gap: `16px` to `24px`
- Both panels must remain visible without page scrolling on a common laptop viewport

### Desktop Structure
```text
+-----------------------------------------------------------------------------------+
| Header: title | terrain legend | objective | marker count | pause/reset           |
+-------------------------------------------+---------------------------------------+
| Surface Map                               | Radar Readout                         |
|                                           |                                       |
| top-down terrain grid                     | live subsurface scan view             |
| radar cart + current cell                 | depth ruler                           |
| recent path + placed markers              | intensity legend                      |
|                                           | signal summary text                   |
+-------------------------------------------+---------------------------------------+
| Footer: controls hint | current mode | result / accessibility status             |
+-----------------------------------------------------------------------------------+
```

### Narrow-Screen Layout
- Breakpoint: `max-width: 959px`
- Convert the split view into a stacked layout
- Order:
  1. header and game status
  2. surface map
  3. radar panel
  4. touch controls
  5. footer hint text
- Recommended heights:
  - map: `40vh` to `45vh`
  - radar: `30vh` to `35vh`
  - touch controls region: minimum `88px`
- Do not hide map or radar behind tabs, drawers, or mode switches
- Keep radar summary text visible in the default view

## Controls And Interaction Model

### Primary Controls
| Input | Action | Expected Response |
| --- | --- | --- |
| `W A S D` or arrow keys | Move the cart one cell at a time | Cart shifts on the surface map and radar updates immediately |
| Hold movement key | Continuous stepped movement | Repeats at a steady interval; remains grid-snapped |
| `Space` | Focus scan on current cell | Temporarily boosts radar contrast and locks movement for `600-800ms` |
| `Enter` | Place or confirm marker | Tests current location against the buried target |
| `P` | Pause/resume | Freezes animation and input except pause/reset |
| `R` | Start a new run | Regenerates terrain, anomalies, and target |

### Marker Rule
- Recommended default: forgiving mode with `3` total markers per run.
- Each wrong marker should remain visible in a muted state and reduce the remaining marker count by `1`.
- The final remaining marker reaching `0` ends the run as a failed survey.
- A correct marker ends the run immediately as a success.

### Pointer And Touch
- Pointer input may support click-to-move to a reachable nearby cell, but advanced pathfinding is not required
- Narrow screens must include on-screen controls:
  - four-way movement pad
  - `Scan` button
  - `Mark` button
  - optional `Pause` and `Reset` buttons if header controls become cramped

### Interaction Rules
- Movement is grid-snapped, not freeform
- The player should be encouraged to compare patterns across multiple passes rather than react to a single bright reading
- A focus scan should improve readability, not change the underlying anomaly data
- The result state must preserve the map position and last radar snapshot so the player can understand what happened

## Surface Map Panel

### Surface Grid
- Recommended map target: `18 x 12` cells on desktop
- Terrain should appear in readable patches, not noisy checkerboards
- All target placements must remain under traversable surface cells

### Surface Elements
- Cart marker:
  - visually dominant over terrain
  - centered in the active cell
  - optional facing indicator if movement direction is shown
- Active scan cell:
  - high-contrast outline ring
  - should not share the exact color used for success states
- Path trail:
  - show the last `8-12` visited cells
  - disable or simplify in reduced-motion mode
- Player markers:
  - crosshair or flag icon
  - incorrect markers remain visible in a muted style after evaluation

### Terrain Surface Language
| Terrain | Surface Treatment | Radar Baseline Intent |
| --- | --- | --- |
| Compact soil | warm brown, fine grain | clean baseline, medium attenuation |
| Rocky ground | gray-brown, coarse speckle | noisier shallow band with scattered reflections |
| Wet ground | darker cool-brown tint | blurrier deeper layers and softened edges |
| Sandy ground | pale tan, subtle ripple | cleaner shallow band, lower deep contrast |

## Radar Signal Language

### Radar Panel Structure
- Show a stylized vertical subsurface slice centered on the cart's current x-position
- Depth runs top to bottom
- Recent scan history may fade to the left and right of the current scan line to suggest motion history
- Include:
  - depth ruler with `shallow`, `mid`, and `deep` labels
  - intensity legend with `weak`, `medium`, and `strong`
  - text summary strip below the readout

### Signal Families
| Feature | Visual Signature | Player Interpretation Rule |
| --- | --- | --- |
| Buried metal target | compact bright amber/white hotspot, narrow mirrored halo, short shadow tail | strongest when centered; remains tight across only `1-2` adjacent cells |
| Cave | wide dark pocket with brighter upper and lower edges | reads as a hollow void spanning several cells |
| Underground stream | thin cyan ribbon or wavering band with soft echo repeats beneath | continuous and meandering across multiple scans |
| Terrain transition | broad seam or sloped boundary where baseline color/noise changes | affects the background across a wider area instead of behaving like a single object |
| Ordinary noise | faint scattered speckles | unstable and not repeatable across passes |

### Recognition Rules
- Metal must always preserve at least one unmistakable trait even in overlap:
  - highest local contrast, or
  - tightest footprint, or
  - strongest repeatability on the same cell
- Caves and streams should create doubt but stay visibly broader than the metal target
- Terrain transitions may make the radar noisier but must never create the same compact hotspot as metal
- Color alone must not be the only differentiator; shape and behavior over repeated scans are required

## UI States And Feedback Rules

| State | Surface Map Behavior | Radar Behavior | Feedback Rule |
| --- | --- | --- | --- |
| Exploring | movement enabled | live readout updates | show short prompt such as `Scan for tight, repeatable signals.` |
| Focus scanning | movement locked temporarily | current signal contrast increases; history dims | show `Focused scan running` and a short cooldown indicator |
| Marker armed | current cell emphasized | radar freezes on latest frame | ask for confirmation or clearly indicate active mark mode |
| Success | map locks and target cell highlights | metal signature stays visible while surrounding noise dims | show `Object confirmed.` with a short explanation |
| False positive | wrong marker remains on map | misleading signal stays visible and may be annotated | show plain-language reason when known |
| Paused | map dims | radar animation and updates stop | preserve current state and display `Paused` |

### Feedback Rules
- Do not fully cover both gameplay panels with an end-state overlay
- Success and failure messages should preserve enough context for the player to learn from the signal
- Radar summary text should translate the visual pattern into plain language, such as:
  - `Tight repeatable echo at mid depth`
  - `Broad hollow void from shallow to mid depth`
  - `Baseline shift across terrain boundary`

## Accessibility Guidance

### Visual Accessibility
- Minimum contrast:
  - body text: `4.5:1`
  - large labels and essential icons: `3:1`
- Avoid thin, low-contrast grid lines
- Every anomaly class requires both color and shape differentiation
- The active cell, scan state, and marker state must remain identifiable without color-only cues

### Motion And Sensory Guidance
- Respect `prefers-reduced-motion`
- In reduced-motion mode:
  - remove shimmer or sweep animations
  - replace pulsing with static emphasis
  - shorten or remove path trailing
- Avoid flashing effects above `3Hz`
- If audio is added later, it must remain optional and redundant with visible feedback

### Keyboard And Screen Reader Guidance
- Full keyboard play is required
- Visible focus styles are required for:
  - pause
  - reset
  - scan
  - mark
  - legend or help controls
- Provide a live status region for:
  - scan completion
  - pause/resume
  - success/failure
  - current radar summary
- The radar view must expose a text interpretation string in addition to any visual canvas output

### Touch Accessibility
- Touch targets must be at least `44 x 44px`
- Separate `Scan` and `Mark` controls to reduce accidental confirmation
- Keep controls away from screen edges where browser gestures may interfere

## Plain HTML/CSS/JS Implementation Notes

### Suggested Structure
- `index.html`
  - header/status bar
  - main gameplay region with map section and radar section
  - footer help/status area
  - touch controls container for narrow screens
- `styles.css`
  - layout shell and responsive breakpoints
  - panel styling, legends, control states, and reduced-motion rules
- `game.js`
  - grid movement state
  - terrain and anomaly data model
  - radar pattern renderer
  - game-state transitions and accessible status text updates

### Plain Build Expectations
- Use semantic sections and buttons rather than generic clickable `div` elements
- The radar readout may be rendered with:
  - `canvas`, or
  - positioned DOM layers
- Prefer CSS custom properties for terrain colors, signal colors, spacing, and state emphasis
- Keep the map and radar data models separate so terrain rendering and radar rendering can evolve independently
- Represent anomalies as simple typed objects with stable pattern rules rather than simulated physics equations
- Store the latest textual radar summary in DOM text, not only inside the render function

### Not Required
- No realistic electromagnetic simulation
- No inventory, upgrade, or economy systems
- No hidden views that replace the split-screen deduction loop
- No minimap, zoom mode, or advanced pathfinding
- No second authoritative UX spec; treat this file as the source of truth if earlier drafts differ

## Implementation Acceptance Checklist
- Desktop shows map and radar side by side
- Narrow screens show both panels stacked and visible together
- Cart movement is grid-snapped and updates radar live
- Focus scan, mark, pause, and reset exist in both UI and keyboard interaction
- Metal, cave, stream, and terrain transition signals are distinguishable by both color and footprint
- Success and false-positive states preserve learning context
- Reduced-motion behavior and accessible text summaries are implemented
