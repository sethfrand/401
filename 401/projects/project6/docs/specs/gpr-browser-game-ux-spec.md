# GPR Browser Game UX Specification

Superseded by `docs/specs/gpr-game-ui-spec.md`, which is the authoritative Stage 2 spec for implementation.

## Purpose
This document defines the player-facing layout, interaction model, signal language, and accessibility behavior for the browser-based ground-penetrating radar game. It is implementation-ready and intentionally favors readable game feedback over realistic radar physics.

## Core Experience
- The player drives a radar cart across a top-down surface map.
- The left side answers: "Where am I and what surface am I crossing?"
- The right side answers: "What is under me right now, and how suspicious is it?"
- Winning depends on reading patterns over multiple passes instead of reacting to a single bright signal.

## Interaction Model

### Primary Loop
1. Move the radar cart across the surface map.
2. Watch the radar panel update continuously as the cart changes position.
3. Use repeat passes and the focused scan action to compare suspicious areas.
4. Place a marker on the current location when the player believes the metal object is below.
5. Receive a success or false-positive result, then restart or continue.

### Controls
| Input | Behavior | Notes |
| --- | --- | --- |
| `W A S D` or arrow keys | Move the radar cart one surface cell per input repeat | Hold input may repeat at a steady rate; movement remains grid-snapped |
| `Space` | Focus scan on current cell | Replays the signal with boosted contrast and freezes movement for 600-800 ms |
| `Enter` | Place dig marker / confirm guess | Tests the current x-y position only |
| `R` | Start a new run | Available from pause, win, or fail states |
| `P` | Pause or resume | Freezes animation and input except resume/reset |
| Mouse or touch | Click/tap a reachable cell to move there | Optional parity with keyboard; pathfinding is not required |
| Touch buttons on narrow screens | D-pad plus `Scan` and `Mark` buttons | Required for narrow-screen usability |

### Game Rules Visible To The Player
- The target is always a buried metal object below a traversable surface cell.
- Caves, streams, and terrain boundaries can look suspicious but are not valid targets.
- The player may make repeated scans before placing a marker.
- A wrong marker does not need to end the run immediately, but the game should clearly report the miss and allow one of these implementations only:
  - strict mode: immediate failure
  - forgiving mode: consume one of three markers
- Stage 3 should choose only one of the above and keep the rest of the UX unchanged. Forgiving mode is recommended for readability.

## Screen Layout

### Desktop Layout
- Breakpoint: `min-width: 960px`
- Use a two-panel split view with a fixed header above both panels.
- Panel ratio: `54%` surface map / `46%` radar panel.
- Gap between panels: `16-24px`.
- Keep the full game visible without page scrolling at common laptop heights.

### Desktop Wireframe
```text
+-----------------------------------------------------------------------------------+
| Header: Title | Terrain legend | Objective | Marker count | Pause/Reset           |
+-------------------------------------------+---------------------------------------+
| SURFACE MAP (54%)                          | RADAR READOUT (46%)                  |
|                                            |                                       |
|  [top-down terrain grid]                   |  [live subsurface scan area]         |
|                                            |                                       |
|  cart + movement path                      |  depth scale                          |
|  current cell highlight                    |  signal intensity bands               |
|  placed markers                            |  current scan line indicator          |
|                                            |  text summary of detected pattern     |
|                                            |                                       |
+-------------------------------------------+---------------------------------------+
| Footer: controls hint, current state, short instruction                           |
+-----------------------------------------------------------------------------------+
```

### Narrow-Screen Layout
- Breakpoint: `max-width: 959px`
- Convert the split view to a stacked layout.
- Order:
  1. Header/status
  2. Surface map
  3. Radar panel
  4. Large touch controls
- Target heights:
  - header: auto
  - map: `40-45vh`
  - radar: `30-35vh`
  - controls: `>= 88px` tall region
- Keep the radar summary text visible without opening overlays.
- Do not hide either core panel behind tabs; both must remain visible in the default play view.

## Surface Map Panel

### Map Model
- Use a top-down rectangular grid.
- Recommended implementation target: `18 x 12` cells on desktop, scaled responsively on narrow screens.
- Each cell belongs to one surface terrain type:
  - compact soil
  - rocky ground
  - wet ground
  - sandy ground
- Terrain regions should form readable patches instead of checkerboards.

### Surface Panel Elements
- Cart avatar:
  - centered inside the current cell
  - front-facing direction indicator is optional
  - always visually dominant over terrain
- Current scan cell:
  - outlined with a high-contrast ring
  - ring color must not be reused as the "target found" color
- Traversed path:
  - faint dotted trail for the last 8-12 visited cells
  - removable when reduced-motion mode is active
- Placed markers:
  - flagged icon or crosshair pin
  - wrong markers remain visible in a muted style
- Terrain legend:
  - always visible in header on desktop
  - collapsible to a single "Legend" button on narrow screens

### Terrain Visual Language
| Terrain | Surface Appearance | Radar Effect Intent |
| --- | --- | --- |
| Compact soil | warm brown, fine grain | clean baseline, medium attenuation |
| Rocky ground | gray-brown with coarse speckle | noisy upper bands, extra small reflections |
| Wet ground | cool dark brown/blue tint | blurred lower depth detail, softer edges |
| Sandy ground | pale tan with subtle ripples | cleaner shallow readings, lower contrast at depth |

## Radar Panel

