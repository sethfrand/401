# QA Report: Shard Runner (MVP)

Date: 2026-04-13

## Summary (Ship Gate)

Status: **CONDITIONAL PASS** (meets MVP spec by inspection; runtime not playtested here; 1 minor maintainability nit)

What I verified:
- **Code inspection** against [MVP-spec.md](/Users/sethfrandsen/Desktop/school/Winter-2026/401/godmode_frontmatter/MVP-spec.md) and [CONTENT.md](/Users/sethfrandsen/Desktop/school/Winter-2026/401/godmode_frontmatter/CONTENT.md).
- **Static validation**: `node --check game.js` passes (syntax OK).

What I did not verify (runtime):
- I did not run the game in a browser in this environment, so collisions/feel are not empirically playtested here. (The build is a browser game; runtime verification requires opening [index.html](/Users/sethfrandsen/Desktop/school/Winter-2026/401/godmode_frontmatter/index.html) via the instructions in [RUNNING.md](/Users/sethfrandsen/Desktop/school/Winter-2026/401/godmode_frontmatter/RUNNING.md).)

## Top Issues (Prioritized)

### P3 (Minor): Shard Spawn Queue Can Accumulate “Extra” Entries

Impact:
- If multiple shards are collected quickly, multiple spawns are queued; the loop only spawns while `Shards.length < 3`, leaving some queued timestamps that will spawn later. This is not wrong for gameplay, but it means the queue doesn’t strictly represent “missing shards” and may be confusing to maintain.

Evidence:
- [game.js](/Users/sethfrandsen/Desktop/school/Winter-2026/401/godmode_frontmatter/game.js) enqueues one spawn per collection, but only consumes while shard count is below 3.

Repro:
1. Collect multiple shards quickly.
2. Wait; observe consistent respawns even if the queue had stacked.

Recommendation:
- Optional cleanup: cap queue length or model “missing shard count” explicitly.

## Resolved Since Prior QA

- **P1 resolved:** `game.js` no longer forces `canvas.style.width/height` inline (CSS can control responsive sizing).
- **P2 resolved:** `RUNNING.md` wording now matches the respawn delay behavior (notes it can briefly drop to 2).

## MVP Acceptance Checklist (Tied To Spec)

### Build/Run
- [ ] Per [RUNNING.md](/Users/sethfrandsen/Desktop/school/Winter-2026/401/godmode_frontmatter/RUNNING.md), the game loads in a modern browser and accepts keyboard input immediately.
- [ ] Controls match spec: `WASD`/arrows move, `Space` toggles pause, `Enter` starts/restarts.

### Core Rules
- [ ] Timer starts at **60 seconds** and counts down only while running (pause stops the timer).
- [ ] Win condition: collecting **25 shards** ends the run as **WIN** immediately.
- [ ] Lose condition: timer reaches **0** before 25 shards OR health reaches **0** ends the run as **LOSE**.

### Player Hit Behavior
- [ ] Player starts with **3 hearts**.
- [ ] Hazard collision reduces hearts by **1**.
- [ ] After a hit, player is invulnerable for ~**0.75s** (no instant multi-hit).
- [ ] After a hit, player has a brief “felt” response (knockback and ~**0.25s** movement dampening).

### Shards
- [ ] Shards increment `shards_collected` on pickup and add **+10 score** each.
- [ ] Shard replacement spawns ~**0.25s** after collection.
- [ ] Shard spawns are at least **80px** away from the player.
- [ ] There are typically **3 shards** in the arena; brief dips are acceptable during the respawn delay.

### Hazards And Ramp
- [ ] Start hazards: **2 drifters** and **1 dasher**.
- [ ] Ramp: add **+1 drifter at 20s**, **+1 dasher at 30s**, **+1 drifter at 40s**.
- [ ] Drifters drift with occasional direction changes.
- [ ] Dashers dash roughly toward the player about every **2.5s** for ~**0.35s**, then coast.

### UI Screens (Minimal)
- [ ] Title screen shows game name and “Press Enter to Start”.
- [ ] In-game HUD shows: hearts, shards `x / 25`, timer, score.
- [ ] Pause overlay shows “Paused” and “Press Space”.
- [ ] End screen shows WIN/LOSE, shards collected, time remaining (win) / 0 (lose), final score, and “Press Enter to Restart”.

### Out Of Scope Confirmations (Must Stay Out)
- [ ] No audio, power-ups, upgrades, weapons, multiple levels, persistence, backend, external art assets.
