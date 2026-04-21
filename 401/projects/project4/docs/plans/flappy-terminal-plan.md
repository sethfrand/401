# Flappy Bird (Terminal) Build Plan

## Objective
Build a locally playable terminal-based Flappy Bird game with minimal setup and clear controls.

## Scope Constraints
- Terminal-first experience only (no GUI framework).
- Single-player local gameplay.
- No network or online leaderboard requirements.
- Keep dependencies minimal and practical.

## Proposed 3-Stage Sequence

### Stage 1: Planning and Architecture (Role: `project planner`) 
**Goal**
Define implementation boundaries, execution order, and acceptance targets.

**Deliverables**
- This plan document.
- Stage 1 handoff document for implementation team.

**Acceptance Criteria**
- Exactly 3 implementation stages are defined.
- Each stage lists file ownership, completion criteria, and key risks.
- Assumptions are explicit and minimal for local terminal execution.

**Primary Risks**
- Over-scoping early features (menus, multiple game modes).
- Ambiguous terminal requirements causing rework.

---

### Stage 2: Core Gameplay Implementation (Role: `developer`)
**Goal**
Ship a playable terminal Flappy Bird loop with gravity, jump input, scrolling pipes, collision, and score.

**Bounded Responsibilities**
- Choose runtime/language based on fastest local terminal viability.
- Implement deterministic game loop timing.
- Implement rendering suitable for standard local terminal size.
- Implement input handling for jump and quit.

**Acceptance Criteria**
- Game starts and runs from one documented command.
- Bird movement follows gravity + jump impulse behavior.
- Pipes scroll continuously and collisions end the run.
- Score increments when successfully passing obstacles.
- A game-over state allows restart without relaunching the process.

**Primary Risks**
- Terminal flicker/performance from naive redraw strategy.
- Input latency differences across terminal environments.
- Frame-timing drift causing inconsistent difficulty.

---

### Stage 3: Terminal UX Polish, Balancing, and Verification (Roles: `Lead_UI_UX_Designer`, `developer`)
**Goal**
Improve readability, tune difficulty, and verify reliability across basic terminal conditions.

**Bounded Responsibilities**
- Finalize text UI style: score placement, start/game-over prompts, controls hint.
- Tune constants (gravity, jump force, pipe spacing/speed) for fair play.
- Add quick validation checklist and smoke tests.
- Ensure graceful terminal restore on exit.

**Acceptance Criteria**
- UI text remains readable at common terminal sizes (e.g., 80x24).
- Difficulty curve allows at least a short learning window for new players.
- Exit/restart flows do not leave terminal in broken input/echo state.
- Basic smoke checks are documented and pass locally.

**Primary Risks**
- Over-tuning difficulty without objective test criteria.
- Terminal state cleanup bugs after interrupts or crashes.
- Cross-shell behavior differences (zsh/bash terminal modes).

## Global Assumptions
- Local development on a modern terminal in macOS/Linux.
- Keyboard input available (single-key jump, one key to quit/restart).
- Repository can add app code in later stages (none exists yet).

## Handoff Sequence
1. `project planner` completes Stage 1 docs and assigns Stage 2 implementation scope.
2. `developer` executes Stage 2 and reports build/run/test notes.
3. `Lead_UI_UX_Designer` + `developer` execute Stage 3 polish and final verification.
