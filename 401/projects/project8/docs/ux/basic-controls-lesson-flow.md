# Basic Controls Lesson Flow

## Target Learner

First-time student pilot using a desktop browser, keyboard, and mouse. The learner may understand what an airplane is but should not be expected to know control surface names or scan instruments efficiently.

## Lesson Goal

Teach how elevator, aileron, rudder, and throttle affect the aircraft while keeping the student in a stable training corridor.

## Refinement Goals

- Make first input success more immediate for a new player.
- Align pitch arrows with screen-direction expectation:
  - `ArrowUp` raises the nose
  - `ArrowDown` lowers the nose
- Keep the lesson single-threaded and calm even when the learner overcontrols.
- Use the outside field as an active orientation aid instead of a mostly static backdrop.

## Session Structure

### 1. Entry Brief

- Full-screen training card over a dimmed horizon scene.
- Primary message: "Learn how the airplane responds to your inputs."
- Supporting points:
  - one aircraft
  - one safe practice area
  - one guided lesson
- Primary action: `Start Lesson`
- Secondary action: `View Controls`

### 2. Control Familiarization Overlay

- A compact overlay appears before flight begins.
- Each core input is introduced with plain-language phrasing:
  - `ArrowUp` / `W` raises the nose
  - `ArrowDown` / `S` lowers the nose
  - aileron banks left and right
  - rudder yaws the nose left and right
  - throttle adds and removes engine power
- A small note clarifies the mental model:
  - "The arrow direction matches where you want the nose to move on screen."
- The learner must acknowledge with `Begin Taxi-Free Training`.
- No free-roam branch exists in MVP.

### 3. Stabilized Starting State

- Aircraft begins already airborne in straight-and-level cruise.
- Camera faces forward over the nose with enough horizon visible to judge pitch and bank.
- Lesson rail keeps the aircraft in a calm environment with no traffic, weather, or terrain hazards.
- The outside field should read as moving terrain, not a frozen backdrop:
  - broad farmland parcels
  - subtle diagonal seams and color shifts
  - slow parallax drift tied to heading and bank
- Intro prompt highlights three live areas:
  - outside view
  - central lesson panel
  - right-side instrument stack
  - lower control deck

### 4. Exercise Sequence

#### Exercise A: Elevator

- Prompt: "Press Up to raise the nose. Press Down to lower it."
- Success condition:
  - learner changes pitch in both directions
  - attitude change is visible
  - altitude trend changes accordingly
- Feedback:
  - positive: "Pitch changes the airplane's nose attitude."
  - warning: "Too much pitch with low power bleeds airspeed."
- Support behavior:
  - show a live pitch lane in the control deck while either pitch key is held
  - show the words `nose rising` or `nose lowering` for the first successful input in each direction

#### Exercise B: Aileron

- Prompt: "Bank left, then bank right, and return to wings level."
- Success condition:
  - learner enters a shallow bank both directions
  - horizon tilt is visible
  - heading begins to change
- Feedback:
  - positive: "Bank changes the direction of travel."
  - warning: "Level the wings to stop the turn."
- Support behavior:
  - active roll card should glow toward the held direction
  - control strip should continue showing level-flight recovery as the target state

#### Exercise C: Rudder

- Prompt: "Tap rudder to yaw the nose without banking much."
- Success condition:
  - learner produces visible heading drift
  - turn coordinator or yaw cue reacts
- Feedback:
  - positive: "Rudder yaws the airplane."
  - note: "Rudder supports coordinated turning; it is not the main turning control."

#### Exercise D: Throttle

- Prompt: "Add power, then reduce power while keeping the airplane under control."
- Success condition:
  - learner moves throttle up and down
  - airspeed and climb/descent trend respond plausibly
- Feedback:
  - positive: "Power changes energy available to the airplane."
  - warning: "Low power with high pitch can lead to mushy flight."
- Support behavior:
  - throttle feedback should show both percentage and a short `power increasing` / `power decreasing` label while adjusting

#### Exercise E: Combine the Controls

- Prompt: "Hold straight and level, then make a gentle turn and recover."
- Success condition:
  - maintain heading and altitude inside a loose tolerance window
  - complete one shallow coordinated turn
  - return to stable flight
- Support behavior:
  - when the learner drifts outside the target corridor, show a recovery hint before showing caution copy
  - corridor tolerance should feel slightly generous during this step compared with the current version

### 5. Pause and Recovery States

- `Pause` freezes simulation and dims motion-heavy surfaces.
- Pause card shows:
  - current lesson step
  - controls reference
  - `Resume`
  - `Reset Lesson`
- `Reset Lesson` returns to the stabilized airborne starting state.

### 6. Completion

- End card summarizes:
  - what each control does
  - whether the learner held straight and level
  - whether the learner recovered from the turn
- Final action: `Fly Again`

## Feedback Model

- Keep one primary objective visible at a time.
- Use three feedback levels only:
  - informative
  - caution
  - success
- Avoid stacking more than two simultaneous banners.
- Time-sensitive warnings should appear near the lesson panel, not inside the instrument stack.
- Add one persistent low-noise helper line under the objective:
  - example: `Up raises nose | Left banks left | = adds power`
- When the learner holds a control, the matching control card becomes the primary active feedback surface.
- The first 20 to 30 seconds of active flight should bias toward coaching over warnings.

## Easier Play Guidance

- The airplane should begin closer to a hands-off trimmed state than the current version.
- Small pitch and roll inputs should create readable motion without snapping into steep attitudes.
- Releasing the primary control keys should let the airplane drift back toward a calmer state faster than in the current build.
- Recovery prompts should appear early, before the learner reaches a severe upset.
- Lesson tolerances should remain loose enough that a beginner can complete the exercise with imperfect control.

## Control Deck Behavior

- Replace the feeling of a passive legend with a compact "control deck."
- Each axis card should include:
  - axis name
  - paired key labels
  - a small live deflection lane or meter
  - an active state label when pressed
- Pitch card labels must read:
  - `Raise Nose`
  - `Lower Nose`
- Roll and yaw cards may retain directional labels, but the active state should be more vivid than static text alone.
- Utility actions can remain smaller than flight-axis controls.

## Responsive Behavior

- Desktop is the primary training layout.
- On smaller screens, the lesson panel may compress, but the outside view and attitude reference must remain dominant.
- Mobile layout may present the briefing and control reference, but active lesson play should degrade gracefully and warn that keyboard control is recommended.
- If horizontal space tightens, the control deck may wrap into two rows, but the pitch card must stay visible without opening a drawer or menu.
