const WORLD_WIDTH = 18;
const WORLD_HEIGHT = 12;
const DEPTH_LAYERS = 18;
const MAX_MARKERS = 3;
const MAX_REVEALS = 3;
const SCAN_HISTORY_LIMIT = 24;
const FOCUS_DURATION_MS = 700;
const REVEAL_DURATION_MS = 4000;
const REVEAL_RADIUS = 2;

const TERRAIN_TYPES = [
  { id: "compact", name: "Compact soil", attenuation: 0.68, noise: 0.11, tint: [139, 101, 63] },
  { id: "rocky", name: "Rocky ground", attenuation: 0.9, noise: 0.22, tint: [110, 98, 89] },
  { id: "wet", name: "Wet ground", attenuation: 0.83, noise: 0.15, tint: [84, 103, 95] },
  { id: "sandy", name: "Sandy ground", attenuation: 0.58, noise: 0.1, tint: [206, 178, 124] },
];

const state = {
  terrain: [],
  terrainLookup: new Map(),
  cart: { x: 0, y: 0 },
  target: null,
  caves: [],
  stream: null,
  markers: [],
  markersLeft: MAX_MARKERS,
  revealsLeft: MAX_REVEALS,
  path: [],
  history: [],
  currentScan: null,
  paused: false,
  gameOver: false,
  focusUntil: 0,
  revealUntil: 0,
  revealTimerId: null,
  revealRemainingMs: 0,
  statusHoldUntil: 0,
  moveInterval: null,
  heldDirection: null,
  uiTickInterval: null,
};

const elements = {};
const reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");

document.addEventListener("DOMContentLoaded", () => {
  bindElements();
  bindEvents();
  startUiTick();
  startNewRun();
});

function bindElements() {
  elements.mapGrid = document.getElementById("map-grid");
  elements.modeLabel = document.getElementById("mode-label");
  elements.markerCount = document.getElementById("marker-count");
  elements.revealCount = document.getElementById("reveal-count");
  elements.revealButtonMeta = document.getElementById("reveal-button-meta");
  elements.positionLabel = document.getElementById("position-label");
  elements.statusLine = document.getElementById("status-line");
  elements.statusDetail = document.getElementById("status-detail");
  elements.statusState = document.getElementById("status-state");
  elements.statusHint = document.getElementById("status-hint");
  elements.revealAreaLabel = document.getElementById("reveal-area-label");
  elements.bscanSummary = document.getElementById("bscan-summary");
  elements.bscanDetail = document.getElementById("bscan-detail");
  elements.truthSummary = document.getElementById("truth-summary");
  elements.truthModeLabel = document.getElementById("truth-mode-label");
  elements.truthFootprintLabel = document.getElementById("truth-footprint-label");
  elements.truthTimerLabel = document.getElementById("truth-timer-label");
  elements.truthAvailabilityLabel = document.getElementById("truth-availability-label");
  elements.liveRegion = document.getElementById("live-region");
  elements.scanButton = document.getElementById("scan-button");
  elements.revealButton = document.getElementById("reveal-button");
  elements.markButton = document.getElementById("mark-button");
  elements.pauseButton = document.getElementById("pause-button");
  elements.resetButton = document.getElementById("reset-button");
  elements.touchControls = document.querySelector(".touch-controls");
  elements.bscanCanvas = document.getElementById("bscan-canvas");
  elements.truthCanvas = document.getElementById("truth-canvas");
  elements.bscanContext = elements.bscanCanvas.getContext("2d");
  elements.truthContext = elements.truthCanvas.getContext("2d");
}

function bindEvents() {
  document.addEventListener("keydown", handleKeyDown);
  document.addEventListener("keyup", handleKeyUp);
  elements.scanButton.addEventListener("click", () => runFocusScan());
  elements.revealButton.addEventListener("click", () => toggleReveal());
  elements.markButton.addEventListener("click", () => placeMarker());
  elements.pauseButton.addEventListener("click", () => togglePause());
  elements.resetButton.addEventListener("click", () => startNewRun());

  elements.touchControls.addEventListener("click", (event) => {
    const action = event.target.closest("button")?.dataset.action;
    if (!action) {
      return;
    }
    if (action === "scan") {
      runFocusScan();
      return;
    }
    if (action === "reveal") {
      toggleReveal();
      return;
    }
    if (action === "mark") {
      placeMarker();
      return;
    }
    if (action === "pause") {
      togglePause();
      return;
    }
    if (action === "reset") {
      startNewRun();
      return;
    }
    moveCart(action);
  });
}

function startUiTick() {
  if (state.uiTickInterval) {
    window.clearInterval(state.uiTickInterval);
  }
  state.uiTickInterval = window.setInterval(() => {
    if (!hasRevealWindow()) {
      return;
    }
    if (!state.paused) {
      state.revealRemainingMs = Math.max(0, state.revealUntil - Date.now());
    }
    renderHud();
  }, 100);
}

function handleKeyDown(event) {
  const direction = keyToDirection(event.key);
  if (direction) {
    event.preventDefault();
    if (state.heldDirection !== direction) {
      stopHeldMovement();
      moveCart(direction);
      state.heldDirection = direction;
      state.moveInterval = window.setInterval(() => moveCart(direction), 140);
    }
    return;
  }

  if (event.repeat) {
    return;
  }

  switch (event.key) {
    case " ":
      event.preventDefault();
      runFocusScan();
      break;
    case "Enter":
      event.preventDefault();
      placeMarker();
      break;
    case "Tab":
      event.preventDefault();
      toggleReveal();
      break;
    case "v":
    case "V":
      toggleReveal();
      break;
    case "p":
    case "P":
      togglePause();
      break;
    case "r":
    case "R":
      startNewRun();
      break;
    default:
      break;
  }
}

function handleKeyUp(event) {
  const direction = keyToDirection(event.key);
  if (direction && state.heldDirection === direction) {
    stopHeldMovement();
  }
}

