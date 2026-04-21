import {
  CONTROL_KEYS,
  createInitialFlightState,
  createProceduralField,
  formatHeading,
  formatSignedNumber,
  readControlIntent,
  updateFlight,
} from "./sim.js";
import { activateLesson, createLessonState, getCurrentStep, updateLesson } from "./lesson.js";

const app = document.querySelector("#app");
const pressedKeys = new Set();

const controlDeck = [
  {
    id: "pitch",
    title: "Pitch",
    positiveLabel: "Raise Nose",
    negativeLabel: "Lower Nose",
    positiveKeys: "Arrow Up / W",
    negativeKeys: "Arrow Down / S",
    positiveStatus: "raising nose",
    negativeStatus: "lowering nose",
    idleStatus: "steady",
  },
  {
    id: "roll",
    title: "Roll",
    positiveLabel: "Bank Right",
    negativeLabel: "Bank Left",
    positiveKeys: "Arrow Right / D",
    negativeKeys: "Arrow Left / A",
    positiveStatus: "banking right",
    negativeStatus: "banking left",
    idleStatus: "wings level",
  },
  {
    id: "yaw",
    title: "Yaw",
    positiveLabel: "Yaw Right",
    negativeLabel: "Yaw Left",
    positiveKeys: "E",
    negativeKeys: "Q",
    positiveStatus: "yawing right",
    negativeStatus: "yawing left",
    idleStatus: "trimmed",
  },
  {
    id: "throttle",
    title: "Throttle",
    positiveLabel: "Power Up",
    negativeLabel: "Power Down",
    positiveKeys: "= / ]",
    negativeKeys: "- / [",
    positiveStatus: "power increasing",
    negativeStatus: "power decreasing",
    idleStatus: "holding power",
  },
];

const utilityDeck = [
  { id: "pause", label: "Pause", keys: "Space", idleStatus: "ready" },
  { id: "reset", label: "Reset", keys: "R", idleStatus: "armed" },
];

const fieldParcels = createProceduralField(17, 30);

let uiMode = "briefing";
let flight = createInitialFlightState();
let lesson = createLessonState(flight.heading, flight.altitude);
let previousFlight = flight;
let lastTime = 0;
let resetPulseUntil = 0;

