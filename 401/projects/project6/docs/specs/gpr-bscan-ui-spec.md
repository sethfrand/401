# GPR B-Scan Variant UI Specification

This is the authoritative Stage 2 implementation spec for the second browser GPR game variant.

## Purpose
This spec defines the player-facing layout, interaction model, B-scan behavior, subsurface-map feature, signal language, and accessibility expectations for the isolated `bscan/` implementation. It prioritizes readable deduction gameplay over realistic radar physics and preserves the original root-level game as a separate version.

## Core Play Loop
1. Move the radar cart across the surface grid.
2. Read the live B-scan, which accumulates recent scan columns as the cart moves.
3. Use focused scans to sharpen suspicious echoes and compare them across multiple passes.
4. Use a limited subsurface-map reveal to inspect a local underground patch without exposing the full answer.
5. Mark the current location when the player believes the metal object is directly below.
6. Review the result and, after the run ends, inspect the full subsurface truth map to learn from the pattern.

## Layout Specification

### Desktop Layout
- Breakpoint: `min-width: 1120px`
- Use a three-row shell:
  - top status and controls bar
  - main two-column play area
  - bottom debrief and control hint strip
- Main column ratio:
  - left column `52%`: surface map and local reveal controls
  - right column `48%`: live B-scan and subsurface-map panel
- The right column is vertically split:
  - B-scan panel takes roughly `68%`
  - subsurface-map panel takes roughly `32%`
- All three active views must remain visible together without tabs on standard laptop screens.

### Desktop Structure
```text
+--------------------------------------------------------------------------------------+
| Header: title | objective | mode | markers | reveal charges | pause/reset            |
+---------------------------------------------+----------------------------------------+
| Surface Survey Grid                          | B-Scan Readout                        |
| terrain patches                              | scrolling scan history                |
| radar cart + trail                           | depth ruler                           |
| local reveal footprint                       | signal legend                         |
| markers                                      | plain-language summary                |
+---------------------------------------------+----------------------------------------+
| Local Subsurface Map                         | narrow truth-map legend + reveal info |
| current reveal window only during play       | after run: full truth map debrief     |
+--------------------------------------------------------------------------------------+
| Footer: controls hint | active scan state | result/debrief summary                  |
+--------------------------------------------------------------------------------------+
```

### Narrow-Screen Layout
- Breakpoint: `max-width: 1119px`
- Stack views in this order:
  1. header and status
  2. surface map
  3. B-scan
  4. subsurface-map panel
  5. touch controls
  6. footer hints
- Recommended heights:
  - map: `34vh` to `40vh`
  - B-scan: `28vh` to `32vh`
  - subsurface map: `22vh` to `26vh`
- Do not hide the B-scan or subsurface panel behind tabs.
- The reveal-charge status and radar summary must remain visible without opening secondary menus.

## Controls And Interaction Model

### Primary Controls
| Input | Action | Expected Response |
| --- | --- | --- |
| `W A S D` or arrow keys | Move one cell | Cart moves one grid cell and appends a new B-scan column |
| Hold movement key | Continuous stepped movement | Repeats at a steady interval while remaining grid-snapped |
| `Space` | Focus scan | Locks movement for `700ms`, boosts contrast for the newest B-scan column, and refreshes the local reveal window |
| `Enter` | Place marker | Tests the current cell against the buried metal target |
| `Tab` or `V` | Toggle local subsurface-map reveal | Shows or hides the local truth-map window during active play |
| `P` | Pause/resume | Freezes movement and scan updates |
| `R` | Start new run | Regenerates terrain, target, caves, and stream |

### Marker Rule
- Use the same forgiving `3`-marker rule as the first game.
- Each incorrect marker stays visible in a muted state.
- Reaching `0` remaining markers ends the run as a failed survey.
- A correct marker ends the run immediately as a success.

### Subsurface-Map Reveal Rule
- During active play, the player may reveal only a local truth-map window centered on the cart.
- The local reveal footprint is `5 x 5` surface cells by full depth.
- The player has `3` reveal charges per run.
- Opening the reveal panel spends `1` charge and keeps the local truth map visible for `4` seconds.
- The reveal window is schematic but truthful:
  - it shows feature classes and approximate boundaries
  - it does not animate or guess
