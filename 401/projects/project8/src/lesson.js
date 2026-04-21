import { detectRecoveryNeed } from "./sim.js";

const lessonSteps = [
  {
    id: "elevator",
    label: "Elevator",
    objective: "Press Up to raise the nose, then Down to lower it again.",
    support: "Use Arrow Up/W to raise the nose. Use Arrow Down/S to lower it.",
    success: "Pitch changes the airplane's nose attitude.",
  },
  {
    id: "aileron",
    label: "Aileron",
    objective: "Bank left, bank right, then return to level flight.",
    support: "Use Arrow Left/A and Arrow Right/D to bank the wings.",
    success: "Bank changes the direction of travel.",
  },
  {
    id: "rudder",
    label: "Rudder",
    objective: "Tap rudder and watch heading drift without much bank.",
    support: "Use Q and E to yaw the nose.",
    success: "Rudder yaws the airplane and supports coordination.",
  },
  {
    id: "throttle",
    label: "Throttle",
    objective: "Add power, then reduce it while staying in control.",
    support: "Use = or ] to add power, - or [ to reduce it.",
    success: "Power changes the airplane's available energy.",
  },
  {
    id: "combine",
    label: "Combine",
    objective: "Hold straight and level, make a gentle turn, and recover.",
    support: "Keep the horizon calm, then bank briefly and level off again.",
    success: "You recovered to stable flight using coordinated control.",
  },
];

export function createLessonState(initialHeading, initialAltitude) {
  return {
    startedAt: 0,
    stepIndex: 0,
    state: "briefing",
    lastFeedbackTone: "informative",
    feedback: "Learn how the airplane responds to your inputs.",
    helper: "Up raises nose | Left banks left | = adds power",
    initialHeading,
    initialAltitude,
    metrics: {
      elevatorUp: false,
      elevatorDown: false,
      leftBank: false,
      rightBank: false,
      leveledAfterBank: false,
      rudderHeadingDelta: 0,
      rudderMinimalBank: false,
      throttleHigh: false,
      throttleLow: false,
      combineTurnDone: false,
      stableSeconds: 0,
    },
    completedSteps: [],
    summary: null,
  };
}

function advanceLesson(lesson, flight, feedback) {
  const completedSteps = [...lesson.completedSteps, lessonSteps[lesson.stepIndex].id];
  const nextIndex = lesson.stepIndex + 1;
  const isDone = nextIndex >= lessonSteps.length;

  if (isDone) {
    return {
      ...lesson,
      completedSteps,
      state: "complete",
      feedback,
      lastFeedbackTone: "success",
      summary: {
        controls: "Elevator changes pitch, aileron changes bank, rudder yaws the nose, throttle changes energy.",
        stableFlight: lesson.metrics.stableSeconds >= 3.2,
        recoveredTurn: lesson.metrics.combineTurnDone,
        finalHeading: Math.round(flight.heading),
        finalAltitude: Math.round(flight.altitude),
      },
    };
  }

  return {
    ...lesson,
    stepIndex: nextIndex,
    completedSteps,
    feedback,
    lastFeedbackTone: "success",
  };
}

export function updateLesson(lesson, flight, previousFlight, dt) {
  if (lesson.state !== "active") {
    return lesson;
  }

  const recoveryPrompt = detectRecoveryNeed(flight);
  const metrics = { ...lesson.metrics };
  const headingDelta = shortestHeadingDifference(flight.heading, lesson.initialHeading);

  metrics.elevatorUp ||= flight.pitch > 7;
  metrics.elevatorDown ||= metrics.elevatorUp && flight.pitch < -2;

  metrics.leftBank ||= flight.roll < -10;
  metrics.rightBank ||= metrics.leftBank && flight.roll > 10;
  metrics.leveledAfterBank ||= metrics.rightBank && Math.abs(flight.roll) < 4;

  metrics.rudderHeadingDelta = Math.max(metrics.rudderHeadingDelta, Math.abs(headingDelta));
  metrics.rudderMinimalBank ||= Math.abs(flight.roll) < 8 && Math.abs(flight.control.rudder) > 0;

  metrics.throttleHigh ||= flight.throttle > 0.76 && flight.airspeed > previousFlight.airspeed;
  metrics.throttleLow ||= metrics.throttleHigh && flight.throttle < 0.44 && flight.airspeed < previousFlight.airspeed + 1;

  if (
    Math.abs(shortestHeadingDifference(flight.heading, lesson.initialHeading)) < 15 &&
    Math.abs(flight.altitude - lesson.initialAltitude) < 220 &&
    Math.abs(flight.roll) < 7 &&
    Math.abs(flight.pitch) < 7
  ) {
    metrics.stableSeconds += dt;
  } else if (lesson.stepIndex === 4) {
    metrics.stableSeconds = Math.max(0, metrics.stableSeconds - dt * 0.5);
  }

  metrics.combineTurnDone ||= Math.abs(shortestHeadingDifference(flight.heading, lesson.initialHeading)) > 12;

  let updated = {
    ...lesson,
    metrics,
    feedback: recoveryPrompt || lesson.feedback,
    lastFeedbackTone: recoveryPrompt ? "caution" : "informative",
  };

  const step = lessonSteps[lesson.stepIndex];

  if (step.id === "elevator" && metrics.elevatorUp && metrics.elevatorDown) {
    return advanceLesson(updated, flight, step.success);
  }

  if (step.id === "aileron" && metrics.leftBank && metrics.rightBank && metrics.leveledAfterBank) {
    return advanceLesson(updated, flight, step.success);
  }

  if (step.id === "rudder" && metrics.rudderHeadingDelta > 8 && metrics.rudderMinimalBank) {
    return advanceLesson(updated, flight, step.success);
  }

  if (step.id === "throttle" && metrics.throttleHigh && metrics.throttleLow) {
    return advanceLesson(updated, flight, step.success);
  }

  if (step.id === "combine" && metrics.combineTurnDone && metrics.stableSeconds > 3.2) {
    return advanceLesson(updated, flight, step.success);
  }

  return updated;
}

export function getCurrentStep(lesson) {
  return lessonSteps[Math.min(lesson.stepIndex, lessonSteps.length - 1)];
}

export function activateLesson(lesson) {
  return {
    ...lesson,
    state: "active",
    feedback: "Use light inputs. Watch the horizon and the lesson panel together.",
    helper: "Up raises nose | Left banks left | = adds power",
    lastFeedbackTone: "informative",
  };
}

function shortestHeadingDifference(current, baseline) {
  const difference = ((current - baseline + 540) % 360) - 180;
  return difference;
}