function keyToDirection(key) {
  if (key === "ArrowUp" || key === "w" || key === "W") {
    return "up";
  }
  if (key === "ArrowDown" || key === "s" || key === "S") {
    return "down";
  }
  if (key === "ArrowLeft" || key === "a" || key === "A") {
    return "left";
  }
  if (key === "ArrowRight" || key === "d" || key === "D") {
    return "right";
  }
  return null;
}

function stopHeldMovement() {
  if (state.moveInterval) {
    window.clearInterval(state.moveInterval);
  }
  state.moveInterval = null;
  state.heldDirection = null;
}

function startNewRun() {
  stopHeldMovement();
  clearRevealTimer();
  state.terrain = generateTerrain();
  state.terrainLookup = new Map(state.terrain.map((cell) => [coordKey(cell.x, cell.y), cell]));
  state.caves = generateCaves();
  state.stream = generateStream();
  state.target = generateTarget();
  state.cart = { x: Math.floor(WORLD_WIDTH / 2), y: Math.floor(WORLD_HEIGHT / 2) };
  state.markers = [];
  state.markersLeft = MAX_MARKERS;
  state.revealsLeft = MAX_REVEALS;
  state.path = [coordKey(state.cart.x, state.cart.y)];
  state.history = [];
  state.currentScan = null;
  state.paused = false;
  state.gameOver = false;
  state.focusUntil = 0;
  state.revealUntil = 0;
  state.revealRemainingMs = 0;
  state.statusHoldUntil = Date.now() + 1400;
  pushCurrentScan({ focused: false, preserveStatus: true });
  updateFeedback(
    "Survey ready. Follow compact repeatable echoes.",
    "Metal returns stay tight across neighboring scan columns.",
    "Press Reveal to inspect the highlighted area around your cart.",
    "Inactive guidance",
    true,
    Date.now() + 1400
  );
  render();
}

function generateTerrain() {
  const seeds = [];
  for (let index = 0; index < 8; index += 1) {
    seeds.push({
      x: randomInt(0, WORLD_WIDTH - 1),
      y: randomInt(0, WORLD_HEIGHT - 1),
      terrain: TERRAIN_TYPES[index % TERRAIN_TYPES.length],
      weight: 0.75 + Math.random() * 0.65,
    });
  }

  const cells = [];
  for (let y = 0; y < WORLD_HEIGHT; y += 1) {
    for (let x = 0; x < WORLD_WIDTH; x += 1) {
      let bestSeed = seeds[0];
      let bestScore = -Infinity;
      for (const seed of seeds) {
        const dx = x - seed.x;
        const dy = y - seed.y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        const score = seed.weight * 4 - dist + Math.sin((x + y + seed.x) * 0.55) * 0.3;
        if (score > bestScore) {
          bestScore = score;
          bestSeed = seed;
        }
      }
      cells.push({ x, y, terrain: bestSeed.terrain, transition: false });
    }
  }

  for (const cell of cells) {
    const neighbors = getNeighborCoords(cell.x, cell.y)
      .map(({ x, y }) => cells[y * WORLD_WIDTH + x])
      .filter(Boolean);
    cell.transition = neighbors.some((neighbor) => neighbor.terrain.id !== cell.terrain.id);
  }

  return cells;
}

function generateCaves() {
  const caves = [];
  const count = randomInt(1, 2);
  for (let index = 0; index < count; index += 1) {
    caves.push({
      x: randomInt(2, WORLD_WIDTH - 3),
      y: randomInt(2, WORLD_HEIGHT - 3),
      depth: randomInt(6, 13),
      rx: randomInt(2, 3),
      ry: randomInt(1, 2),
      rd: randomInt(2, 3),
    });
  }
  return caves;
}

function generateStream() {
  const horizontal = Math.random() > 0.5;
  const centers = [];
  let center = horizontal ? randomInt(2, WORLD_HEIGHT - 3) : randomInt(2, WORLD_WIDTH - 3);
  let depth = randomInt(4, 9);
  const length = horizontal ? WORLD_WIDTH : WORLD_HEIGHT;

  for (let index = 0; index < length; index += 1) {
    center += randomInt(-1, 1);
    depth += randomInt(-1, 1);
    center = clamp(center, 1, horizontal ? WORLD_HEIGHT - 2 : WORLD_WIDTH - 2);
    depth = clamp(depth, 3, 10);
    centers.push({ center, depth });
  }

  return { horizontal, width: 1.15 + Math.random() * 0.85, centers };
}

function generateTarget() {
  for (let attempt = 0; attempt < 80; attempt += 1) {
    const candidate = {
      x: randomInt(1, WORLD_WIDTH - 2),
      y: randomInt(1, WORLD_HEIGHT - 2),
      depth: randomInt(6, 14),
    };
    const terrainCell = state.terrainLookup.get(coordKey(candidate.x, candidate.y));
    if (terrainCell?.transition) {
      continue;
    }
    if (isInsideCave(candidate.x, candidate.y)) {
      continue;
    }
    if (distanceToStream(candidate.x, candidate.y).distance <= state.stream.width + 1.2) {
      continue;
    }
    return candidate;
  }

  return { x: Math.floor(WORLD_WIDTH / 2), y: Math.floor(WORLD_HEIGHT / 2), depth: 10 };
}

function moveCart(direction) {
  if (state.paused || state.gameOver || Date.now() < state.focusUntil) {
    return;
  }

  const next = { x: state.cart.x, y: state.cart.y };
  if (direction === "up") {
    next.y -= 1;
  } else if (direction === "down") {
    next.y += 1;
  } else if (direction === "left") {
    next.x -= 1;
  } else if (direction === "right") {
    next.x += 1;
  }

  if (next.x < 0 || next.x >= WORLD_WIDTH || next.y < 0 || next.y >= WORLD_HEIGHT) {
    return;
  }

  state.cart = next;
  state.path = [...state.path, coordKey(next.x, next.y)].slice(reducedMotionQuery.matches ? -6 : -10);
  pushCurrentScan({ focused: false });
  render();
}

