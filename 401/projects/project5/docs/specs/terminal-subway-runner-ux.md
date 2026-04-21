# Terminal Subway Runner UX Spec

## Experience Goal

Create a fast, readable terminal endless runner that feels reactive within the limits of ASCII rendering. The player should be able to identify lane occupancy, immediate threats, and current posture in under a second.

## Minimum Terminal Size

- Minimum supported size: 80 columns x 24 rows
- Preferred size: 100 columns x 30 rows or larger
- If the terminal is smaller than minimum size, show a blocking resize message instead of starting the run.

## Screen Layout

### Start Screen

- Centered title: `TERMINAL SUBWAY RUNNER`
- One-line pitch below title: `Three lanes. Dodge, jump, slide.`
- Controls block:
  - `A / Left Arrow  move left`
  - `D / Right Arrow move right`
  - `W / Up Arrow    jump`
  - `S / Down Arrow  slide`
  - `Q              quit`
- Prompt line near bottom: `Press SPACE to start`
- Footer note: `Best in a terminal at least 80x24`

### In-Run Screen

- Top HUD row:
  - left: `Score`
  - center-left: `Coins`
  - center-right: `Distance`
  - right: `Speed`
- One divider row beneath HUD using `=` or `-`
- Playfield beneath divider:
  - three lanes with visible separators
  - rows scroll from top toward the player
  - player remains fixed on the bottom playable row
- Bottom status row:
  - short action/status text such as `JUMP`, `SLIDE`, `RUN`, or `CRASH`

### Game-Over Screen

- Centered heading: `RUN OVER`
- Summary block:
  - final score
  - coins collected
  - distance traveled
- Prompt lines:
  - `Press R to restart`
  - `Press Q to quit`

## Playfield Structure

- Three lanes of equal width
- Lane separators should remain visible at all times
- Suggested visual frame:
  - outer border: `|`
  - lane separators: `|`
  - floor emphasis on player row using `_`
- Recommended rendering depth: 12 to 16 rows
- The bottom playable row is reserved for the player avatar

## Symbol System

All symbols must remain ASCII-safe.

- Player running: `A`
- Player jumping: `^`
- Player sliding: `v`
- Empty lane cell: `.`
- Coin: `o`
- Blocking obstacle (train/wall): `#`
- Jump-required obstacle (low barrier): `-`
- Slide-required obstacle (high barrier): `=`

## Readability Rules

- Do not place more than one object in the same lane cell.
- Keep lane separators distinct from obstacle symbols.
- Do not use the same symbol family for coins and hazards.
- Maintain one blank row between the HUD divider and the first hazard row when possible.
- Preserve stable HUD positions so the eye tracks the playfield, not moving labels.

## Color System

Use color only as reinforcement, not as the sole signal.

- Player: cyan or green
- Coin: yellow
- Blocking obstacle: red
- Jump-required obstacle: magenta
- Slide-required obstacle: blue
- HUD labels: white or default bright text
- Game-over heading: red

## No-Color Fallback

- All objects must remain understandable from symbols alone.
- If color initialization fails, continue with monochrome rendering without changing gameplay.
- Status row text must explicitly name the player posture and crash state.

## Controls And Feedback

- Accept both WASD and arrow keys.
- Horizontal movement should apply immediately on the next frame.
- Jump and slide should each last long enough to visually register, around 2 to 3 row advances.
- If a new jump or slide input is ignored because the current posture is active, do not flash an error; just keep the current posture.
- When collecting a coin, briefly flash `COIN` in the status row.
- When crashing, freeze the playfield and switch immediately to the game-over screen.

## Accessibility And Motion Guidance

- Keep the frame cadence stable even as speed increases.
- Increase difficulty by shortening world-advance intervals rather than making input polling erratic.
- Avoid dense decorative characters around the playfield.
- Prefer high-contrast default colors from the terminal palette.
- Ensure the status row repeats the current posture for users who miss the avatar change.

## Developer Implementation Boundaries

- Keep runtime edits limited to:
  - `subway_runner.py`
  - `README.md`
  - `tests/test_subway_runner.py`
- Separate game-state logic from `curses` drawing so the core rules can be tested without an interactive terminal.
- The renderer may simplify spacing, but it must preserve:
  - three visible lanes
  - stable HUD fields
  - distinct symbols for each obstacle class
  - start, active-play, and game-over screens
  - monochrome fallback behavior

## Handoff Contract

Summary:
- Defined an ASCII-first terminal UX for a three-lane endless runner, including screens, symbols, controls, color fallback, and implementation constraints.

Changed files:
- `docs/specs/terminal-subway-runner-ux.md`

Open risks/blockers:
- Final lane width may need minor adjustment if the implementation reserves extra columns for borders in smaller terminals.
- Some terminals report arrow keys differently; the implementation should keep WASD as the primary reliable path.
- Color-pair availability varies by terminal theme, so symbol clarity remains the primary signal.

Ready for: developer