app.innerHTML = `
  <main class="shell">
    <section class="sim-shell">
      <header class="top-bar">
        <div>
          <p class="eyebrow">Flight Fundamentals Trainer</p>
          <h1>Basic Controls Lesson</h1>
        </div>
        <div class="status-cluster">
          <div class="status-chip" data-status-chip>Briefing</div>
          <button class="utility-button" data-action="pause">Pause</button>
          <button class="utility-button" data-action="reset">Reset</button>
        </div>
      </header>

      <section class="simulator-stage">
        <div class="flight-view" aria-label="Flight viewport">
          <div class="sky" data-sky>
            <div class="horizon-layer horizon-far"></div>
            <div class="horizon-layer horizon-near"></div>
            <div class="field-layer" data-field-layer aria-hidden="true"></div>
            <div class="aircraft-frame">
              <div class="frame-wing frame-wing-left"></div>
              <div class="frame-wing frame-wing-right"></div>
              <div class="frame-post"></div>
            </div>
            <div class="flight-center-mark"></div>
          </div>
          <div class="lesson-panel panel">
            <p class="panel-kicker" data-step-label>Briefing</p>
            <h2 data-objective>Learn how the airplane responds to your inputs.</h2>
            <p class="support-copy" data-support>
              Start with a stabilized in-air lesson and progress one control at a time.
            </p>
            <p class="helper-copy" data-helper>Up raises nose | Left banks left | = adds power</p>
            <div class="progress-row">
              <div class="progress-track"><span data-progress-fill></span></div>
              <span data-progress-text>0 / 5 complete</span>
            </div>
            <div class="feedback-banner informative" data-feedback>
              <strong>Info</strong>
              <span>View controls before starting if you want the keyboard legend first.</span>
            </div>
          </div>

          <aside class="instrument-stack panel">
            <div class="instrument attitude">
              <div class="instrument-header">
                <span>Attitude</span>
                <span data-pitch-readout>+1° pitch</span>
              </div>
              <div class="attitude-indicator">
                <div class="attitude-band" data-attitude-band>
                  <div class="attitude-sky"></div>
                  <div class="attitude-ground"></div>
                  <div class="attitude-horizon"></div>
                </div>
                <div class="attitude-fixed"></div>
              </div>
            </div>
            <div class="instrument-grid">
              <div class="instrument">
                <span class="instrument-label">Airspeed</span>
                <strong data-airspeed>112 kt</strong>
              </div>
              <div class="instrument">
                <span class="instrument-label">Altitude</span>
                <strong data-altitude>4200 ft</strong>
              </div>
              <div class="instrument">
                <span class="instrument-label">Heading</span>
                <strong data-heading>360°</strong>
              </div>
              <div class="instrument">
                <span class="instrument-label">Vertical Speed</span>
                <strong data-vertical-speed>+0 fpm</strong>
              </div>
              <div class="instrument throttle-card">
                <span class="instrument-label">Throttle</span>
                <strong data-throttle>61%</strong>
                <div class="throttle-bar"><span data-throttle-bar></span></div>
              </div>
              <div class="instrument">
                <span class="instrument-label">Energy</span>
                <strong data-energy>Stable</strong>
              </div>
            </div>
          </aside>

          <div class="narrow-warning panel">
            Active training is desktop-first. Review is still available here, but a keyboard is recommended.
          </div>
        </div>

        <footer class="control-strip panel" aria-label="Control reference">
          ${controlDeck
            .map(
              (group) => `
                <article class="control-card" data-axis="${group.id}">
                  <div class="control-card-header">
                    <span class="control-title">${group.title}</span>
                    <span class="control-status" data-status="${group.id}">${group.idleStatus}</span>
                  </div>
                  <div class="keycap-row">
                    <div class="keycap-block">
                      <span class="keycap-label">${group.negativeLabel}</span>
                      <span class="keycap" data-control="${group.id}-negative">${group.negativeKeys}</span>
                    </div>
                    <div class="keycap-block">
                      <span class="keycap-label">${group.positiveLabel}</span>
                      <span class="keycap" data-control="${group.id}-positive">${group.positiveKeys}</span>
                    </div>
                  </div>
                  <div class="control-meter">
                    <span class="control-meter-neutral"></span>
                    <span class="control-meter-fill" data-meter="${group.id}"></span>
                  </div>
                </article>
              `
            )
            .join("")}
          <article class="control-card utility-card">
            <div class="control-card-header">
              <span class="control-title">Utility</span>
              <span class="control-status">always ready</span>
            </div>
            <div class="utility-grid">
              ${utilityDeck
                .map(
                  (item) => `
                    <div class="utility-key">
                      <span class="keycap-label">${item.label}</span>
                      <span class="keycap" data-control="${item.id}">${item.keys}</span>
                    </div>
                  `
                )
                .join("")}
            </div>
          </article>
        </footer>
      </section>
    </section>

    <section class="overlay briefing-overlay visible" data-overlay="briefing" aria-modal="true">
      <div class="overlay-card">
        <p class="eyebrow">Training Brief</p>
        <h2>Learn how the airplane responds to your inputs.</h2>
        <p>
          One aircraft, one calm practice area, and one guided lesson. You begin already airborne
          so you can focus on how pitch, bank, yaw, and power change the flight path.
        </p>
        <ul class="brief-list">
          <li>More forgiving beginner handling with live control feedback</li>
          <li>Generated patchwork field movement to reinforce attitude and direction</li>
          <li>Pause and reset available at any time</li>
        </ul>
        <div class="overlay-actions">
          <button class="primary-button" data-action="show-controls">View Controls</button>
          <button class="secondary-button" data-action="start-direct">Start Lesson</button>
        </div>
      </div>
    </section>

    <section class="overlay controls-overlay" data-overlay="controls" aria-modal="true">
      <div class="overlay-card">
        <p class="eyebrow">Control Familiarization</p>
        <h2>Learn the primary flight controls before the lesson begins.</h2>
        <div class="control-copy-grid">
          <article>
            <h3>Elevator</h3>
            <p>Arrow Up or W raises the nose. Arrow Down or S lowers the nose.</p>
          </article>
          <article>
            <h3>Aileron</h3>
            <p>Arrow Left or A banks left. Arrow Right or D banks right.</p>
          </article>
          <article>
            <h3>Rudder</h3>
            <p>Q and E yaw the nose left and right without becoming the main turning control.</p>
          </article>
          <article>
            <h3>Throttle</h3>
            <p>= or ] adds power. - or [ reduces power to change the airplane's energy.</p>
          </article>
        </div>
        <p class="control-model-note">
          The arrow direction matches where you want the nose to move on screen.
        </p>
        <div class="overlay-actions">
          <button class="secondary-button" data-action="back-to-briefing">Back</button>
          <button class="primary-button" data-action="begin-training">Begin Taxi-Free Training</button>
        </div>
      </div>
    </section>

    <section class="overlay pause-overlay" data-overlay="pause" aria-modal="true">
      <div class="overlay-card compact">
        <p class="eyebrow">Lesson Paused</p>
        <h2>Hold here and review the controls.</h2>
        <p data-pause-step>Current step: Elevator</p>
        <div class="overlay-actions">
          <button class="primary-button" data-action="resume">Resume</button>
          <button class="secondary-button" data-action="reset">Reset Lesson</button>
        </div>
      </div>
    </section>

    <section class="overlay completion-overlay" data-overlay="complete" aria-modal="true">
      <div class="overlay-card">
        <p class="eyebrow">Lesson Complete</p>
        <h2>You finished the basic controls session.</h2>
        <div class="summary-grid">
          <article>
            <span class="summary-label">Controls</span>
            <p data-summary-controls></p>
          </article>
          <article>
            <span class="summary-label">Straight and level</span>
            <p data-summary-stable></p>
          </article>
          <article>
            <span class="summary-label">Turn recovery</span>
            <p data-summary-recovery></p>
          </article>
        </div>
        <div class="overlay-actions">
          <button class="primary-button" data-action="restart">Fly Again</button>
        </div>
      </div>
    </section>
  </main>
`;