### Readout Model
- The radar panel shows a stylized vertical subsurface slice centered on the cart's current surface cell.
- Depth runs from top to bottom.
- The newest focused signal should appear at the center of the panel, with recent scan history fading left and right, creating a readable "scan strip" without full realism.
- Include a depth ruler with three labeled bands:
  - shallow
  - mid
  - deep

### Radar Panel Elements
- Live scan canvas/readout area
- Current scan cursor line
- Signal intensity legend with three levels:
  - weak
  - medium
  - strong
- Text summary strip below the readout:
  - example: `Strong compact echo at mid depth`
  - example: `Broad hollow void crossing shallow to mid depth`
- Focus scan indicator:
  - visible cooldown ring or short countdown after `Space`

### Signal Language
The developer should not simulate physics. Instead, each anomaly type should use a deliberately distinct pattern family.

| Feature | Visual Signature | Recognition Rule For Player |
| --- | --- | --- |
| Buried metal object | compact bright amber/white hotspot with a narrow mirrored halo and a short downward shadow tail | strongest when centered; stays tight over 1-2 adjacent cells only |
| Cave | wide dark hollow pocket with bright upper and lower edges | reads as empty space; spans several adjacent cells |
| Underground stream | thin cyan ribbon or wavering band with repeated soft echoes below it | continuous and slightly meandering across multiple scans |
| Terrain transition | broad vertical seam or sloped boundary where background color/noise pattern changes gradually | changes the whole baseline instead of creating a single object |
| Ordinary noise | faint scattered speckles | never forms a stable shape across repeat passes |

### Overlap And Ambiguity Rules
- Overlapping anomalies should remain interpretable.
- If metal overlaps another signal, the metal hotspot still needs one preserved trait:
  - highest local contrast
  - tight footprint
  - repeatability on the same cell
- Terrain transitions may make the panel noisier, but they must not create the same compact hotspot used for metal.
- Streams and caves should be suspicious enough to cause second-guessing, but each must persist over wider horizontal space than the metal target.

## States And Feedback

### Gameplay States
| State | Surface Map Behavior | Radar Behavior | Copy / UI Treatment |
| --- | --- | --- | --- |
| Exploring | movement enabled | live updates | short prompt: `Scan for tight, repeatable signals.` |
| Focus scanning | movement temporarily locked | current signal contrast boosted, history dimmed | `Focused scan running` |
| Marker armed | current cell emphasized | radar frozen on last read | `Place marker here?` |
| Success | map locks, target location highlighted | metal signal remains visible, background dims | `Object confirmed.` |
| False positive | wrong marker shown | misleading signal annotated as cave/stream/boundary if known | `No metal object at this location.` |
| Paused | map dimmed | radar paused | `Paused` |

### Win/Loss Readout
- Success:
  - highlight the chosen cell on the map
  - add a concise explanation in the radar summary, such as `Tight repeatable echo matched buried metal`
- Failure:
  - keep the chosen cell marked
  - reveal the miss reason in plain language when possible:
    - `This was a cave ceiling reflection`
    - `This was a groundwater band`
    - `This was a terrain boundary`
- End-state overlays should not fully cover both panels; players should still see what signal caused the outcome.

## Accessibility Guidance

### Visual Accessibility
- Minimum contrast:
  - body text: `4.5:1`
  - large labels and essential icons: `3:1`
- Do not use color alone to distinguish anomaly types.
- Every anomaly class needs one additional cue beyond color:
  - metal: compact shape
  - cave: hollow interior
  - stream: ribbon continuity
  - boundary: broad seam
- Avoid thin low-contrast grid lines. The map must remain readable on average laptop screens.

### Motion And Sensory Accessibility
- Respect `prefers-reduced-motion`.
- Reduced-motion mode should:
  - remove shimmer from stream signals
  - replace scan sweeps with instant state updates
  - reduce path trailing and panel pulsing
- No flashing effects above 3 Hz.
- Audio, if added later, must remain optional and redundant with visible/readable feedback.

### Keyboard And Screen Reader Behavior
- Full keyboard play is required.
- Visible focus indicator must be present for:
  - reset
  - pause
  - scan
  - mark
  - legend/help controls
- Provide an ARIA live region or equivalent accessible status text for:
  - state changes
  - focused scan completion
  - success/failure results
  - current radar summary
- The radar panel should expose a text interpretation string, not just a canvas image.

### Touch Accessibility
- Touch targets must be at least `44 x 44px`.
- Place touch movement controls away from browser edges where possible.
- Keep `Scan` and `Mark` visually separated to reduce accidental confirmation.

## Implementation Boundaries

### Required For Stage 3
- Build the layout exactly as a two-panel desktop view and stacked narrow-screen view.
- Use grid-snapped movement, not freeform physics.
- Keep scans heuristic and pattern-based, matching the signal language table.
- Include the visible text summary under the radar readout.
- Implement the documented states and control scheme, with only one marker/failure rule selected.

### Explicitly Not Required For Stage 3
- No realistic electromagnetic simulation
- No zoom, minimap, or inventory systems
- No procedural cave art beyond simple readable shapes
- No advanced pathfinding for click-to-move
- No audio system unless time remains after the core loop works

## Acceptance Checklist For Implementation
- Both panels are visible together on desktop.
- Both panels remain visible together on narrow screens without tabs.
- The cart can move and trigger live radar updates.
- Focus scan, marker placement, pause, and reset are all exposed in UI and keyboard input.
- Metal, cave, stream, and terrain boundary signals are visually distinct by both color and shape.
- Success and false-positive states preserve enough context for the player to learn from the result.
- Reduced-motion behavior and readable text summaries are present.
