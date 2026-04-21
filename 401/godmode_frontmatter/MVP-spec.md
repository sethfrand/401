# MVP Spec: "Shard Runner"

## One-Sentence Pitch
A fast, top-down dodger: collect energy shards to reach a quota before time runs out, while avoiding drifting hazards.

## Target
One-afternoon MVP, single-page web game (no backend), minimal/no external assets, immediately playable on load.

## Core Loop
1. Start run.
2. Move to collect shards (score increases).
3. Avoid hazards; getting hit costs health and briefly stuns.
4. Win by collecting the shard quota before the timer ends. Lose by running out of time or health.
5. Optionally restart and try for a better score/time.

## Controls
- Keyboard: `WASD` or arrow keys to move.
- Action: `Space` to pause/unpause.
- Mouse/touch: not required for MVP.

## Camera + Playfield
- Single fixed arena (no scrolling).
- Player and entities constrained to arena bounds (cannot leave screen).

## Entities And Rules

### Player
- Health: 3 hearts.
- Speed: constant base speed; no sprint.
- Hit behavior:
  - On hazard collision: lose 1 heart.
  - Apply a brief invulnerability window (0.75s) to prevent instant multi-hit.
  - Apply brief knockback (small) and movement dampening (0.25s) so the hit is felt.

### Shards (Collectibles)
- Primary objective collectible.
- On collect:
  - Increment `shards_collected`.
  - Add score: +10.
  - Play a short visual pop (scale/flash) effect.
- Spawn rules:
  - Always keep exactly 3 shards present in the arena at a time.
  - When one is collected, spawn a replacement after 0.25s.
  - Spawn position must be at least 80px from the player.

### Hazards
Hazards are enemies you do not defeat; you only avoid them.

Hazard A: "Drifters"
- Behavior: move in a straight line with slow random direction changes.
- Count: starts at 2.
- Ramp: +1 drifter at 20s and +1 drifter at 40s (max 4).

Hazard B: "Dashers"
- Behavior: every 2.5s, pick a direction roughly toward the player and dash for 0.35s, then coast.
- Count: starts at 1.
- Ramp: +1 dasher at 30s (max 2).

Collision rule for all hazards:
- If a hazard overlaps the player (simple circle overlap is fine), it triggers a hit.

### Timer
- Run length: 60 seconds.
- Timer counts down; reaching 0 triggers loss (unless win achieved earlier).

## Win / Lose
- Win condition: collect 25 shards within 60 seconds.
- Lose condition: health reaches 0 OR timer reaches 0 before 25 shards collected.

## Scoring (Displayed)
- Score starts at 0.
- +10 per shard.
- End screen shows:
  - Result: WIN/LOSE
  - Shards collected / 25
  - Time remaining (if win) or 0 (if lose)
  - Final score

## UI Screens (Minimal)
- Title / Start screen:
  - Game name
  - Controls hint
  - "Press Enter to Start"
- In-game HUD:
  - Hearts (3)
  - Shards: `x / 25`
  - Timer: `mm:ss` (or `ss.s` rounded)
  - Score
- Pause overlay:
  - "Paused" + "Press Space"
- End screen:
  - Summary (above)
  - "Press Enter to Restart"

## Difficulty Ramp (Must Implement)
Only ramp via adding hazards at fixed times (see hazards). No other dynamic tuning in MVP.

## Audio
Out of scope for MVP.

## Out Of Scope (Explicit)
- Multiple levels/arenas
- Bosses, weapons, or player attacks
- Power-ups or upgrades
- Persistent progression, high score storage, accounts, backend
- Touch controls and accessibility remapping UI (keyboard-only is enough)
- Sound/music
- External art assets (spritesheets, images); use code-drawn shapes only
- Mobile layout polish beyond "it fits on screen"

## Builder Assumptions To Preserve
- Single HTML page using a single `canvas` element for playfield rendering.
- No external libraries; only vanilla JS.
- Deterministic counts and thresholds as specified (3 shards always present; 25 shards to win; 60s timer; hazard ramp timestamps).