function runFocusScan() {
  if (state.paused || state.gameOver || Date.now() < state.focusUntil) {
    return;
  }

  stopHeldMovement();
  state.focusUntil = Date.now() + FOCUS_DURATION_MS;
  updateFeedback(
    "Focused scan running.",
    "Newest B-scan column is being sharpened without inventing new data.",
    activeTruthSummary(),
    activeTruthModeLabel(),
    true,
    state.focusUntil
  );
  pushCurrentScan({ focused: true, preserveStatus: true });
  if (isRevealActive()) {
    setRevealWindow(Date.now() + REVEAL_DURATION_MS, false);
  }
  render();

  window.setTimeout(() => {
    if (!state.paused && Date.now() >= state.focusUntil && !state.gameOver) {
      render();
    }
  }, FOCUS_DURATION_MS + 20);
}

function toggleReveal() {
  if (state.gameOver) {
    render();
    return;
  }
  if (state.paused) {
    return;
  }

  if (isRevealActive()) {
    clearRevealTimer();
    state.revealUntil = 0;
    state.revealRemainingMs = 0;
    updateFeedback(
      summaryForCurrentScan(),
      detailForCurrentScan(),
      "Reveal closed. Press Reveal to inspect the area around your cart.",
      "Inactive guidance",
      true,
      Date.now() + 1200
    );
    render();
    return;
  }

  if (state.revealsLeft <= 0) {
    updateFeedback(
      summaryForCurrentScan(),
      detailForCurrentScan(),
      "No reveal charges left. Full truth map unlocks after the run ends.",
      "Inactive guidance",
      true,
      Date.now() + 1800
    );
    render();
    return;
  }

  state.revealsLeft -= 1;
  setRevealWindow(Date.now() + REVEAL_DURATION_MS, true);
  updateFeedback(
    summaryForCurrentScan(),
    detailForCurrentScan(),
    "Inspecting local 5 x 5 slice around current position.",
    "Local reveal",
    true,
    Date.now() + 1500
  );
  render();
}

function setRevealWindow(until, announce) {
  clearRevealTimer();
  state.revealUntil = until;
  state.revealRemainingMs = Math.max(0, until - Date.now());
  state.revealTimerId = window.setTimeout(() => {
    state.revealUntil = 0;
    state.revealRemainingMs = 0;
    updateFeedback(
      summaryForCurrentScan(),
      detailForCurrentScan(),
      "Local reveal expired. Use another charge to inspect a new 5 x 5 slice.",
      "Inactive guidance",
      announce,
      Date.now() + 1200
    );
    render();
  }, state.revealRemainingMs);
}

function clearRevealTimer() {
  if (state.revealTimerId) {
    window.clearTimeout(state.revealTimerId);
  }
  state.revealTimerId = null;
}

function placeMarker() {
  if (state.paused || state.gameOver) {
    return;
  }

  stopHeldMovement();
  const marker = {
    x: state.cart.x,
    y: state.cart.y,
    correct: state.cart.x === state.target.x && state.cart.y === state.target.y,
  };
  state.markers.push(marker);

  if (marker.correct) {
    state.gameOver = true;
    clearRevealTimer();
    state.revealUntil = 0;
    state.revealRemainingMs = 0;
    pushCurrentScan({ focused: true, preserveStatus: true });
    updateFeedback(
      "Object confirmed. Compact repeatable return matched the target.",
      `Debrief map unlocked. Target depth confirmed at layer ${state.target.depth}.`,
      "Debrief mode active. Full truth map is now visible.",
      "Full debrief map",
      true,
      Date.now() + 2200
    );
    render();
    return;
  }

  state.markersLeft -= 1;
  const latest = state.currentScan ?? buildScan(state.cart.x, state.cart.y, false);
  const reason = falsePositiveReason(latest);

  if (state.markersLeft <= 0) {
    state.gameOver = true;
    clearRevealTimer();
    state.revealUntil = 0;
    state.revealRemainingMs = 0;
    updateFeedback(
      `Survey failed. ${reason}`,
      "All three markers were used before the metal object was confirmed.",
      "Debrief mode active. Full truth map is now visible.",
      "Full debrief map",
      true,
      Date.now() + 2200
    );
  } else {
    updateFeedback(
      `False flag. ${reason}`,
      `${state.markersLeft} markers remain. Compare repeatability before marking again.`,
      activeTruthSummary(),
      activeTruthModeLabel(),
      true,
      Date.now() + 2000
    );
  }
  render();
}

function togglePause() {
  stopHeldMovement();
  state.paused = !state.paused;

  if (state.paused) {
    if (isRevealActive()) {
      state.revealRemainingMs = Math.max(0, state.revealUntil - Date.now());
      clearRevealTimer();
    }
    updateFeedback(
      "Paused.",
      detailForCurrentScan(),
      activeTruthSummary(),
      activeTruthModeLabel(),
      true,
      Date.now() + 1200
    );
  } else {
    if (state.revealRemainingMs > 0) {
      setRevealWindow(Date.now() + state.revealRemainingMs, false);
    }
    updateFeedback(
      summaryForCurrentScan(),
      detailForCurrentScan(),
      activeTruthSummary(),
      activeTruthModeLabel(),
      true,
      Date.now() + 1200
    );
  }
  render();
}

function pushCurrentScan({ focused, preserveStatus = false }) {
  const scan = buildScan(state.cart.x, state.cart.y, focused);
  state.currentScan = scan;
  if (state.history.length && focused) {
    state.history[state.history.length - 1] = scan;
  } else {
    state.history = [...state.history, scan].slice(-SCAN_HISTORY_LIMIT);
  }

  if (!preserveStatus && Date.now() >= state.statusHoldUntil) {
    updateFeedback(scan.summary, scan.detail, activeTruthSummary(), activeTruthModeLabel(), false, state.statusHoldUntil);
  }
}