const elements = {
  statusChip: app.querySelector("[data-status-chip]"),
  stepLabel: app.querySelector("[data-step-label]"),
  objective: app.querySelector("[data-objective]"),
  support: app.querySelector("[data-support]"),
  helper: app.querySelector("[data-helper]"),
  progressFill: app.querySelector("[data-progress-fill]"),
  progressText: app.querySelector("[data-progress-text]"),
  feedback: app.querySelector("[data-feedback]"),
  sky: app.querySelector("[data-sky]"),
  fieldLayer: app.querySelector("[data-field-layer]"),
  attitudeBand: app.querySelector("[data-attitude-band]"),
  pitchReadout: app.querySelector("[data-pitch-readout]"),
  airspeed: app.querySelector("[data-airspeed]"),
  altitude: app.querySelector("[data-altitude]"),
  heading: app.querySelector("[data-heading]"),
  verticalSpeed: app.querySelector("[data-vertical-speed]"),
  throttle: app.querySelector("[data-throttle]"),
  throttleBar: app.querySelector("[data-throttle-bar]"),
  energy: app.querySelector("[data-energy]"),
  pauseStep: app.querySelector("[data-pause-step]"),
  overlays: {
    briefing: app.querySelector('[data-overlay="briefing"]'),
    controls: app.querySelector('[data-overlay="controls"]'),
    pause: app.querySelector('[data-overlay="pause"]'),
    complete: app.querySelector('[data-overlay="complete"]'),
  },
  summaryControls: app.querySelector("[data-summary-controls]"),
  summaryStable: app.querySelector("[data-summary-stable]"),
  summaryRecovery: app.querySelector("[data-summary-recovery]"),
};

buildFieldMarkup();

app.addEventListener("click", (event) => {
  const button = event.target.closest("[data-action]");
  if (!button) {
    return;
  }

  const action = button.dataset.action;

  if (action === "show-controls") {
    uiMode = "controls";
  } else if (action === "back-to-briefing") {
    uiMode = "briefing";
  } else if (action === "start-direct" || action === "begin-training") {
    beginLesson();
  } else if (action === "pause") {
    togglePause();
  } else if (action === "resume") {
    uiMode = "active";
  } else if (action === "reset" || action === "restart") {
    resetLesson();
  }

  render();
});

window.addEventListener("keydown", (event) => {
  if (event.target instanceof HTMLElement && ["BUTTON"].includes(event.target.tagName)) {
    return;
  }

  if (event.key === CONTROL_KEYS.pause[0]) {
    event.preventDefault();
    if (uiMode === "active" || uiMode === "paused") {
      togglePause();
      render();
    }
    return;
  }

  if (CONTROL_KEYS.reset.includes(event.key)) {
    resetLesson();
    render();
    return;
  }

  pressedKeys.add(event.key);
});