- The full-map truth view is locked during active play.
- After success or failure, the subsurface panel switches into debrief mode and shows the full underground map for learning.

### Pointer And Touch
- Pointer input may support click-to-move only to directly adjacent cells.
- Narrow screens must include:
  - four-direction movement pad
  - `Scan`
  - `Reveal`
  - `Mark`
  - `Pause`
  - `Reset`
- Keep `Reveal` visually distinct from `Mark` so players do not confuse information gathering with commitment.

## Surface Survey Panel

### Surface Grid
- Recommended map size: `18 x 12` cells
- Terrain must form readable patches rather than noise.
- The cart, path trail, placed markers, and current reveal footprint must all be visible.

### Surface Elements
- Cart marker:
  - visually dominant
  - centered in the active cell
- Active cell:
  - high-contrast ring
  - not the same color as success state
- Path trail:
  - last `10` visited cells on desktop
  - simplified in reduced-motion mode
- Reveal footprint:
  - dashed rectangle or soft overlay showing the current `5 x 5` reveal area when reveal mode is active
- Incorrect markers:
  - remain on the map in a muted crossed-out state

## B-Scan Readout

### B-Scan Model
- The B-scan is the primary live sensor view.
- Horizontal axis:
  - recent scan columns ordered from oldest on the left to newest on the right
  - target history length: `20` to `24` columns
- Vertical axis:
  - depth from shallow at top to deep at bottom
- Each movement step creates a new scan column.
- A focus scan replaces the newest column with a sharper high-contrast version instead of inventing new data.
- The newest column should be outlined or otherwise emphasized.

### B-Scan Panel Elements
- Depth ruler with `shallow`, `mid`, and `deep`
- Modest signal legend for weak/medium/strong reflection
- Plain-language summary line
- Detail line describing why the current pattern behaves like metal, stream, cave, or terrain seam

### B-Scan Signal Families
| Feature | B-Scan Signature | Interpretation Rule |
| --- | --- | --- |
| Buried metal target | compact bright hyperbola-like arch or tight hotspot spanning `1-2` adjacent columns | strongest when centered and repeats tightly on nearby passes |
| Cave | wide dark cavity with brighter top and bottom edges across several columns | broader void, not a tight isolated return |
| Underground stream | thin wavering ribbon with a secondary echo beneath it | continuous band that meanders across multiple columns |
| Terrain transition | broad baseline shift or slanted seam changing the background tone | affects a wide region of the scan rather than a compact object |
| Ordinary noise | faint unstable speckle | inconsistent across repeat passes |

### Recognition Rules
- Metal must always preserve at least two of these traits:
  - tightest footprint
  - highest local brightness
  - strongest repeatability across adjacent passes
- Streams and caves may be bright or dramatic but must remain broader than the metal clue.
- Terrain seams may distort the background but must never collapse into a small isolated hotspot.

## Subsurface-Map Panel

### During Active Play
- The panel defaults to an inactive state with guidance text:
  - `Use Reveal to inspect a 5 x 5 truth window.`
- When the player spends a reveal charge:
  - show only the local `5 x 5` surface footprint around the cart
  - render the full depth for that footprint
  - keep it visible for `4` seconds, then return to the inactive state
- The panel must clearly label this as `Local reveal` rather than `full map`.

### Debrief Mode
- After success or failure:
  - replace the local reveal with the full subsurface truth map for the whole board
  - keep the cart position and markers visible for comparison
  - highlight the real target location and the player’s wrong markers, if any
- The debrief map is intended for learning and should not appear before the run ends.

### Truth-Map Language
| Feature | Truth-Map Treatment |
| --- | --- |
| Metal target | small bright amber node with compact halo |
| Cave | hollow charcoal pocket with pale rim |
| Underground stream | cyan ribbon crossing the underground layer |
| Terrain seam | broad ochre divider or band in the soil matrix |
| Neutral soil | subdued earth-tone background based on surface terrain |

