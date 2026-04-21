# Browser Flight Simulator MVP Plan

## Product Goal

Build a browser-based airplane simulator that helps a student learn basic flight controls in a realistic training context. The MVP should prioritize understanding pitch, roll, yaw, throttle, trim awareness, and how those inputs affect attitude, airspeed, altitude, and heading.

## Assumptions

- The project will be implemented as a static browser application with no required backend.
- Realism means credible control response, instrument feedback, and training flow, not full FAA-grade aerodynamics.
- The first release should focus on a single training aircraft model and a constrained lesson environment.
- Keyboard and mouse support are required for MVP; gamepad support is optional follow-up work.

## MVP Scope

- A browser-rendered flight view and training cockpit HUD.
- A simplified but believable flight model for:
  - pitch
  - roll
  - yaw/rudder
  - throttle
  - lift/drag response
  - stall-risk feedback at a basic level
- Core training lesson focused on basic controls:
  - straight-and-level flight
  - gentle turns
  - climb and descent control
  - throttle versus attitude understanding
- Instrument readouts for at least:
  - airspeed
  - altitude
  - heading
  - vertical speed
  - attitude indicator
  - throttle state
- Guided instruction prompts and success/failure feedback.
- Reset and pause controls.

## Out of Scope for MVP

- Full airport traffic simulation
- Multiplayer
- Complex weather systems
- Full radio/navigation stack
- Career mode or scoring economy
- Multi-aircraft selection
- VR support

## Staged Execution Plan

### Stage 1: Planning and Scope Lock

Owner: `project planner`

Deliverables:
- MVP scope and acceptance criteria
- staged execution sequence
- file ownership boundaries
- risk register and assumptions

Exit criteria:
- Later roles have explicit scope and writable paths.
- MVP target is concrete enough to implement without reopening product definition.

### Stage 2: UX and Interface Specification

Owner: `Lead_UI_UX_Designer`

Deliverables:
- training flow for first-time student experience
- cockpit/HUD layout spec
- interaction model for controls and lessons
- design tokens and accessibility guidance
- implementation-ready design handoff

Writable paths:
- `docs/design/**`
- `docs/ux/**`
- `docs/specs/**`
- `assets/design/**`

Implementation boundaries:
- Must not edit runtime source files.
- Must define clear expectations for desktop and mobile-responsive browser layouts.

Exit criteria:
- Developer can implement the simulator UI and lesson flow without inventing missing UX behavior.

### Stage 3: MVP Implementation

Owner: `developer`

Deliverables:
- browser app scaffold
- flight model and control loop
- rendering/UI layer
- lesson logic and instructional prompts
- verification notes

Writable paths:
- `index.html`
- `src/**`
- `styles/**`
- `assets/**` except `assets/design/**`
- `tests/**`
- `package.json`
- `package-lock.json`
- configuration files required for the chosen browser toolchain

Implementation boundaries:
- Must implement only the MVP defined in this plan and the design handoff.
- Must avoid expanding scope into advanced navigation, complex weather, or multiple aircraft.

Exit criteria:
- App runs in browser and teaches the student the core control loop.
- Acceptance criteria below are met.

## MVP Acceptance Criteria

### Training Experience

- The app opens to a clear training-focused entry state with instructions for starting the lesson.
- A student can complete a guided basic-controls lesson without external documentation.
- The lesson explicitly teaches what elevator, aileron, rudder, and throttle do.

### Flight Behavior

- Control inputs visibly and consistently affect the aircraft attitude and movement.
- Airspeed, altitude, heading, and vertical trend respond plausibly to pilot inputs.
- Over-aggressive pitch at low throttle produces recognizable loss-of-energy behavior.
- The simulator supports recovery back to stable straight-and-level flight.

### Interface

- The main viewport, HUD, and lesson prompts remain usable on common desktop browser sizes.
- The UI communicates current objective, control hints, and whether the student is on target.
- Reset, pause, and resume are available at all times during the lesson.

### Technical

- The project runs locally in a browser with a documented start command.
- Core interactions are implemented without console-breaking runtime errors during the guided lesson.
- Basic verification exists for key simulation or lesson logic where practical.

## File Ownership Matrix

| Area | Owner | Notes |
| --- | --- | --- |
| `docs/plans/**` | `project planner` | planning-only artifacts |
| `docs/handoffs/**` | `project planner` | cross-stage handoff documents |
| `docs/design/**` | `Lead_UI_UX_Designer` | visual design artifacts |
| `docs/ux/**` | `Lead_UI_UX_Designer` | user flows and interaction specs |
| `docs/specs/**` | `Lead_UI_UX_Designer` | implementation-ready UI specs |
| `assets/design/**` | `Lead_UI_UX_Designer` | non-runtime design assets |
| `index.html` | `developer` | runtime entry point |
| `src/**` | `developer` | simulator logic and application code |
| `styles/**` | `developer` | runtime styling |
| `assets/**` except `assets/design/**` | `developer` | runtime assets |
| `tests/**` | `developer` | automated verification |

## Risks

- A realistic feel can expand scope quickly if the flight model is not bounded to training needs.
- An empty repository means the implementation stage must also establish the initial tooling and app structure.
- Input mapping can become confusing if the design stage does not clearly specify keyboard behavior and lesson feedback.
- Mobile responsiveness may be limited for active flight control despite browser support; MVP should prioritize desktop usability.

## Recommended MVP Constraints

- Use one aircraft profile only.
- Use one lesson scenario only.
- Favor deterministic simulation values over ambitious realism.
- Optimize for comprehension of controls rather than world size or graphics complexity.