window.addEventListener("keyup", (event) => {
  pressedKeys.delete(event.key);
});

function beginLesson() {
  uiMode = "active";
  lesson = activateLesson(createLessonState(flight.heading, flight.altitude));
}

function togglePause() {
  if (uiMode === "active") {
    uiMode = "paused";
  } else if (uiMode === "paused") {
    uiMode = "active";
  }
}

function resetLesson() {
  pressedKeys.clear();
  previousFlight = createInitialFlightState();
  flight = previousFlight;
  lesson = createLessonState(flight.heading, flight.altitude);
  uiMode = "briefing";
  resetPulseUntil = performance.now() + 600;
}

function animate(now) {
  if (!lastTime) {
    lastTime = now;
  }

  const dt = Math.min((now - lastTime) / 1000, 0.05);
  lastTime = now;

  if (uiMode === "active") {
    const controlIntent = readControlIntent(pressedKeys);
    previousFlight = flight;
    flight = updateFlight(flight, controlIntent, dt);
    lesson = updateLesson(lesson, flight, previousFlight, dt);

    if (lesson.state === "complete") {
      uiMode = "complete";
    }
  }

  render(now);
  window.requestAnimationFrame(animate);
}

function render(now = performance.now()) {
  const step = getCurrentStep(lesson);
  const completed = lesson.completedSteps.length;
  const totalSteps = 5;
  const feedbackTone = lesson.lastFeedbackTone || "informative";
  const feedbackLabel =
    feedbackTone === "success" ? "Success" : feedbackTone === "caution" ? "Caution" : "Info";

  elements.stepLabel.textContent = uiMode === "briefing" ? "Briefing" : step.label;
  elements.objective.textContent =
    uiMode === "briefing" ? "Learn how the airplane responds to your inputs." : step.objective;
  elements.support.textContent =
    uiMode === "briefing"
      ? "View controls before starting if you want the keyboard legend first."
      : step.support;
  elements.helper.textContent = lesson.helper;
  elements.progressFill.style.width = `${(completed / totalSteps) * 100}%`;
  elements.progressText.textContent = `${completed} / ${totalSteps} complete`;

  elements.feedback.className = `feedback-banner ${feedbackTone}`;
  elements.feedback.innerHTML = `<strong>${feedbackLabel}</strong><span>${lesson.feedback}</span>`;

  elements.statusChip.textContent =
    uiMode === "paused"
      ? "Paused"
      : uiMode === "complete"
        ? "Complete"
        : uiMode === "briefing"
          ? "Briefing"
          : "Flying";
  elements.statusChip.classList.toggle("pulse", now < resetPulseUntil);

  const viewportTransform = `translateY(${flight.pitch * 3.2}px) rotate(${flight.roll * -0.72}deg)`;
  const attitudeTransform = `translateY(${flight.pitch * 2.8}px) rotate(${flight.roll * -1}deg)`;
  elements.sky.style.transform = viewportTransform;
  elements.attitudeBand.style.transform = attitudeTransform;

  elements.pitchReadout.textContent = `${flight.pitch >= 0 ? "+" : ""}${Math.round(flight.pitch)}° pitch`;
  elements.airspeed.textContent = `${Math.round(flight.airspeed)} kt`;
  elements.altitude.textContent = `${Math.round(flight.altitude)} ft`;
  elements.heading.textContent = formatHeading(flight.heading);
  elements.verticalSpeed.textContent = `${formatSignedNumber(flight.verticalSpeed, " fpm")}`;
  elements.throttle.textContent = `${Math.round(flight.throttle * 100)}%`;
  elements.throttleBar.style.width = `${Math.round(flight.throttle * 100)}%`;
  elements.energy.textContent =
    flight.derived.stallRisk > 0.28
      ? "Low energy"
      : flight.verticalSpeed > 220
        ? "Climbing"
        : "Stable";

  elements.pauseStep.textContent = `Current step: ${step.label}`;

  if (lesson.summary) {
    elements.summaryControls.textContent = lesson.summary.controls;
    elements.summaryStable.textContent = lesson.summary.stableFlight
      ? "You kept the airplane near straight and level before and after the turn."
      : "You completed the lesson, but your straight-and-level hold still needs another pass.";
    elements.summaryRecovery.textContent = lesson.summary.recoveredTurn
      ? "You made a gentle turn and recovered to a calm horizon."
      : "You reached the end, but practice one more gentle turn recovery.";
  }

  setOverlay("briefing", uiMode === "briefing");
  setOverlay("controls", uiMode === "controls");
  setOverlay("pause", uiMode === "paused");
  setOverlay("complete", uiMode === "complete");

  updateField();
  updateControlDeck();
}

