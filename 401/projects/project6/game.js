const WORLD_WIDTH = 18;
const WORLD_HEIGHT = 12;
const DEPTH_LAYERS = 18;
const MAX_MARKERS = 3;
const SCAN_HISTORY_LIMIT = 20;
const FOCUS_DURATION_MS = 700;

const TERRAIN_TYPES = [
  {
    id: "compact",
    name: "Compact soil",
    attenuation: 0.7,
    noise: 0.12,
    tint: [140, 103, 64],
  },
  {
    id: "rocky",
    name: "Rocky ground",
    attenuation: 0.9,
    noise: 0.22,
    tint: [105, 95, 88],
  },
  {
    id: "wet",
    name: "Wet ground",
    attenuation: 0.84,
    noise: 0.15,
    tint: [82, 101, 95],
  },
  {
    id: "sandy",
    name: "Sandy ground",
    attenuation: 0.58,
    noise: 0.1,
    tint: [204, 176, 122],
  },
];

const state = {
  terrain: [],
  terrainLookup: new Map(),
  cart: { x: 1, y: 1 },
  target: null,
  caves: [],
  stream: null,
  markers: [],
  markersLeft: MAX_MARKERS,
  path: [],
  history: [],
  currentScan: null,
  status: "Survey ready. Look for a compact repeatable echo.",
  liveText: "Scan for tight, repeatable signals.",
  detailText: "Compact objects stay narrow across repeated passes. Streams and caves spread wider.",
  paused: false,
  focusUntil: 0,
  gameOver: false,
  moveInterval: null,
  heldDirection: null,
};

const elements = {};
const reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");

document.addEventListener("DOMContentLoaded", () => {
  bindElements();
  bindEvents();
  startNewRun();
});

function bindElements() {
  elements.appShell = document.querySelector(".app-shell");
  elements.mapGrid = document.getElementById("map-grid");
  elements.modeLabel = document.getElementById("mode-label");
  elements.markerCount = document.getElementById("marker-count");
  elements.positionLabel = document.getElementById("position-label");
  elements.statusLine = document.getElementById("status-line");
  elements.radarSummary = document.getElementById("radar-summary");
  elements.radarDetail = document.getElementById("radar-detail");
  elements.liveRegion = document.getElementById("live-region");
  elements.scanButton = document.getElementById("scan-button");
  elements.markButton = document.getElementById("mark-button");
  elements.pauseButton = document.getElementById("pause-button");
  elements.resetButton = document.getElementById("reset-button");
  elements.radarCanvas = document.getElementById("radar-canvas");
  elements.touchControls = document.querySelector(".touch-controls");
  elements.radarContext = elements.radarCanvas.getContext("2d");
}

