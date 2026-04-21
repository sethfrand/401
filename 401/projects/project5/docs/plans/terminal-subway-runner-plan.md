# Terminal Subway Runner MVP Plan

## Goal

Build a local terminal game inspired by Subway Surfers: a three-lane endless runner with real-time movement, obstacles, scoring, collectible coins, speed ramping, and replay support.

## Recommended Stack

- Language: Python 3
- Runtime dependencies: none beyond the standard library
- Terminal approach: `curses` for real-time keyboard input and screen drawing

## Why This Stack

- The repository has no existing application stack to extend.
- Python standard library support keeps setup minimal.
- `curses` fits a keyboard-driven terminal game without introducing package installation risk.

## MVP Scope

- Single-player terminal game with a fixed-width playfield
- Three lanes
- Player actions: move left, move right, jump, slide, quit, restart after game over
- Obstacles:
  - low barrier requiring jump
  - high barrier requiring slide
  - train/wall blocker occupying a lane
- Coins that increase score when collected
- Increasing game speed over time
- Score, run distance, and coin count displayed in a HUD
- Start screen and game-over screen

## Out of Scope

- Sound
- Save files
- Menus beyond a lightweight start/restart prompt
- Multiple levels or environments
- External art assets
- Multiplayer

## Acceptance Criteria

- The game launches from a single documented command in a standard terminal.
- The player can switch among three lanes during active play.
- Jumping avoids low obstacles and sliding avoids high obstacles.
- Colliding with a blocking obstacle ends the run.
- Coins are collectible and visibly affect score or coin counters.
- Speed increases during the run to raise difficulty.
- The HUD updates during play with at least score and one additional metric.
- The game can be restarted after a loss without rerunning the program.
- The implementation uses only approved files from the implementation handoff.

## Stage Plan

### Stage 1: Planning

Owner: `project planner`

Deliverables:
- MVP scope and technical direction
- acceptance criteria
- ownership boundaries
- handoff to terminal UX design

Status:
- in progress for this stage only

### Stage 2: Terminal UX Spec

Owner: `Lead_UI_UX_Designer`

Deliverables:
- terminal layout spec
- player readability rules
- symbol/color system
- control and feedback spec
- implementation-ready UX handoff to `developer`

Writable paths:
- `docs/design/**`
- `docs/ux/**`
- `docs/specs/**`
- `assets/design/**`

### Stage 3: Implementation

Owner: `developer`

Deliverables:
- playable game implementation
- launch instructions
- lightweight verification notes

Proposed writable paths:
- `subway_runner.py`
- `README.md`
- `tests/test_subway_runner.py`

## Implementation Ownership Proposal

Stage 3 implementation files should be limited to:

- `subway_runner.py`
- `README.md`
- `tests/test_subway_runner.py`

If the `developer` needs to split the program into multiple files, that must be explicitly approved in the stage handoff before editing.

## Technical Direction

- Use a frame-based loop with non-blocking input.
- Represent the world as rows advancing toward the player.
- Spawn obstacles and coins by lane with increasing density and speed.
- Keep game-state logic separable from `curses` rendering where practical so basic logic can be verified without a live terminal.

## Risks And Assumptions

- `curses` is standard on macOS and Linux terminals, but Windows compatibility is not a target unless explicitly added later.
- Terminal dimensions may vary; the implementation should assume a minimum playable size and fail gracefully if the terminal is too small.
- Real-time key handling differs across terminals, so controls should prefer simple keys over escape-sequence-heavy combinations.
- Because the repository is greenfield, README setup instructions are part of implementation scope.
