import test from "node:test";
import assert from "node:assert/strict";

import {
  CONTROL_KEYS,
  createInitialFlightState,
  createProceduralField,
  detectRecoveryNeed,
  readControlIntent,
  updateFlight,
} from "../src/sim.js";
import {
  activateLesson,
  createLessonState,
  getCurrentStep,
  updateLesson,
} from "../src/lesson.js";

test("updateFlight responds to control and throttle inputs plausibly", () => {
  const state = createInitialFlightState();
  const noseUp = updateFlight(state, { elevator: 1, aileron: 0, rudder: 0, throttleDelta: 1 }, 0.5);

  assert.ok(noseUp.pitch > state.pitch);
  assert.ok(noseUp.throttle > state.throttle);
  assert.ok(noseUp.airspeed >= state.airspeed - 2);

  const banked = updateFlight(noseUp, { elevator: 0, aileron: 1, rudder: 1, throttleDelta: 0 }, 0.8);
  assert.ok(banked.roll > noseUp.roll);
  assert.notEqual(Math.round(banked.heading), Math.round(noseUp.heading));
});

test("readControlIntent maps ArrowUp to nose-up and ArrowDown to nose-down", () => {
  assert.deepEqual(CONTROL_KEYS.pitchUp, ["ArrowUp", "w", "W"]);
  assert.deepEqual(CONTROL_KEYS.pitchDown, ["ArrowDown", "s", "S"]);

  const noseUp = readControlIntent(new Set(["ArrowUp"]));
  const noseDown = readControlIntent(new Set(["ArrowDown"]));

  assert.equal(noseUp.elevator, 1);
  assert.equal(noseDown.elevator, -1);
});

test("updateFlight recenters toward trim when controls are released", () => {
  const released = updateFlight(
    {
      ...createInitialFlightState(),
      pitch: 8,
      roll: 16,
      verticalSpeed: 420,
    },
    { elevator: 0, aileron: 0, rudder: 0, throttleDelta: 0 },
    0.5
  );

  assert.ok(released.pitch < 8);
  assert.ok(released.roll < 16);
});

test("detectRecoveryNeed warns on low-energy high-pitch flight", () => {
  const warning = detectRecoveryNeed({
    airspeed: 80,
    pitch: 10,
    roll: 2,
    verticalSpeed: 300,
  });

  assert.match(warning, /Lower the nose/);
});

test("lesson progresses from elevator to aileron after required cues", () => {
  let flight = createInitialFlightState();
  let lesson = activateLesson(createLessonState(flight.heading, flight.altitude));

  let previousFlight = flight;
  flight = { ...flight, pitch: 8 };
  lesson = updateLesson(lesson, flight, previousFlight, 0.5);
  assert.equal(getCurrentStep(lesson).id, "elevator");

  previousFlight = flight;
  flight = { ...flight, pitch: -3 };
  lesson = updateLesson(lesson, flight, previousFlight, 0.5);
  assert.equal(getCurrentStep(lesson).id, "aileron");
});

test("createProceduralField is deterministic for a given seed", () => {
  const first = createProceduralField(17, 3);
  const second = createProceduralField(17, 3);

  assert.deepEqual(first, second);
  assert.equal(first[0].id, "parcel-0");
  assert.match(first[0].tone, /green|wheat|soil/);
});