function bindEvents() {
  document.addEventListener("keydown", handleKeyDown);
  document.addEventListener("keyup", handleKeyUp);

  elements.scanButton.addEventListener("click", () => runFocusScan());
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
  state.terrain = generateTerrain();
  state.terrainLookup = new Map(state.terrain.map((cell) => [coordKey(cell.x, cell.y), cell]));
  state.caves = generateCaves();
  state.stream = generateStream();
  state.target = generateTarget();
  state.cart = { x: Math.floor(WORLD_WIDTH / 2), y: Math.floor(WORLD_HEIGHT / 2) };
  state.markers = [];
  state.markersLeft = MAX_MARKERS;
  state.path = [coordKey(state.cart.x, state.cart.y)];
  state.history = [];
  state.paused = false;
  state.focusUntil = 0;
  state.gameOver = false;
  state.status = "Survey ready. Look for a compact repeatable echo.";
  updateStatus(
    "Survey ready. Look for a compact repeatable echo.",
    "Compact objects stay narrow across repeated passes. Streams and caves spread wider.",
    false
  );
  pushCurrentScan({ focused: false, preserveStatus: true });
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
      cells.push({
        x,
        y,
        terrain: bestSeed.terrain,
        transition: false,
      });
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
    if (distanceToStream(candidate.x, candidate.y).distance <= state.stream.width + 1.3) {
      continue;
    }
    return candidate;
  }

  return {
    x: Math.floor(WORLD_WIDTH / 2),
    y: Math.floor(WORLD_HEIGHT / 2),
    depth: 10,
  };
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
  let center = horizontal
    ? randomInt(2, WORLD_HEIGHT - 3)
    : randomInt(2, WORLD_WIDTH - 3);
  let depth = randomInt(4, 9);

  const length = horizontal ? WORLD_WIDTH : WORLD_HEIGHT;
  for (let index = 0; index < length; index += 1) {
    center += randomInt(-1, 1);
    depth += randomInt(-1, 1);
    center = clamp(center, 1, horizontal ? WORLD_HEIGHT - 2 : WORLD_WIDTH - 2);
    depth = clamp(depth, 3, 10);
    centers.push({ center, depth });
  }

  return {
    horizontal,
    width: 1.2 + Math.random() * 0.8,
    centers,
  };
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
  const key = coordKey(next.x, next.y);
  state.path = [...state.path, key].slice(reducedMotionQuery.matches ? -6 : -10);
  pushCurrentScan({ focused: false });
  render();
}

function runFocusScan() {
  if (state.paused || state.gameOver || Date.now() < state.focusUntil) {
    return;
  }

  stopHeldMovement();
  state.focusUntil = Date.now() + FOCUS_DURATION_MS;
  state.status = "Focused scan running.";
  updateStatus("Focused scan running.", "Signal contrast boosted for the current cell.", true);
  pushCurrentScan({ focused: true, preserveStatus: true });
  render();

  window.setTimeout(() => {
    if (Date.now() >= state.focusUntil && !state.gameOver) {
      const latest = state.currentScan;
      if (latest) {
        updateStatus(latest.summary, latest.detail, false);
      }
      render();
    }
  }, FOCUS_DURATION_MS + 20);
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
    pushCurrentScan({ focused: true, preserveStatus: true });
    updateStatus(
      "Object confirmed. Tight repeatable echo matched the target.",
      `Target depth confirmed at layer ${state.target.depth}.`,
      true
    );
    render();
    return;
  }

  state.markersLeft -= 1;
  const latest = state.currentScan ?? buildScan(state.cart.x, state.cart.y, false);
  const reason = falsePositiveReason(latest);
  if (state.markersLeft <= 0) {
    state.gameOver = true;
    updateStatus(
      `Survey failed. ${reason}`,
      "All three markers were used before the metal object was confirmed.",
      true
    );
  } else {
    updateStatus(
      `False flag. ${reason}`,
      `${state.markersLeft} markers remaining. Compare repeatability before marking again.`,
      true
    );
  }
  render();
}

function togglePause() {
  stopHeldMovement();
  state.paused = !state.paused;
  updateStatus(state.paused ? "Paused." : state.currentScan?.summary ?? "Resumed.", state.currentScan?.detail ?? "", true);
  render();
}

function pushCurrentScan({ focused, preserveStatus = false }) {
  const scan = buildScan(state.cart.x, state.cart.y, focused);
  state.currentScan = scan;
  state.history = [...state.history, scan].slice(-SCAN_HISTORY_LIMIT);
  if (!preserveStatus) {
    updateStatus(scan.summary, scan.detail, false);
  }
}

