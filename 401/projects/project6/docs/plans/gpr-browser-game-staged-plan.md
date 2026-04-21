# GPR Browser Game Staged Plan

## Goal
Build a small browser game where the player drives a ground-penetrating radar machine across a surface map while a second panel shows simulated GPR data in real time. The player must identify a buried metal object hidden at a random depth without being misled by caves, underground streams, or terrain/ground-type transitions.

## Assumptions
- Implementation target is plain HTML, CSS, and JavaScript because the repository does not currently define another stack.
- Scope is a single-page browser game with no backend requirement.
- Random generation must be readable and fair enough for repeat play, but not physically exact.

## Stage 1: Product Plan And Execution Handoff
- Primary role: `project planner`
- Objective: define execution sequence, acceptance criteria, ownership, and risks before any design or implementation begins.
- Deliverables:
  - staged project plan
  - role handoff package for design
  - initial risk register
- File ownership:
  - `docs/plans/**`
  - `docs/handoffs/**`
- Acceptance criteria:
  - at least 3 stages are defined
  - at least 2 non-planner roles are assigned across later stages
  - each stage has bounded scope and explicit editable paths
  - product goal, gameplay constraints, and delivery risks are documented
  - no implementation files are changed
- Exit gate:
  - design role can proceed without needing planning clarifications on game loop, UI split-view, content generation, or success/failure conditions

## Stage 2: UX And Interaction Spec
- Primary role: `Lead_UI_UX_Designer`
- Objective: define the player-facing structure and interaction model for the split gameplay/radar experience.
- Deliverables:
  - screen layout spec for playfield and GPR panel
  - control model for moving/scanning/interpreting radar feedback
  - terrain, subsurface, and false-positive visual language
  - accessibility notes for contrast, motion, and readable feedback
- File ownership:
  - `docs/design/**`
  - `docs/ux/**`
  - `docs/specs/**`
  - `assets/design/**`
- Acceptance criteria:
  - split-screen layout is defined for desktop and narrow screens
  - machine movement, scan feedback, and win/loss/readout states are specified
  - terrain transitions and subsurface anomalies are distinguishable in the design spec
  - buried target, caves, streams, and ground transitions each have a documented radar signature intent
  - implementation boundaries are stated so the developer can build without making design-direction decisions
- Exit gate:
  - developer has enough detail to implement layout, interaction flow, and feedback states without inventing the UX

## Stage 3: Core Game Slice
- Primary role: `developer`
- Objective: implement the playable single-page game shell and core simulation loop.
- Deliverables:
  - page structure and styles for the split-view game
  - player movement across the x-y surface map
  - terrain and underground generation model
  - real-time radar rendering tied to player movement
  - target detection, false positives, and win-state logic
- File ownership:
  - `index.html`
  - `styles.css`
  - `game.js`
  - `assets/**`
- Acceptance criteria:
  - player can move the radar machine across the surface map using documented controls
  - one panel shows traversable gameplay state and one panel shows live GPR output
  - terrain transitions into multiple ground types that affect the radar readout
  - a metal object spawns at a random valid underground location and depth each run
  - caves and underground streams spawn as false positives or ambiguous signals
  - player can make a find/mark decision and receive a correct success/failure result
- Exit gate:
  - game is playable from a browser by opening the main HTML entry point

## Stage 4: Balance, Verification, And Polish
- Primary role: `developer`
- Supporting role: `project planner` for final acceptance check if needed
- Objective: tune playability, reduce misleading edge cases, and verify the game meets the stated goal.
- Deliverables:
  - gameplay balancing adjustments
  - bug fixes for unfair or unreadable signal patterns
  - lightweight verification notes covering repeat runs and target/randomization behavior
- File ownership:
  - `index.html`
  - `styles.css`
  - `game.js`
  - `docs/handoffs/**`
- Acceptance criteria:
  - repeated runs produce varied but winnable scenarios
  - false positives are plausible but not indistinguishable from every real target
  - terrain transitions do not create broken or permanently misleading radar output
  - basic mobile/narrow-width behavior remains usable if Stage 2 specifies it
  - final handoff documents any known edge cases
- Exit gate:
  - implementation is stable enough for grading/demo use

## Cross-Stage Acceptance Criteria
- The game remains small in scope and runs as a static browser project.
- Gameplay and radar interpretation are both necessary to win.
- Non-target anomalies create uncertainty without making the game arbitrary.
- Each stage hands off bounded work to the next exact role.

## Handoff Sequence
1. `project planner` completes Stage 1 planning package and hands off to `Lead_UI_UX_Designer`.
2. `Lead_UI_UX_Designer` produces design and interaction specifications and hands off to `developer`.
3. `developer` implements the core game slice and, after that checkpoint, completes balance/polish work in a separate stage.

## Risk Register
- Radar readability risk: if target, stream, cave, and terrain signals are too similar, the game becomes guesswork.
- Scope risk: physically realistic GPR simulation is too large for a small browser game, so the implementation should stay heuristic and game-oriented.
- Layout risk: the side-by-side playfield/radar UI may become cramped on narrow screens without early UX decisions.
- Randomization risk: naive spawning could place the target in impossible or unfair locations relative to terrain transitions or anomalies.
- Delivery risk: the repository currently has no established app structure, so Stage 3 should keep file layout minimal unless Stage 2 or later repo changes justify more structure.