function buildScan(x, y, focused) {
  const terrainCell = state.terrainLookup.get(coordKey(x, y));
  const terrain = terrainCell?.terrain ?? TERRAIN_TYPES[0];
  const profile = Array.from({ length: DEPTH_LAYERS }, (_, depth) => ({
    baseline: clamp(0.12 + (depth / DEPTH_LAYERS) * terrain.attenuation * 0.42 + deterministicNoise(x, y, depth) * terrain.noise, 0, 1),
    target: 0,
    stream: 0,
    transition: 0,
    caveEdge: 0,
    caveVoid: 0,
  }));

  const scores = {
    target: 0,
    stream: 0,
    cave: 0,
    transition: terrainCell?.transition ? 0.6 : 0.05,
  };

  if (terrainCell?.transition) {
    for (let depth = 2; depth < DEPTH_LAYERS - 2; depth += 1) {
      const band = 0.12 + Math.sin((depth + x * 0.7 + y * 0.35) * 0.82) * 0.05;
      profile[depth].transition += Math.max(0, band);
      scores.transition += band;
    }
  }

  const targetDx = x - state.target.x;
  const targetDy = y - state.target.y;
  const targetDistance = Math.sqrt(targetDx * targetDx + targetDy * targetDy);
  if (targetDistance <= 3.2) {
    const boost = focused ? 1.25 : 1;
    const apparentDepth = clamp(state.target.depth + targetDistance * targetDistance * 0.85, 2, DEPTH_LAYERS - 2);
    for (let depth = 0; depth < DEPTH_LAYERS; depth += 1) {
      const falloff = Math.exp(-((depth - apparentDepth) ** 2) / 1.35);
      const footprint = Math.max(0, 1.18 - targetDistance * 0.28);
      const strength = 0.98 * falloff * footprint * boost;
      profile[depth].target += strength;
      scores.target += strength;
    }
  }

  for (const cave of state.caves) {
    const horizontal = ((x - cave.x) ** 2) / (cave.rx ** 2) + ((y - cave.y) ** 2) / (cave.ry ** 2);
    if (horizontal <= 1.6) {
      const footprint = Math.max(0.22, 1.25 - horizontal * 0.55);
      const top = cave.depth - cave.rd;
      const bottom = cave.depth + cave.rd;
      for (let depth = 0; depth < DEPTH_LAYERS; depth += 1) {
        const edge = Math.max(
          Math.exp(-((depth - top) ** 2) / 1.4),
          Math.exp(-((depth - bottom) ** 2) / 1.4)
        );
        const inside = depth > top && depth < bottom ? footprint * 0.62 : 0;
        profile[depth].caveEdge += edge * footprint * 0.78;
        profile[depth].caveVoid += inside;
        scores.cave += edge * footprint + inside * 0.56;
      }
    }
  }

  const streamDistance = distanceToStream(x, y);
  if (streamDistance.distance <= state.stream.width + 0.8) {
    const span = Math.max(0.2, 1.12 - streamDistance.distance * 0.44);
    const bandDepth = streamDistance.depth;
    for (let depth = 0; depth < DEPTH_LAYERS; depth += 1) {
      const ribbon = Math.exp(-((depth - bandDepth) ** 2) / 1.6) * span * 0.72;
      const echo = Math.exp(-((depth - (bandDepth + 2)) ** 2) / 2.6) * span * 0.33;
      profile[depth].stream += ribbon + echo;
      scores.stream += ribbon + echo;
    }
  }

  const dominant = dominantSignal(scores);
  return {
    x,
    y,
    terrainId: terrain.id,
    terrainName: terrain.name,
    profile,
    dominant,
    focused,
    summary: makeSummary(dominant, scores, terrain.name, focused),
    detail: makeDetail(dominant, terrainCell?.transition ?? false, terrain.name),
  };
}

function distanceToStream(x, y) {
  if (state.stream.horizontal) {
    const point = state.stream.centers[x];
    return { distance: Math.abs(y - point.center), depth: point.depth };
  }
  const point = state.stream.centers[y];
  return { distance: Math.abs(x - point.center), depth: point.depth };
}

function isInsideCave(x, y) {
  return state.caves.some((cave) => ((x - cave.x) ** 2) / (cave.rx ** 2) + ((y - cave.y) ** 2) / (cave.ry ** 2) <= 1.15);
}

function dominantSignal(scores) {
  return Object.entries(scores).sort((a, b) => b[1] - a[1])[0][0];
}

function makeSummary(dominant, scores, terrainName, focused) {
  const prefix = focused ? "Focused scan: " : "";
  if (dominant === "target" && scores.target > 1.35) {
    return `${prefix}Compact repeatable arch at mid depth under ${terrainName.toLowerCase()}.`;
  }
  if (dominant === "cave" && scores.cave > 1.18) {
    return `${prefix}Broad hollow cavity with bright upper and lower edges.`;
  }
  if (dominant === "stream" && scores.stream > 1.04) {
    return `${prefix}Wavering ribbon with a secondary echo below it.`;
  }
  if (dominant === "transition" && scores.transition > 0.72) {
    return `${prefix}Baseline shift from a slanted terrain seam.`;
  }
  return `${prefix}Diffuse background speckle in ${terrainName.toLowerCase()}.`;
}

function makeDetail(dominant, isTransition, terrainName) {
  if (dominant === "target") {
    return "The return stays brighter and tighter than nearby anomalies across adjacent passes.";
  }
  if (dominant === "cave") {
    return "The void spans too many columns to be a compact metal object.";
  }
  if (dominant === "stream") {
    return "The echo behaves like a continuous underground ribbon instead of a tight hotspot.";
  }
  if (isTransition) {
    return `The seam under ${terrainName.toLowerCase()} is shifting the background without forming a compact return.`;
  }
  return `${terrainName} is producing weak unstable noise only.`;
}

function falsePositiveReason(scan) {
  if (scan.dominant === "stream") {
    return "The marked signal was a stream. It stretched like a ribbon across multiple scan columns.";
  }
  if (scan.dominant === "cave") {
    return "The marked signal was a cave. The void was broad with bright top and bottom edges.";
  }
  if (scan.dominant === "transition") {
    return "The marked signal came from a terrain seam shifting the baseline.";
  }
  return "The marked cell only showed unstable background noise.";
}