function buildScan(x, y, focused) {
  const terrainCell = state.terrainLookup.get(coordKey(x, y));
  const terrain = terrainCell?.terrain ?? TERRAIN_TYPES[0];
  const profile = Array.from({ length: DEPTH_LAYERS }, (_, depth) => ({
    baseline: clamp(
      0.12 +
        depth / DEPTH_LAYERS * terrain.attenuation * 0.46 +
        deterministicNoise(x, y, depth) * terrain.noise,
      0,
      1
    ),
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
    for (let depth = 2; depth < DEPTH_LAYERS - 4; depth += 1) {
      const band = 0.16 + Math.sin((depth + x + y) * 0.65) * 0.05;
      profile[depth].transition += Math.max(0, band);
      scores.transition += band;
    }
  }

  const targetDx = x - state.target.x;
  const targetDy = y - state.target.y;
  const targetDistance = Math.sqrt(targetDx * targetDx + targetDy * targetDy);
  if (targetDistance <= 1.8) {
    const boost = focused ? 1.22 : 1;
    for (let depth = 0; depth < DEPTH_LAYERS; depth += 1) {
      const falloff = Math.exp(-((depth - state.target.depth) ** 2) / 1.3);
      const footprint = Math.max(0, 1.2 - targetDistance * 0.65);
      const strength = 0.96 * falloff * footprint * boost;
      profile[depth].target += strength;
      scores.target += strength;
    }
  }

  for (const cave of state.caves) {
    const horizontal = ((x - cave.x) ** 2) / (cave.rx ** 2) + ((y - cave.y) ** 2) / (cave.ry ** 2);
    if (horizontal <= 1.35) {
      const footprint = Math.max(0.18, 1.2 - horizontal * 0.7);
      const top = cave.depth - cave.rd;
      const bottom = cave.depth + cave.rd;
      for (let depth = 0; depth < DEPTH_LAYERS; depth += 1) {
        const edgeProximity = Math.max(
          Math.exp(-((depth - top) ** 2) / 1.6),
          Math.exp(-((depth - bottom) ** 2) / 1.6)
        );
        const inside = depth > top && depth < bottom ? footprint * 0.6 : 0;
        profile[depth].caveEdge += edgeProximity * footprint * 0.75;
        profile[depth].caveVoid += inside;
        scores.cave += edgeProximity * footprint + inside * 0.6;
      }
    }
  }

  const streamDistance = distanceToStream(x, y);
  if (streamDistance.distance <= state.stream.width + 0.8) {
    const span = Math.max(0.18, 1.15 - streamDistance.distance * 0.48);
    const bandDepth = streamDistance.depth;
    for (let depth = 0; depth < DEPTH_LAYERS; depth += 1) {
      const ribbon = Math.exp(-((depth - bandDepth) ** 2) / 1.8) * span * 0.72;
      const echo = Math.exp(-((depth - (bandDepth + 2)) ** 2) / 2.8) * span * 0.35;
      profile[depth].stream += ribbon + echo;
      scores.stream += ribbon + echo;
    }
  }

  const dominant = dominantSignal(scores);
  const summary = makeSummary(dominant, scores, terrain.name, focused);
  const detail = makeDetail(dominant, terrainCell?.transition ?? false, terrain.name);

  return {
    x,
    y,
    terrainId: terrain.id,
    terrainName: terrain.name,
    profile,
    dominant,
    focused,
    summary,
    detail,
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
  const entries = Object.entries(scores);
  entries.sort((a, b) => b[1] - a[1]);
  return entries[0][0];
}

function makeSummary(dominant, scores, terrainName, focused) {
  const prefix = focused ? "Focused scan: " : "";
  if (dominant === "target" && scores.target > 1.4) {
    return `${prefix}Tight repeatable echo at mid depth under ${terrainName.toLowerCase()}.`;
  }
  if (dominant === "cave" && scores.cave > 1.2) {
    return `${prefix}Broad hollow void from shallow to mid depth.`;
  }
  if (dominant === "stream" && scores.stream > 1.05) {
    return `${prefix}Wavering ribbon with repeated echoes below it.`;
  }
  if (dominant === "transition" && scores.transition > 0.72) {
    return `${prefix}Baseline shift across a terrain boundary.`;
  }
  return `${prefix}Diffuse background noise in ${terrainName.toLowerCase()}.`;
}

function makeDetail(dominant, isTransition, terrainName) {
  if (dominant === "target") {
    return "The hotspot stays narrow across neighboring passes. That is the metal clue.";
  }
  if (dominant === "cave") {
    return "The readout is too wide and hollow to be a compact metal object.";
  }
  if (dominant === "stream") {
    return "The signal stretches and repeats like a continuous underground band.";
  }
  if (isTransition) {
    return `Ground transition under ${terrainName.toLowerCase()} is shifting the baseline instead of forming a tight object.`;
  }
  return `${terrainName} is producing only weak unstable speckle.`;
}

function falsePositiveReason(scan) {
  if (scan.dominant === "stream") {
    return "The marked signal was a stream: it stayed ribbon-like across several passes.";
  }
  if (scan.dominant === "cave") {
    return "The marked signal was a cave: the void was broad with bright upper and lower edges.";
  }
  if (scan.dominant === "transition") {
    return "The marked signal came from a terrain boundary shifting the baseline.";
  }
  return "The marked cell only showed unstable background noise.";
}

function render() {
  document.body.classList.toggle("is-paused", state.paused);
  renderGrid();
  renderRadar();
  renderHud();
}

function renderGrid() {
  const markersByKey = new Map(state.markers.map((marker) => [coordKey(marker.x, marker.y), marker]));
  const pathSet = new Set(state.path);

  elements.mapGrid.innerHTML = "";

  for (const cell of state.terrain) {
    const div = document.createElement("button");
    div.type = "button";
    div.className = `cell terrain-${cell.terrain.id}`;
    div.dataset.x = String(cell.x);
    div.dataset.y = String(cell.y);
    div.setAttribute("role", "gridcell");
    div.setAttribute("aria-label", `${cell.terrain.name}, column ${cell.x + 1}, row ${cell.y + 1}`);
    div.addEventListener("click", () => handleCellClick(cell.x, cell.y));

    if (cell.transition) {
      div.classList.add("transition");
    }
    if (cell.x === state.cart.x && cell.y === state.cart.y) {
      div.classList.add("active", "cart");
      div.innerHTML += '<span class="cart-icon" aria-hidden="true">▣</span>';
    }
    if (pathSet.has(coordKey(cell.x, cell.y))) {
      div.classList.add("path");
    }

    const marker = markersByKey.get(coordKey(cell.x, cell.y));
    if (marker) {
      div.classList.add("marker");
      if (marker.correct) {
        div.classList.add("correct");
      }
      div.innerHTML += `<span class="marker-icon" aria-hidden="true">${marker.correct ? "◎" : "✕"}</span>`;
    }

    elements.mapGrid.appendChild(div);
  }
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

function renderRadar() {
  const ctx = elements.radarContext;
  const canvas = elements.radarCanvas;
  const width = canvas.width;
  const height = canvas.height;
  ctx.clearRect(0, 0, width, height);

  drawRadarBackdrop(ctx, width, height);

  const history = state.history;
  const columnWidth = width / Math.max(history.length, SCAN_HISTORY_LIMIT);
  const depthHeight = height / DEPTH_LAYERS;

  history.forEach((scan, index) => {
    const x = width - columnWidth * (history.length - index);
    const ageFactor = 0.4 + (index / Math.max(1, history.length - 1)) * 0.6;
    scan.profile.forEach((layer, depth) => {
      const y = depth * depthHeight;
      const color = colorForLayer(layer, scan.terrainId, ageFactor, scan.focused);
      ctx.fillStyle = color;
      ctx.fillRect(x, y, columnWidth + 1, depthHeight + 1);
    });
  });

  ctx.strokeStyle = "rgba(255,255,255,0.2)";
  ctx.lineWidth = 1;
  for (let depth = 1; depth < DEPTH_LAYERS; depth += 1) {
    const y = depth * depthHeight;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }

  const activeX = width - columnWidth;
  ctx.strokeStyle = "rgba(255, 238, 170, 0.8)";
  ctx.lineWidth = 2;
  ctx.strokeRect(activeX, 0, columnWidth, height);
}

function drawRadarBackdrop(ctx, width, height) {
  const gradient = ctx.createLinearGradient(0, 0, 0, height);
  gradient.addColorStop(0, "#3f352d");
  gradient.addColorStop(0.35, "#453a33");
  gradient.addColorStop(1, "#181b23");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);
}

function colorForLayer(layer, terrainId, ageFactor, focused) {
  const terrain = TERRAIN_TYPES.find((entry) => entry.id === terrainId) ?? TERRAIN_TYPES[0];
  let [r, g, b] = terrain.tint;
  const baseBoost = clamp(layer.baseline * 140, 20, 130);
  r = clamp(r + baseBoost, 0, 255);
  g = clamp(g + baseBoost * 0.75, 0, 255);
  b = clamp(b + baseBoost * 0.45, 0, 255);

  if (layer.transition > 0.12) {
    r += 95 * layer.transition;
    g += 75 * layer.transition;
    b += 30 * layer.transition;
  }
  if (layer.stream > 0.08) {
    r = r * (1 - layer.stream * 0.4) + 90 * layer.stream;
    g = g * (1 - layer.stream * 0.25) + 190 * layer.stream;
    b = b * (1 - layer.stream * 0.15) + 220 * layer.stream;
  }
  if (layer.target > 0.08) {
    r = r * (1 - layer.target * 0.3) + 255 * layer.target;
    g = g * (1 - layer.target * 0.4) + 227 * layer.target;
    b = b * (1 - layer.target * 0.55) + 202 * layer.target;
  }
  if (layer.caveEdge > 0.08) {
    r = r * (1 - layer.caveEdge * 0.3) + 205 * layer.caveEdge;
    g = g * (1 - layer.caveEdge * 0.2) + 220 * layer.caveEdge;
    b = b * (1 - layer.caveEdge * 0.15) + 224 * layer.caveEdge;
  }
  if (layer.caveVoid > 0.08) {
    r *= 1 - layer.caveVoid * 0.82;
    g *= 1 - layer.caveVoid * 0.82;
    b *= 1 - layer.caveVoid * 0.72;
  }

  const alpha = clamp(ageFactor * (focused ? 1 : 0.92), 0.35, 1);
  return `rgba(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)}, ${alpha})`;
}

function renderHud() {
  elements.markerCount.textContent = String(state.markersLeft);
  elements.positionLabel.textContent = `${state.cart.x + 1}, ${state.cart.y + 1}`;
  elements.modeLabel.textContent = state.gameOver
    ? "Result Locked"
    : state.paused
      ? "Paused"
      : Date.now() < state.focusUntil
        ? "Focused Scan"
        : "Exploring";
  elements.pauseButton.textContent = state.paused ? "Resume" : "Pause";
}

function updateStatus(summary, detail, announce) {
  if (!summary) {
    return;
  }
  state.liveText = summary;
  state.detailText = detail;
  elements.radarSummary.textContent = summary;
  elements.radarDetail.textContent = detail;
  elements.statusLine.textContent = state.gameOver
    ? `${summary} ${detail}`.trim()
    : summary;
  const liveMessage = `${summary} ${detail}`.trim();
  if (announce || elements.liveRegion.textContent !== liveMessage) {
    elements.liveRegion.textContent = liveMessage;
  }
}

function getNeighborCoords(x, y) {
  return [
    { x: clamp(x - 1, 0, WORLD_WIDTH - 1), y },
    { x: clamp(x + 1, 0, WORLD_WIDTH - 1), y },
    { x, y: clamp(y - 1, 0, WORLD_HEIGHT - 1) },
    { x, y: clamp(y + 1, 0, WORLD_HEIGHT - 1) },
  ].filter((coord, index, list) => list.findIndex((item) => item.x === coord.x && item.y === coord.y) === index);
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
