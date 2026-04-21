# GPR B-Scan Variant Staged Plan

## Goal
Build a second static browser game variant that coexists with the existing root-level GPR game. This version should let the player drive a radar cart across an x-y surface map, view a live B-scan style radar display built from consecutive passes, and optionally reveal a subsurface map layer for comparison and learning.

## Coexistence Strategy
- Keep the original game in the repository root unchanged.
- Place the second version in a dedicated sibling folder so it can be opened independently without overwriting the first game.
- Recommended implementation paths for the second version:
  - `bscan/index.html`
  - `bscan/styles.css`
  - `bscan/game.js`
  - `bscan/assets/**`

## Assumptions
- Implementation target is plain HTML, CSS, and JavaScript because the repository does not currently define another stack.
- Scope is a single-page static browser game variant with no backend requirement.
- The B-scan display should be game-readable rather than physically exact.
- The subsurface map feature may be a player-controlled reveal or reference mode, but its behavior must be defined by the design stage before implementation.

## Stage 1: Product Plan And Execution Handoff
- Primary role: `project planner`
- Objective: define the delivery sequence, file boundaries, acceptance criteria, and risks for the second variant before any design or implementation begins.
- Deliverables:
  - staged project plan for the B-scan variant
  - role handoff package for UX/design
  - coexistence and file-ownership guidance
- File ownership:
  - `docs/plans/**`
  - `docs/handoffs/**`
- Acceptance criteria:
  - at least 3 stages are defined
  - at least 2 non-planner roles are assigned across later stages
  - each stage has bounded scope and explicit editable paths
  - coexistence with the original root game is defined without overwriting existing files
  - no implementation files are changed
- Exit gate:
  - design can proceed without needing clarification on B-scan intent, subsurface-map feature scope, or file layout for the second variant

## Stage 2: UX And Interaction Spec
- Primary role: `Lead_UI_UX_Designer`
- Objective: define the player-facing layout, controls, B-scan behavior, and subsurface-map interaction model for the second variant.
- Deliverables:
  - layout spec for surface play area, B-scan panel, and subsurface-map feature
  - control model for movement, scanning, toggling/revealing the subsurface map, and marking the target
  - visual language distinguishing metal, caves, streams, terrain transitions, and truth-map information
  - accessibility notes for contrast, motion, and readable B-scan interpretation
- File ownership:
  - `docs/design/**`
  - `docs/ux/**`
  - `docs/specs/**`
  - `assets/design/**`
- Acceptance criteria:
  - the second variant layout is defined for desktop and narrow screens
  - the B-scan panel behavior over time and across movement is documented
  - the subsurface-map feature is clearly defined, including when and how it becomes visible
  - the target, caves, streams, and terrain transitions each have documented display behavior in both the B-scan and subsurface-map contexts
  - implementation boundaries are stated so the developer does not invent new mechanics
- Exit gate:
  - developer has enough detail to build the second variant without making design-direction decisions

## Stage 3: B-Scan Variant Implementation
- Primary role: `developer`
- Objective: implement the second playable static game without modifying the original root-level version.
- Deliverables:
  - separate HTML, CSS, and JavaScript entry point for the B-scan variant
  - player movement across the x-y surface map
  - terrain and underground generation model
  - live B-scan radar rendering based on recent movement/scans
  - subsurface-map viewing feature
  - target detection, false positives, and win-state logic
- File ownership:
  - `bscan/index.html`
  - `bscan/styles.css`
  - `bscan/game.js`
  - `bscan/assets/**`
- Acceptance criteria:
  - the original root game files remain untouched unless a later stage explicitly scopes shared navigation or documentation changes
  - the second variant is playable by opening `bscan/index.html`
  - the player can move the radar cart across the surface map using documented controls
  - the B-scan updates as the player moves or scans and reflects recent traversal history
  - a subsurface-map feature exists as documented by Stage 2
  - a buried metal target spawns at a random valid depth each run
  - caves and underground streams act as false positives or ambiguous signals
- Exit gate:
  - the second variant runs independently and satisfies the design spec at a core-playable level

## Stage 4: Balance, Verification, And Polish
- Primary role: `developer`
- Supporting role: `project planner` for final acceptance review if needed
- Objective: tune readability and fairness for the B-scan and subsurface-map variant and document remaining edge cases.
- Deliverables:
  - light gameplay and readability adjustments
  - bug fixes for confusing or unfair B-scan/subsurface-map interactions
  - verification notes and final handoff
- File ownership:
  - `bscan/index.html`
  - `bscan/styles.css`
  - `bscan/game.js`
  - `docs/handoffs/**`
- Acceptance criteria:
  - repeated runs produce varied but winnable scenarios
  - the B-scan remains readable enough to distinguish the metal target from streams, caves, and terrain seams
  - the subsurface-map feature adds understanding without nullifying the core deduction loop unless Stage 2 intentionally defines that tradeoff
  - narrow-screen behavior remains usable if Stage 2 specifies it
  - the final handoff documents known edge cases and verification status
- Exit gate:
  - the second variant is stable enough for demo or grading use

## Cross-Stage Acceptance Criteria
- The second game remains a separate variant and does not overwrite the first game.
- The B-scan display and subsurface-map feature are both central to the variant's identity.
- False positives create uncertainty without making the result arbitrary.
- Each stage hands off bounded work to the next exact role.

## Handoff Sequence
1. `project planner` completes Stage 1 planning and hands off to `Lead_UI_UX_Designer`.
2. `Lead_UI_UX_Designer` produces the implementation-ready design spec and hands off to `developer`.
3. `developer` implements the second variant in its isolated folder.
4. `developer` performs a bounded verification/polish pass and hands back for final synthesis.

## Risk Register
- B-scan clarity risk: if the scrolling or accumulated scan history is too noisy, the player will not be able to distinguish compact target echoes from broader anomalies.
- Truth-map risk: if the subsurface map reveals too much too early, it can collapse the deduction gameplay and trivialize the target search.
- Coexistence risk: if file boundaries are not enforced, the second variant could accidentally overwrite or regress the existing root-level version.
- Layout risk: fitting surface play, B-scan, and subsurface-map controls into one page may become cramped on narrow screens.
- Scope risk: building both a playable deduction loop and a truth-view feature can expand quickly unless Stage 2 sharply defines interaction boundaries.