function render() {
  document.body.classList.toggle("is-paused", state.paused);
  renderGrid();
  renderBscan();
  renderTruthPanel();
  renderHud();
}

function renderGrid() {
  const markersByKey = new Map(state.markers.map((marker) => [coordKey(marker.x, marker.y), marker]));
  const pathSet = new Set(state.path);
  const revealBounds = currentRevealBounds();

  elements.mapGrid.innerHTML = "";

  for (const cell of state.terrain) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `cell terrain-${cell.terrain.id}`;
    button.setAttribute("role", "gridcell");
    button.setAttribute("aria-label", `${cell.terrain.name}, column ${cell.x + 1}, row ${cell.y + 1}`);
    button.addEventListener("click", () => handleCellClick(cell.x, cell.y));

    if (cell.transition) {
      button.classList.add("transition");
    }
    if (pathSet.has(coordKey(cell.x, cell.y))) {
      button.classList.add("path");
    }
    if (cell.x === state.cart.x && cell.y === state.cart.y) {
      button.classList.add("active", "cart");
      button.innerHTML += '<span class="cart-icon" aria-hidden="true">▣</span>';
    }
    if (revealBounds && inBounds(cell.x, cell.y, revealBounds)) {
      button.classList.add("reveal-zone");
      if (cell.y === revealBounds.minY) {
        button.classList.add("reveal-edge-top");
      }
      if (cell.y === revealBounds.maxY) {
        button.classList.add("reveal-edge-bottom");
      }
      if (cell.x === revealBounds.minX) {
        button.classList.add("reveal-edge-left");
      }
      if (cell.x === revealBounds.maxX) {
        button.classList.add("reveal-edge-right");
      }
      if (cell.x === state.cart.x && cell.y === state.cart.y) {
        button.classList.add("reveal-center");
      }
      button.innerHTML += '<span class="reveal-ring" aria-hidden="true"></span>';
    }

    const marker = markersByKey.get(coordKey(cell.x, cell.y));
    if (marker) {
      button.classList.add("marker");
      if (marker.correct) {
        button.classList.add("correct");
      }
      button.innerHTML += `<span class="marker-icon" aria-hidden="true">${marker.correct ? "◎" : "✕"}</span>`;
    }

    elements.mapGrid.appendChild(button);
  }
}

function renderBscan() {
  const ctx = elements.bscanContext;
  const canvas = elements.bscanCanvas;
  const width = canvas.width;
  const height = canvas.height;
  ctx.clearRect(0, 0, width, height);

  const backdrop = ctx.createLinearGradient(0, 0, 0, height);
  backdrop.addColorStop(0, "#3a312c");
  backdrop.addColorStop(0.38, "#453831");
  backdrop.addColorStop(1, "#151924");
  ctx.fillStyle = backdrop;
  ctx.fillRect(0, 0, width, height);

  const history = state.history;
  const columnWidth = width / Math.max(SCAN_HISTORY_LIMIT, history.length || 1);
  const depthHeight = height / DEPTH_LAYERS;

  ctx.strokeStyle = "rgba(255,255,255,0.18)";
  for (let depth = 1; depth < DEPTH_LAYERS; depth += 1) {
    const y = depth * depthHeight;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }

  const columns = history.map((scan, index) => ({
    scan,
    x: width - columnWidth * (history.length - index) + columnWidth / 2,
    ageFactor: 0.42 + (index / Math.max(1, history.length - 1)) * 0.58,
  }));

  drawBscanTerrainBands(ctx, columns, columnWidth, height);
  drawWaveTrace(ctx, buildBaselinePoints(columns, depthHeight), {
    color: "#b89773",
    alpha: 0.32,
    width: 2,
  });
  drawWaveTrace(ctx, buildSignalPoints(columns, "transition", depthHeight, 0.12), {
    color: "#d8ab68",
    alpha: 0.56,
    width: 3,
    glow: "rgba(226, 186, 116, 0.18)",
  });
  drawWaveTrace(ctx, buildSignalPoints(columns, "stream", depthHeight, 0.08), {
    color: "#7fd3eb",
    alpha: 0.86,
    width: 3.5,
    glow: "rgba(108, 198, 227, 0.3)",
  });

  const caveBands = buildCaveBands(columns, depthHeight);
  drawCaveBands(ctx, caveBands);

  drawWaveTrace(ctx, buildSignalPoints(columns, "target", depthHeight, 0.08), {
    color: "#ffd38a",
    alpha: 0.95,
    width: 4,
    glow: "rgba(255, 193, 91, 0.34)",
  });

  const newestX = width - columnWidth;
  ctx.fillStyle = "rgba(255, 241, 190, 0.08)";
  ctx.fillRect(newestX, 0, columnWidth, height);
  ctx.strokeStyle = "rgba(255, 237, 173, 0.85)";
  ctx.lineWidth = 2;
  ctx.strokeRect(newestX, 0, columnWidth, height);
}

