const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

export const CONTROL_KEYS = {
  pitchUp: ["ArrowUp", "w", "W"],
  pitchDown: ["ArrowDown", "s", "S"],
  rollLeft: ["ArrowLeft", "a", "A"],
  rollRight: ["ArrowRight", "d", "D"],
  rudderLeft: ["q", "Q"],
  rudderRight: ["e", "E"],
  throttleUp: ["=", "]"],
  throttleDown: ["-", "["],
  pause: [" "],
  reset: ["r", "R"],
};

export function createInitialFlightState() {
  return {
    time: 0,
    pitch: 1.2,
    roll: 0,
    heading: 360,
    yawRate: 0,
    airspeed: 112,
    altitude: 4200,
    verticalSpeed: 0,
    throttle: 0.61,
    control: {
      elevator: 0,
      aileron: 0,
      rudder: 0,
      throttleDelta: 0,
    },
    derived: {
      liftReserve: 0.64,
      stallRisk: 0,
      gLoad: 1,
    },
  };
}

export function createProceduralField(seed = 17, count = 30) {
  return Array.from({ length: count }, (_, index) => {
    const randomA = seededUnit(seed + index * 1.13);
    const randomB = seededUnit(seed + index * 2.37);
    const randomC = seededUnit(seed + index * 3.91);
    const band = index % 3;
    const tones = ["green", "wheat", "soil"];

    return {
      id: `parcel-${index}`,
      band,
      width: 10 + randomA * 16,
      height: 8 + randomB * 16,
      lane: -46 + randomC * 92,
      depthOffset: randomA,
      speed: 0.72 + randomB * 0.55,
      drift: 0.55 + randomC * 0.85,
      skew: -9 + randomA * 18,
      tone: tones[(index + Math.floor(randomB * 3)) % tones.length],
      road: randomC > 0.66,
    };
  });
}

export function readControlIntent(keysPressed) {
  const has = (group) => group.some((key) => keysPressed.has(key));

  return {
    elevator: (has(CONTROL_KEYS.pitchUp) ? 1 : 0) - (has(CONTROL_KEYS.pitchDown) ? 1 : 0),
    aileron: (has(CONTROL_KEYS.rollRight) ? 1 : 0) - (has(CONTROL_KEYS.rollLeft) ? 1 : 0),
    rudder: (has(CONTROL_KEYS.rudderRight) ? 1 : 0) - (has(CONTROL_KEYS.rudderLeft) ? 1 : 0),
    throttleDelta:
      (has(CONTROL_KEYS.throttleUp) ? 1 : 0) - (has(CONTROL_KEYS.throttleDown) ? 1 : 0),
  };
}

export function updateFlight(state, input, dt) {
  const elevator = input.elevator ?? 0;
  const aileron = input.aileron ?? 0;
  const rudder = input.rudder ?? 0;
  const throttleDelta = input.throttleDelta ?? 0;

  const throttle = clamp(state.throttle + throttleDelta * dt * 0.28, 0.2, 1);
  const trimPitch = 1.4;
  const pitchAuthority = 15.4;
  const rollAuthority = 40.5;
  const pitchDamping = state.pitch * 0.6;
  const rollDamping = state.roll * 0.74;
  const pitchTrimCorrection = (trimPitch - state.pitch) * (elevator === 0 ? 1.25 : 0.22);
  const rollTrimCorrection = aileron === 0 ? -state.roll * 0.46 : 0;

  const pitch = clamp(
    state.pitch +
      (elevator * pitchAuthority - pitchDamping + pitchTrimCorrection + throttleDelta * 0.9) * dt,
    -16,
    20
  );
  const roll = clamp(
    state.roll + (aileron * rollAuthority - rollDamping + rollTrimCorrection) * dt,
    -28,
    28
  );

  const bankTurnRate = (Math.sin((roll * Math.PI) / 180) * state.airspeed) / 18;
  const rudderTurnRate = rudder * 8.5;
  const yawRate = state.yawRate + (bankTurnRate + rudderTurnRate - state.yawRate * 0.7) * dt;
  let heading = state.heading + yawRate * dt;
  heading = ((heading % 360) + 360) % 360;
  if (heading === 0) {
    heading = 360;
  }

  const pitchPenalty = Math.max(0, pitch - 8) * 1.2;
  const dragFromBank = Math.abs(roll) * 0.06;
  const throttleTarget = 84 + throttle * 63 - pitchPenalty - dragFromBank;
  const airspeed = clamp(state.airspeed + (throttleTarget - state.airspeed) * dt * 0.42, 62, 170);

  const energyMargin = airspeed - 75 - Math.max(0, 0.44 - throttle) * 34;
  const climbComponent = pitch * 95;
  const bankPenalty = Math.abs(roll) * 9;
  const verticalTarget = clamp(climbComponent + energyMargin * 14 - bankPenalty, -1450, 1450);
  const verticalSpeed = state.verticalSpeed + (verticalTarget - state.verticalSpeed) * dt * 0.62;
  const altitude = clamp(state.altitude + (verticalSpeed / 60) * dt, 2500, 7200);

  const stallRisk = clamp((78 - airspeed) / 20 + Math.max(0, pitch - 12) / 12, 0, 1);
  const liftReserve = clamp((airspeed - 60) / 80 - Math.abs(roll) / 90, 0, 1);
  const gLoad = clamp(1 + pitch / 18 + Math.abs(roll) / 55, 0.6, 2.2);

  return {
    ...state,
    time: state.time + dt,
    pitch,
    roll,
    heading,
    yawRate,
    airspeed,
    altitude,
    verticalSpeed,
    throttle,
    control: {
      elevator,
      aileron,
      rudder,
      throttleDelta,
    },
    derived: {
      liftReserve,
      stallRisk,
      gLoad,
    },
  };
}

export function detectRecoveryNeed(state) {
  if (state.airspeed < 84 && state.pitch > 9) {
    return "Lower the nose and add power to rebuild airspeed.";
  }

  if (Math.abs(state.roll) > 20) {
    return "Level the wings to settle the airplane before the next input.";
  }

  if (Math.abs(state.verticalSpeed) > 760) {
    return "Ease back toward straight and level flight.";
  }

  return "";
}

export function formatHeading(value) {
  return `${Math.round(value).toString().padStart(3, "0")}°`;
}

export function formatSignedNumber(value, suffix) {
  const rounded = Math.round(value);
  return `${rounded > 0 ? "+" : ""}${rounded}${suffix}`;
}

function seededUnit(value) {
  const sine = Math.sin(value * 12.9898) * 43758.5453;
  return sine - Math.floor(sine);
}