function setOverlay(name, visible) {
  elements.overlays[name].classList.toggle("visible", visible);
}

function buildFieldMarkup() {
  elements.fieldLayer.innerHTML = fieldParcels
    .map(
      (parcel) => `
        <div class="field-band field-band-${parcel.band}">
          <div class="field-parcel tone-${parcel.tone}" data-parcel="${parcel.id}">
            ${parcel.road ? '<span class="field-road"></span>' : ""}
          </div>
        </div>
      `
    )
    .join("");
}

function updateField() {
  const headingDrift = normalizeHeadingDelta(flight.heading, lesson.initialHeading ?? flight.heading);
  const speedFactor = 0.18 + flight.throttle * 0.28 + flight.airspeed / 520;

  fieldParcels.forEach((parcel) => {
    const progress = (parcel.depthOffset + flight.time * speedFactor * parcel.speed) % 1;
    const horizonDepth = 0.2 + progress * 0.78;
    const translateY = 18 + progress * 60 + parcel.band * 6;
    const drift = headingDrift * 0.28 * parcel.drift;
    const translateX = parcel.lane + drift;
    const width = parcel.width * (0.7 + horizonDepth * 0.95);
    const height = parcel.height * (0.62 + horizonDepth * 1.2);
    const rotation = flight.roll * -0.12 + parcel.skew * 0.45;
    const opacity = 0.34 + horizonDepth * 0.4;
    const element = app.querySelector(`[data-parcel="${parcel.id}"]`);

    if (!element) {
      return;
    }

    element.style.width = `${width}%`;
    element.style.height = `${height}%`;
    element.style.transform = `translate(${translateX}%, ${translateY}%) rotate(${rotation}deg)`;
    element.style.opacity = `${opacity}`;
  });
}

function updateControlDeck() {
  const liveIntent = uiMode === "active" ? flight.control : readControlIntent(pressedKeys);
  const controlStates = {
    pitch: liveIntent.elevator,
    roll: liveIntent.aileron,
    yaw: liveIntent.rudder,
    throttle: liveIntent.throttleDelta,
  };

  controlDeck.forEach((group) => {
    const value = controlStates[group.id];
    const status = app.querySelector(`[data-status="${group.id}"]`);
    const meter = app.querySelector(`[data-meter="${group.id}"]`);
    const card = app.querySelector(`[data-axis="${group.id}"]`);
    const negative = app.querySelector(`[data-control="${group.id}-negative"]`);
    const positive = app.querySelector(`[data-control="${group.id}-positive"]`);

    if (!status || !meter || !card || !negative || !positive) {
      return;
    }

    const active = Math.abs(value) > 0.01;
    const direction = value > 0 ? "positive" : value < 0 ? "negative" : "idle";
    const percent = (value + 1) * 50;

    status.textContent =
      direction === "positive"
        ? group.positiveStatus
        : direction === "negative"
          ? group.negativeStatus
          : group.idleStatus;
    meter.style.left = `${percent}%`;
    card.classList.toggle("active", active);
    negative.classList.toggle("active", direction === "negative");
    positive.classList.toggle("active", direction === "positive");
  });

  updateUtilityHighlight();
}

function updateUtilityHighlight() {
  const utilityGroups = {
    pause: CONTROL_KEYS.pause,
    reset: CONTROL_KEYS.reset,
  };

  Object.entries(utilityGroups).forEach(([id, keys]) => {
    const element = app.querySelector(`[data-control="${id}"]`);
    if (!element) {
      return;
    }

    element.classList.toggle("active", keys.some((key) => pressedKeys.has(key)));
  });
}

function normalizeHeadingDelta(current, baseline) {
  return ((current - baseline + 540) % 360) - 180;
}

render();
window.requestAnimationFrame(animate);