function drawBscanTerrainBands(ctx, columns, columnWidth, height) {
  columns.forEach((column) => {
    const terrain = TERRAIN_TYPES.find((entry) => entry.id === column.scan.terrainId) ?? TERRAIN_TYPES[0];
    const [r, g, b] = terrain.tint;
    const alpha = clamp(column.ageFactor * 0.12, 0.05, 0.15);
    ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${alpha})`;
    ctx.fillRect(column.x - columnWidth / 2, 0, columnWidth, height);
  });
}

function buildBaselinePoints(columns, depthHeight) {
  return columns.map((column) => {
    const weightedDepth = column.scan.profile.reduce(
      (sum, layer, depth) => sum + (depth + 0.5) * (0.2 + layer.baseline),
      0
    );
    const total = column.scan.profile.reduce((sum, layer) => sum + (0.2 + layer.baseline), 0);
    const y = (weightedDepth / Math.max(total, 0.0001)) * depthHeight;
    return {
      x: column.x,
      y,
      intensity: clamp(total / DEPTH_LAYERS, 0.25, 1),
      ageFactor: column.ageFactor,
      focused: column.scan.focused,
    };
  });
}

function buildSignalPoints(columns, key, depthHeight, threshold) {
  return columns.map((column) => {
    const peak = peakDepthForSignal(column.scan.profile, key, threshold);
    if (!peak) {
      return null;
    }
    return {
      x: column.x,
      y: (peak.depth + 0.5) * depthHeight,
      intensity: peak.intensity,
      ageFactor: column.ageFactor,
      focused: column.scan.focused,
    };
  });
}

function buildCaveBands(columns, depthHeight) {
  return columns.map((column) => {
    const band = caveBandForSignal(column.scan.profile);
    if (!band) {
      return null;
    }
    return {
      x: column.x,
      topY: (band.top + 0.5) * depthHeight,
      bottomY: (band.bottom + 0.5) * depthHeight,
      intensity: band.intensity,
      ageFactor: column.ageFactor,
    };
  });
}

function peakDepthForSignal(profile, key, threshold) {
  let maxValue = 0;
  let weightedDepth = 0;
  let total = 0;
  for (let depth = 0; depth < profile.length; depth += 1) {
    const value = profile[depth][key];
    if (value > maxValue) {
      maxValue = value;
    }
    if (value >= threshold) {
      weightedDepth += depth * value;
      total += value;
    }
  }

  if (maxValue < threshold || total === 0) {
    return null;
  }

  return {
    depth: weightedDepth / total,
    intensity: clamp(maxValue, 0, 1.4),
  };
}

function caveBandForSignal(profile) {
  let top = null;
  let bottom = null;
  let maxEdge = 0;
  let voidTotal = 0;
  for (let depth = 0; depth < profile.length; depth += 1) {
    const edge = profile[depth].caveEdge;
    const cavity = profile[depth].caveVoid;
    maxEdge = Math.max(maxEdge, edge);
    if (cavity > 0.08 || edge > 0.16) {
      if (top === null) {
        top = depth;
      }
      bottom = depth;
      voidTotal += cavity;
    }
  }

  if (top === null || bottom === null || maxEdge < 0.18) {
    return null;
  }

  return {
    top,
    bottom,
    intensity: clamp(Math.max(maxEdge, voidTotal / 3), 0, 1.3),
  };
}

function drawWaveTrace(ctx, points, options) {
  const segments = contiguousPointSegments(points);
  segments.forEach((segment) => {
    if (segment.length < 2) {
      return;
    }
    const avgIntensity =
      segment.reduce((sum, point) => sum + point.intensity * point.ageFactor * (point.focused ? 1.08 : 1), 0) /
      segment.length;
    const alpha = clamp(options.alpha * avgIntensity, 0.16, 1);
    ctx.save();
    ctx.strokeStyle = rgbaFromHex(options.color, alpha);
    ctx.lineWidth = options.width + avgIntensity * 1.8;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    if (options.glow) {
      ctx.shadowBlur = 12 + avgIntensity * 10;
      ctx.shadowColor = options.glow;
    }
    ctx.beginPath();
    ctx.moveTo(segment[0].x, segment[0].y);
    for (let index = 1; index < segment.length - 1; index += 1) {
      const current = segment[index];
      const next = segment[index + 1];
      const midX = (current.x + next.x) / 2;
      const midY = (current.y + next.y) / 2;
      ctx.quadraticCurveTo(current.x, current.y, midX, midY);
    }
    const last = segment[segment.length - 1];
    ctx.lineTo(last.x, last.y);
    ctx.stroke();
    ctx.restore();
  });
}

function drawCaveBands(ctx, bands) {
  const segments = contiguousBandSegments(bands);
  segments.forEach((segment) => {
    if (segment.length < 2) {
      return;
    }
    const avgIntensity = segment.reduce((sum, band) => sum + band.intensity * band.ageFactor, 0) / segment.length;

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(segment[0].x, segment[0].topY);
    for (let index = 1; index < segment.length - 1; index += 1) {
      const current = segment[index];
      const next = segment[index + 1];
      ctx.quadraticCurveTo(current.x, current.topY, (current.x + next.x) / 2, (current.topY + next.topY) / 2);
    }
    const last = segment[segment.length - 1];
    ctx.lineTo(last.x, last.topY);
    for (let index = segment.length - 1; index > 0; index -= 1) {
      const current = segment[index];
      const previous = segment[index - 1];
      ctx.quadraticCurveTo(
        current.x,
        current.bottomY,
        (current.x + previous.x) / 2,
        (current.bottomY + previous.bottomY) / 2
      );
    }
    ctx.closePath();
    ctx.fillStyle = `rgba(18, 20, 26, ${clamp(0.18 + avgIntensity * 0.12, 0.18, 0.34)})`;
    ctx.fill();
    ctx.restore();
  });

  drawWaveTrace(
    ctx,
    bands.map((band) =>
      band
        ? { x: band.x, y: band.topY, intensity: band.intensity, ageFactor: band.ageFactor, focused: false }
        : null
    ),
    {
      color: "#dbe1ea",
      alpha: 0.78,
      width: 2.6,
      glow: "rgba(220, 228, 240, 0.18)",
    }
  );
  drawWaveTrace(
    ctx,
    bands.map((band) =>
      band
        ? { x: band.x, y: band.bottomY, intensity: band.intensity, ageFactor: band.ageFactor, focused: false }
        : null
    ),
    {
      color: "#cfd7e1",
      alpha: 0.74,
      width: 2.4,
      glow: "rgba(212, 221, 237, 0.14)",
    }
  );
}

function contiguousPointSegments(points) {
  const segments = [];
  let current = [];
  points.forEach((point) => {
    if (!point) {
      if (current.length) {
        segments.push(current);
        current = [];
      }
      return;
    }
    current.push(point);
  });
  if (current.length) {
    segments.push(current);
  }
  return segments;
}

function contiguousBandSegments(bands) {
  const segments = [];
  let current = [];
  bands.forEach((band) => {
    if (!band) {
      if (current.length) {
        segments.push(current);
        current = [];
      }
      return;
    }
    current.push(band);
  });
  if (current.length) {
    segments.push(current);
  }
  return segments;
}

function rgbaFromHex(hex, alpha) {
  const normalized = hex.replace("#", "");
  const value = normalized.length === 3
    ? normalized.split("").map((char) => `${char}${char}`).join("")
    : normalized;
  const r = Number.parseInt(value.slice(0, 2), 16);
  const g = Number.parseInt(value.slice(2, 4), 16);
  const b = Number.parseInt(value.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function renderTruthPanel() {
  const panel = elements.truthCanvas.closest(".truth-panel");
  const ctx = elements.truthContext;
  const canvas = elements.truthCanvas;
  const width = canvas.width;
  const height = canvas.height;
  ctx.clearRect(0, 0, width, height);
  panel.classList.toggle("is-debrief", state.gameOver);
  panel.classList.toggle("is-reveal-active", hasRevealWindow() && !state.gameOver);
  panel.classList.toggle("is-inactive", !hasRevealWindow() && !state.gameOver);

  ctx.fillStyle = "#f5eedf";
  ctx.fillRect(0, 0, width, height);

  const columns = truthColumns();
  const columnWidth = width / Math.max(1, columns.length);
  const depthHeight = height / DEPTH_LAYERS;

  columns.forEach((column, index) => {
    const x = index * columnWidth;
    for (let depth = 0; depth < DEPTH_LAYERS; depth += 1) {
      ctx.fillStyle = truthColorForFeature(column.layers[depth]);
      ctx.fillRect(x, depth * depthHeight, columnWidth + 1, depthHeight + 1);
    }
    if (column.highlight) {
      ctx.strokeStyle = column.highlight;
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 1, 1, Math.max(1, columnWidth - 2), height - 2);
    }
  });

  ctx.strokeStyle = "rgba(94, 89, 79, 0.2)";
  for (let depth = 1; depth < DEPTH_LAYERS; depth += 1) {
    const y = depth * depthHeight;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }
}

function truthColumns() {
  if (state.gameOver) {
    return state.terrain.map((cell) => ({
      x: cell.x,
      y: cell.y,
      label: `${cell.x + 1},${cell.y + 1}`,
      layers: buildTruthColumn(cell.x, cell.y),
      highlight:
        cell.x === state.target.x && cell.y === state.target.y
          ? "rgba(255, 177, 51, 0.95)"
          : state.markers.some((marker) => !marker.correct && marker.x === cell.x && marker.y === cell.y)
            ? "rgba(124, 45, 45, 0.78)"
            : null,
    }));
  }

  if (!isRevealActive()) {
    return new Array(10).fill(null).map(() => ({
      layers: Array.from({ length: DEPTH_LAYERS }, () => "unknown"),
      highlight: null,
    }));
  }

  const bounds = currentRevealBounds();
  const columns = [];
  for (let y = bounds.minY; y <= bounds.maxY; y += 1) {
    for (let x = bounds.minX; x <= bounds.maxX; x += 1) {
      columns.push({
        x,
        y,
        layers: buildTruthColumn(x, y),
        highlight: x === state.cart.x && y === state.cart.y ? "rgba(17, 75, 99, 0.92)" : null,
      });
    }
  }
  return columns;
}

function buildTruthColumn(x, y) {
  const terrainCell = state.terrainLookup.get(coordKey(x, y));
  const layers = [];
  for (let depth = 0; depth < DEPTH_LAYERS; depth += 1) {
    let feature = `soil-${terrainCell?.terrain.id ?? "compact"}`;
    if (terrainCell?.transition && depth > 2 && depth < DEPTH_LAYERS - 2) {
      feature = "transition";
    }
    if (isPointInsideCave(x, y, depth)) {
      feature = isCaveEdge(x, y, depth) ? "cave-edge" : "cave-void";
    }
    if (isPointInsideStream(x, y, depth)) {
      feature = "stream";
    }
    if (x === state.target.x && y === state.target.y && Math.abs(depth - state.target.depth) <= 1) {
      feature = "target";
    }
    layers.push(feature);
  }
  return layers;
}

function truthColorForFeature(feature) {
  switch (feature) {
    case "target":
      return "#f6b34c";
    case "cave-edge":
      return "#e7e9ee";
    case "cave-void":
      return "#34312d";
    case "stream":
      return "#6ec6e3";
    case "transition":
      return "#d7a560";
    case "soil-rocky":
      return "#96897d";
    case "soil-wet":
      return "#8fa79f";
    case "soil-sandy":
      return "#dcc693";
    case "soil-compact":
      return "#bb9871";
    default:
      return "#e7decd";
  }
}

function activeTruthSummary() {
  if (state.gameOver) {
    return "Debrief mode active. Full truth map is visible.";
  }
  if (hasRevealWindow()) {
    return "Local reveal centered on current cart.";
  }
  return "Press Reveal to inspect the highlighted area around your cart.";
}

function activeTruthModeLabel() {
  if (state.gameOver) {
    return "Full debrief map";
  }
  if (hasRevealWindow()) {
    return "Local reveal";
  }
  return "Inactive guidance";
}

function isRevealActive() {
  return !state.gameOver && state.revealUntil > Date.now();
}

function hasRevealWindow() {
  return !state.gameOver && (isRevealActive() || (state.paused && state.revealRemainingMs > 0));
}

function currentRevealBounds() {
  if (!hasRevealWindow()) {
    return null;
  }
  return {
    minX: clamp(state.cart.x - REVEAL_RADIUS, 0, WORLD_WIDTH - 1),
    maxX: clamp(state.cart.x + REVEAL_RADIUS, 0, WORLD_WIDTH - 1),
    minY: clamp(state.cart.y - REVEAL_RADIUS, 0, WORLD_HEIGHT - 1),
    maxY: clamp(state.cart.y + REVEAL_RADIUS, 0, WORLD_HEIGHT - 1),
  };
}

function renderHud() {
  elements.markerCount.textContent = String(state.markersLeft);
  elements.revealCount.textContent = String(state.revealsLeft);
  const activeState = state.gameOver
    ? "Debrief"
    : state.paused
      ? "Paused"
      : Date.now() < state.focusUntil
        ? "Focused Scan"
        : isRevealActive()
          ? "Reveal Active"
          : "Exploring";
  elements.positionLabel.textContent = `Pos ${state.cart.x + 1}, ${state.cart.y + 1}`;
  elements.modeLabel.textContent = activeState;
  elements.statusState.textContent = activeState;
  elements.revealAreaLabel.textContent = hasRevealWindow()
    ? "Reveal area: 5 x 5 around cart"
    : "Reveal area: opens around cart";
  elements.statusHint.textContent = state.gameOver
    ? "Review the truth map and compare marker choices."
    : state.paused
      ? "Resume to continue surveying."
      : "Space scan · V reveal · Enter mark";
  elements.pauseButton.textContent = state.paused ? "Resume" : "Pause";
  elements.revealButtonMeta.textContent = revealButtonMetaText();
  elements.revealButton.classList.toggle("is-active", hasRevealWindow());
  elements.revealButton.classList.toggle("is-empty", !hasRevealWindow() && state.revealsLeft <= 0);
  elements.revealButton.setAttribute("aria-pressed", String(hasRevealWindow()));
  elements.truthFootprintLabel.textContent = truthFootprintLabel();
  elements.truthTimerLabel.textContent = truthTimerLabel();
  elements.truthTimerLabel.classList.toggle("is-live", hasRevealWindow());
  elements.truthAvailabilityLabel.textContent = revealAvailabilityText();
}

function handleCellClick(x, y) {
  if (state.paused || state.gameOver || Date.now() < state.focusUntil) {
    return;
  }
  const dx = x - state.cart.x;
  const dy = y - state.cart.y;
  if (Math.abs(dx) + Math.abs(dy) !== 1) {
    return;
  }
  if (dx === 1) {
    moveCart("right");
  } else if (dx === -1) {
    moveCart("left");
  } else if (dy === 1) {
    moveCart("down");
  } else if (dy === -1) {
    moveCart("up");
  }
}

function updateFeedback(summary, detail, truthSummary, truthModeLabel, announce, holdUntil) {
  if (summary) {
    elements.bscanSummary.textContent = summary;
    elements.bscanDetail.textContent = detail;
    elements.statusLine.textContent = summary;
    elements.statusDetail.textContent = detail || "";
  }
  if (truthSummary) {
    elements.truthSummary.textContent = truthSummary;
  }
  if (truthModeLabel) {
    elements.truthModeLabel.textContent = truthModeLabel;
  }
  state.statusHoldUntil = Math.max(state.statusHoldUntil, holdUntil || 0);
  const liveMessage = [summary, detail, truthSummary, truthModeLabel].filter(Boolean).join(" ");
  if (announce && liveMessage) {
    elements.liveRegion.textContent = liveMessage;
  }
}

function revealButtonMetaText() {
  if (state.gameOver) {
    return "debrief unlocked";
  }
  if (hasRevealWindow()) {
    return `${revealSecondsLeft()}s left`;
  }
  if (state.revealsLeft <= 0) {
    return "no charges left";
  }
  return `${state.revealsLeft} charges · 4s window`;
}

function truthFootprintLabel() {
  if (state.gameOver) {
    return "full survey map";
  }
  return "5 x 5 around cart";
}

function truthTimerLabel() {
  if (state.gameOver) {
    return "run complete";
  }
  if (hasRevealWindow()) {
    return `${revealSecondsLeft()}s`;
  }
  return "4s window";
}

function revealAvailabilityText() {
  if (state.gameOver) {
    return "truth map unlocked";
  }
  return `${state.revealsLeft} reveal${state.revealsLeft === 1 ? "" : "s"} left`;
}

function revealSecondsLeft() {
  return (Math.max(state.revealRemainingMs, Math.max(0, state.revealUntil - Date.now())) / 1000).toFixed(1);
}

function summaryForCurrentScan() {
  return state.currentScan?.summary ?? "Follow compact repeatable echoes.";
}

function detailForCurrentScan() {
  return state.currentScan?.detail ?? "The metal clue stays tight. Streams, caves, and seams spread wider.";
}

function isPointInsideCave(x, y, depth) {
  return state.caves.some((cave) => {
    const horizontal = ((x - cave.x) ** 2) / (cave.rx ** 2) + ((y - cave.y) ** 2) / (cave.ry ** 2);
    return horizontal <= 1.15 && depth > cave.depth - cave.rd && depth < cave.depth + cave.rd;
  });
}

function isCaveEdge(x, y, depth) {
  return state.caves.some((cave) => {
    const horizontal = ((x - cave.x) ** 2) / (cave.rx ** 2) + ((y - cave.y) ** 2) / (cave.ry ** 2);
    return (
      horizontal <= 1.22 &&
      (Math.abs(depth - (cave.depth - cave.rd)) <= 1 || Math.abs(depth - (cave.depth + cave.rd)) <= 1)
    );
  });
}

function isPointInsideStream(x, y, depth) {
  const streamDistance = distanceToStream(x, y);
  return streamDistance.distance <= state.stream.width && Math.abs(depth - streamDistance.depth) <= 1;
}

function getNeighborCoords(x, y) {
  return [
    { x: clamp(x - 1, 0, WORLD_WIDTH - 1), y },
    { x: clamp(x + 1, 0, WORLD_WIDTH - 1), y },
    { x, y: clamp(y - 1, 0, WORLD_HEIGHT - 1) },
    { x, y: clamp(y + 1, 0, WORLD_HEIGHT - 1) },
  ].filter((coord, index, list) => list.findIndex((item) => item.x === coord.x && item.y === coord.y) === index);
}

function inBounds(x, y, bounds) {
  return x >= bounds.minX && x <= bounds.maxX && y >= bounds.minY && y <= bounds.maxY;
}

function coordKey(x, y) {
  return `${x},${y}`;
}

function randomInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function deterministicNoise(x, y, depth) {
  const seed = Math.sin((x + 1) * 12.9898 + (y + 1) * 78.233 + (depth + 1) * 37.719);
  return seed - Math.floor(seed);
}
