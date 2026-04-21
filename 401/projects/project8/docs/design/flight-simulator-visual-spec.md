# Flight Simulator Visual Spec

## Design Intent

The simulator should feel like a disciplined training device, not an arcade game. The visual system should communicate realism through clarity, restraint, and instrument-first hierarchy.

## Refinement Intent

- Make the controls feel more cockpit-like and alive without turning the interface into a game HUD.
- Make the world read as motion-rich enough to support orientation, even with lightweight rendering.
- Reduce fear of "doing it wrong" by making recovery and active input states easier to read.

## Visual Direction

- Atmosphere: bright daytime training flight above layered terrain with a clean horizon line.
- Tone: instructional, calm, and technical.
- Surface treatment:
  - matte cockpit surfaces
  - low-glare cards
  - crisp instrument numerals
- Motion:
  - smooth aircraft attitude movement
  - subtle panel transitions
  - no decorative animations unrelated to flight state

## Layout Regions

### A. Top Utility Bar

- Left: lesson name and current step.
- Center: status chip showing `Flying`, `Paused`, or `Resetting`.
- Right: `Pause` and `Reset` actions.

### B. Main Flight View

- Occupies the majority of the screen.
- Shows horizon, sky gradient, distant terrain, a self-generating field, and a simple forward aircraft frame reference.
- Must remain readable behind overlays.

#### Procedural Field Treatment

- Use a scrolling patchwork-field look rather than a single static ground shape.
- Visual ingredients:
  - 3 depth bands below the horizon
  - 24 to 36 generated farmland parcels at any moment
  - muted greens, wheat tones, and soil browns
  - occasional diagonal access roads or hedgerow seams
- Motion rules:
  - forward motion should recycle parcels toward the horizon
  - heading changes should create lateral drift
  - bank should subtly rotate the field reference without overpowering the horizon line
- Readability rule:
  - parcels should stay soft-edged and low-detail enough that the horizon remains the primary pitch reference

### C. Central Lesson Panel

- Floating card anchored left-center on desktop.
- Displays:
  - current objective
  - short explanation
  - success progress
  - latest caution or coaching message
- This is the primary teaching surface.

### D. Right Instrument Stack

- Vertical stack with consistent panel sizing.
- Ordered by training importance:
  - attitude indicator
  - airspeed
  - altitude
  - heading
  - vertical speed
  - throttle readout
- Instrument stack should read as one cohesive module, not separate widgets.

### E. Lower Control Reference Strip

- Replace the plain legend with a persistent control deck.
- Group by flight function:
  - pitch
  - roll
  - yaw
  - throttle
  - utility

#### Control Deck Styling

- Each flight-axis group should feel like a compact avionics tile, not a text chip.
- Required visual parts per axis:
  - title
  - two labeled keycaps
  - a slim live-response lane
  - a short status word
- Status word examples:
  - `raising nose`
  - `lowering nose`
  - `banking left`
  - `yawing right`
  - `power increasing`
- Active cards should use:
  - brighter border contrast
  - inner glow
  - small directional sweep animation under 180ms
- Idle cards should still look tactile and intentional, not flat.

## Information Hierarchy

1. Outside attitude and horizon
2. Current lesson objective
3. Attitude indicator and airspeed
4. Active control deck feedback
5. Altitude and heading

If space becomes constrained, reduce decorative chrome before reducing lesson readability or instrument legibility.

## Design Tokens

### Color

- `--bg-sky-top`: `#7db7e8`
- `--bg-sky-bottom`: `#d9ecfb`
- `--terrain-far`: `#758a72`
- `--terrain-near`: `#4f624c`
- `--terrain-soil`: `#70563f`
- `--terrain-wheat`: `#a7925f`
- `--terrain-grid-line`: `rgba(34, 49, 41, 0.26)`
- `--panel-900`: `#14202a`
- `--panel-800`: `#1c2b36`
- `--panel-700`: `#2a3b48`
- `--line-soft`: `#4b6474`
- `--line-active`: `#9fd8ff`
- `--text-strong`: `#f5f7fa`
- `--text-muted`: `#c6d1da`
- `--accent-training`: `#ffb84d`
- `--accent-success`: `#77d38b`
- `--accent-caution`: `#ff7b5c`

### Typography

- Heading face: `"Space Grotesk", "Avenir Next", sans-serif`
- Numeric/instrument face: `"IBM Plex Mono", "SFMono-Regular", monospace`
- Body face: `"Instrument Sans", "Segoe UI", sans-serif`

### Spacing

- `--space-1`: `4px`
- `--space-2`: `8px`
- `--space-3`: `12px`
- `--space-4`: `16px`
- `--space-5`: `24px`
- `--space-6`: `32px`

### Shape

- Large panel radius: `18px`
- Small panel radius: `10px`
- Instrument bezel radius: `14px`
- Control deck tile radius: `16px`
- Keycap radius: `999px`

### Shadow

- Panel shadow: `0 18px 40px rgba(4, 10, 16, 0.28)`
- Overlay shadow: `0 10px 24px rgba(4, 10, 16, 0.2)`

## Interaction States

- Default panels remain opaque enough to separate from the horizon.
- Active lesson state uses `--accent-training`.
- Success state uses `--accent-success`.
- Caution state uses `--accent-caution`.
- Paused state desaturates the scene by roughly 35 percent and raises overlay prominence.
- Active control state should animate on press and release, not only change color.
- Recovery guidance should use caution styling, but the matching corrective control card should also highlight.
- First-use interaction states should favor reassurance:
  - `good`
  - `steady`
  - `ease off`

## Beginner Handling Guidance

- Target feeling:
  - 20 to 30 percent softer initial pitch response
  - 15 to 25 percent softer roll onset
  - stronger return-to-trim behavior when controls are released
  - mild damping increase before recovery warnings appear
- The app should still show believable lag between input and aircraft response.
- Do not flatten the airplane into on-rails motion; the goal is forgiving, not inert.

## Control Language

- Pitch wording must follow screen-direction expectation everywhere:
  - `ArrowUp` / `W`: raise nose
  - `ArrowDown` / `S`: lower nose
- Avoid "pull" and "push" wording for the first-time learner overlay in this refinement pass.
- Use directional copy first, then aircraft-behavior explanation second.

## Accessibility Guidance

- Body text contrast should meet WCAG AA against panel backgrounds.
- Instrument numerals must remain legible at a glance on common laptop screens.
- Never rely on color alone for success or caution; include icon or label.
- Keep lesson instruction text to one short directive plus one supporting sentence.
- Preserve visible keyboard labels for all critical controls.
- Motion reduction setting should minimize nonessential transitions while keeping flight state readable.
