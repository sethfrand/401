# Flight Trainer Refinement Plan

## Change Goal

Refine the existing browser flight trainer so it is easier to play, has a more appealing control presentation, uses a self-generating field instead of a static background, and corrects the perceived backwards arrow behavior for pitch.

## Scope Lock

This is a refinement pass on the current MVP, not a new feature set. The work should stay limited to:

- input remapping and control clarity
- reduced handling friction for first-time players
- procedural field generation inside the existing flight view
- visual upgrades to the control strip and related flight feedback

Out of scope:

- new lessons
- airports, weather, traffic, or mission systems
- mouse steering or gamepad as required inputs
- 3D world generation or terrain streaming

## Staged Execution

### Stage 1: Planning

Owner: `project planner`

Deliverables:

- bounded refinement plan
- acceptance criteria for the requested changes
- design-stage handoff

### Stage 2: UX and Control Presentation Refinement

Owner: `Lead_UI_UX_Designer`

Deliverables:

- updated control presentation spec
- clarified keyboard mapping for pitch
- guidance for lower-friction play
- spec for procedural field visuals within the existing viewport
- developer handoff for runtime implementation

Writable paths:

- `docs/design/**`
- `docs/ux/**`
- `docs/specs/**`
- `assets/design/**`

### Stage 3: Runtime Implementation

Owner: `developer`

Deliverables:

- updated control mapping and on-screen legend
- easier handling behavior tuned for first-time learners
- self-generating field visuals rendered from deterministic or procedural rules
- tests covering pitch mapping and procedural field generation behavior where practical

Writable paths:

- `index.html`
- `src/**`
- `styles/**`
- `assets/**` except `assets/design/**`
- `tests/**`
- `package.json`
- `package-lock.json`

## Acceptance Criteria

### Controls

- The pitch arrow mapping matches typical player expectation:
  - `ArrowUp` pitches the nose up
  - `ArrowDown` pitches the nose down
- The on-screen legend, lesson copy, and active input feedback all reflect the same mapping.
- The controls area feels more polished than the current pill-only strip through stronger state styling, grouping, or motion feedback.

### Easier Play

- The aircraft is more forgiving for beginners during the guided lesson.
- Small mistakes do not destabilize the airplane as quickly as before.
- Recovery prompts still appear, but the app should be easier to keep near straight-and-level flight.

### Self-Generating Field

- The outside field is no longer a fixed static scene only.
- The terrain/field area is generated from code at runtime using repeatable visual rules.
- The generated field should read clearly as ground movement and horizon reference, not as a decorative texture alone.

### Boundaries

- The lesson remains a single basic-controls lesson.
- No new aircraft, world systems, or free-roam mechanics are introduced.
- Desktop keyboard play remains the primary mode.

## Risks

- “Cooler controls” is subjective, so the design stage must define concrete changes to control affordances and feedback.
- Reversing pitch arrows affects lesson copy, legends, and any test assumptions together; these must be updated as one set.
- Procedural field generation must stay lightweight enough to preserve smooth motion in the browser.
- Easier handling should reduce frustration without making the flight response feel fake or disconnected.

## File Ownership

| Area | Owner | Notes |
| --- | --- | --- |
| `docs/plans/**` | `project planner` | planning artifacts only |
| `docs/handoffs/**` | `project planner` | cross-stage handoffs only |
| `docs/design/**` | `Lead_UI_UX_Designer` | visual refinement specs |
| `docs/ux/**` | `Lead_UI_UX_Designer` | interaction and lesson UX refinements |
| `docs/specs/**` | `Lead_UI_UX_Designer` | implementation-ready handoff |
| `assets/design/**` | `Lead_UI_UX_Designer` | design-only assets |
| `index.html` | `developer` | runtime entry |
| `src/**` | `developer` | simulation and rendering logic |
| `styles/**` | `developer` | runtime styling |
| `assets/**` except `assets/design/**` | `developer` | runtime assets |
| `tests/**` | `developer` | validation |