### Truth-Map Rules
- Use clearer categorical rendering than the B-scan.
- Distinguish features by both shape and color.
- The truth map is accurate, but the active-play version is intentionally local and time-limited.

## UI States And Feedback
| State | Surface Map | B-Scan | Subsurface Panel | Feedback |
| --- | --- | --- | --- | --- |
| Exploring | movement enabled | new columns append on movement | inactive guidance | `Follow compact repeatable echoes.` |
| Focus scanning | movement locked briefly | newest column sharpens | refresh local reveal if visible | `Focused scan running.` |
| Reveal active | reveal footprint shown | live scan continues | local `5 x 5` truth window visible | `Local reveal active.` |
| Marker armed | current cell emphasized | latest B-scan frame preserved | current reveal state preserved | prompt for mark confirmation or clear mark action |
| Success | map locks | target signature remains visible | full truth map opens | `Object confirmed.` |
| False positive | wrong marker stays muted | misleading signature remains visible | no full truth map yet unless markers exhausted | plain-language reason |
| Failed survey | map locks | last misleading pattern preserved | full truth map opens | explain why the object was missed |
| Paused | all views dim slightly | scan updates stop | reveal timer pauses | `Paused` |

## Accessibility Guidance

### Visual Accessibility
- Minimum contrast:
  - body text `4.5:1`
  - major labels/icons `3:1`
- Do not rely on color alone for anomaly classes.
- The newest B-scan column, reveal footprint, and marker state must remain identifiable through outline, texture, or icon changes.

### Motion Guidance
- Respect `prefers-reduced-motion`.
- In reduced-motion mode:
  - disable animated scan sweeps
  - append B-scan columns without shimmer
  - reduce or remove path-trail fading
  - keep reveal timing but avoid pulsing overlays

### Keyboard And Screen Reader Guidance
- Full keyboard play is required.
- Provide visible focus styles for all header and touch controls.
- Include a live region for:
  - focus scan completion
  - reveal activation/expiration
  - marker results
  - pause/resume
  - current B-scan summary
- The B-scan must always have a text interpretation string.
- The subsurface-map panel must announce whether it is showing:
  - inactive guidance
  - local reveal
  - full debrief map

### Touch Accessibility
- Minimum touch target size: `44 x 44px`
- Keep `Reveal` and `Mark` separated by space and color treatment.
- Avoid placing the movement pad flush against screen edges.

## Plain HTML/CSS/JS Implementation Notes

### Suggested File Structure
- `bscan/index.html`
  - page shell
  - surface map panel
  - B-scan panel
  - subsurface-map panel
  - touch controls
- `bscan/styles.css`
  - responsive layout
  - terrain and panel styling
  - control states
  - reduced-motion rules
- `bscan/game.js`
  - terrain and anomaly generation
  - cart movement
  - B-scan history model
  - reveal-charge and reveal-window logic
  - debrief truth-map mode
  - accessible status text updates

### Rendering Expectations
- The B-scan may use `canvas` or positioned DOM cells.
- The truth-map panel may use:
  - a second canvas, or
  - a layered grid view
- Keep the B-scan model and truth-map model separate:
  - B-scan is interpretive and historical
  - truth map is exact and categorical

## Implementation Boundaries
- Build only the second variant inside `bscan/`.
- Do not modify the root-level `index.html`, `styles.css`, or `game.js`.
- Do not add new systems such as upgrades, inventory, scoring ladders, fog of war, or story scenes.
- Do not expose the full subsurface truth map during active play.
- Do not turn the reveal feature into a permanent always-on x-ray.
- Do not replace the B-scan with a static per-cell readout; the scrolling history is core to this variant.

## Implementation Acceptance Checklist
- `bscan/index.html` runs independently from the first game
- desktop shows surface map, B-scan, and subsurface panel together
- narrow screens keep all three views visible in a stacked layout
- movement appends B-scan history columns live
- focus scan sharpens the latest B-scan column
- reveal uses `3` charges and only shows a local `5 x 5` truth window during play
- full truth map appears only after success or failure
- metal, caves, streams, and terrain seams are distinct in both B-scan and truth-map contexts
- keyboard, touch, reduced-motion, and text-summary accessibility requirements are implemented
