/* Shard Runner (MVP)
 * - Single canvas, vanilla JS, no deps
 * - Implements rules from MVP-spec.md
 */

(() => {
  "use strict";

  const canvas = document.getElementById("game");
  const ctx = canvas.getContext("2d", { alpha: false });

  const LOGICAL_W = 960;
  const LOGICAL_H = 540;

  function fitCanvasToDpr() {
    const dpr = Math.max(1, Math.min(3, window.devicePixelRatio || 1));
    canvas.width = Math.floor(LOGICAL_W * dpr);
    canvas.height = Math.floor(LOGICAL_H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = true;
  }

  fitCanvasToDpr();
  window.addEventListener("resize", () => {
    // Canvas CSS scales on small screens; keep the internal resolution crisp.
    fitCanvasToDpr();
  });

  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function len2(x, y) { return x * x + y * y; }
  function len(x, y) { return Math.sqrt(x * x + y * y); }
  function norm(x, y) {
    const l = Math.sqrt(x * x + y * y) || 1;
    return [x / l, y / l];
  }
  function rand(min, max) { return min + Math.random() * (max - min); }

  function circleOverlap(a, b) {
    const dx = a.x - b.x;
    const dy = a.y - b.y;
    const rr = a.r + b.r;
    return (dx * dx + dy * dy) <= rr * rr;
  }

  const Colors = {
    bg0: "#07121f",
    bg1: "#091a2b",
    grid: "rgba(255,255,255,0.06)",
    ink: "rgba(236,245,255,0.96)",
    muted: "rgba(236,245,255,0.65)",
    accent: "#67e8f9",
    accent2: "#fb7185",
    shard: "#a7f3d0",
    drifter: "#60a5fa",
    dasher: "#f97316",
    hurt: "#fb7185",
    ok: "#34d399",
  };

  const Keys = new Set();
  let lastSpaceToggleAt = 0;

  window.addEventListener("keydown", (e) => {
    if (e.code === "Space") e.preventDefault();
    Keys.add(e.code);
    if (e.code === "Enter") onEnter();
    if (e.code === "Space") onSpace();
  });
  window.addEventListener("keyup", (e) => {
    Keys.delete(e.code);
  });

  function isDown(...codes) {
    for (const c of codes) if (Keys.has(c)) return true;
    return false;
  }

  const State = {
    mode: "title", // title | running | paused | end
    result: null, // "WIN" | "LOSE"
    startedAt: 0,
    now: 0,
    timeLeft: 60,
    shardsCollected: 0,
    score: 0,
    particles: [],
    shardSpawnQueue: [], // list of timestamps
    rampsApplied: { d20: false, d40: false, k30: false },
  };

  const Player = {
    x: LOGICAL_W * 0.5,
    y: LOGICAL_H * 0.5,
    r: 12,
    hearts: 3,
    invulnUntil: 0,
    dampenUntil: 0,
    kbvx: 0,
    kbvy: 0,
    faceX: 1,
    faceY: 0,
  };

  const Shards = [];
  const Hazards = []; // each: {type, x,y,r, vx,vy, ...}

  function resetGame() {
    State.mode = "running";
    State.result = null;
    State.startedAt = performance.now() / 1000;
    State.now = State.startedAt;
    State.timeLeft = 60;
    State.shardsCollected = 0;
    State.score = 0;
    State.particles.length = 0;
    State.shardSpawnQueue.length = 0;
    State.rampsApplied = { d20: false, d40: false, k30: false };

    Player.x = LOGICAL_W * 0.5;
    Player.y = LOGICAL_H * 0.5;
    Player.hearts = 3;
    Player.invulnUntil = 0;
    Player.dampenUntil = 0;
    Player.kbvx = 0;
    Player.kbvy = 0;
    Player.faceX = 1;
    Player.faceY = 0;

    Shards.length = 0;
    Hazards.length = 0;

    // Hazards initial counts: 2 drifters, 1 dasher.
    for (let i = 0; i < 2; i++) Hazards.push(makeDrifter(spawnAwayFromPlayer(140)));
    Hazards.push(makeDasher(spawnAwayFromPlayer(160)));

    // Exactly 3 shards present.
    for (let i = 0; i < 3; i++) Shards.push(makeShard(spawnShardPos()));
  }

  function onEnter() {
    if (State.mode === "title") resetGame();
    else if (State.mode === "end") resetGame();
  }

  function onSpace() {
    const t = performance.now();
    if (t - lastSpaceToggleAt < 160) return;
    lastSpaceToggleAt = t;

    if (State.mode === "running") State.mode = "paused";
    else if (State.mode === "paused") State.mode = "running";
  }

  function endGame(result) {
    State.mode = "end";
    State.result = result;
    // If we lose by timeout, spec wants 0 time remaining shown.
    if (result === "LOSE") State.timeLeft = 0;
  }

  function makeShard(p) {
    return {
      x: p.x,
      y: p.y,
      r: 10,
      tw: rand(0, Math.PI * 2),
    };
  }

  function makeDrifter(p) {
    const a = rand(0, Math.PI * 2);
    const sp = rand(90, 115);
    return {
      type: "drifter",
      x: p.x,
      y: p.y,
      r: 14,
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp,
      turnIn: rand(0.9, 1.8),
    };
  }

  function makeDasher(p) {
    const a = rand(0, Math.PI * 2);
    const sp = rand(70, 95);
    return {
      type: "dasher",
      x: p.x,
      y: p.y,
      r: 15,
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp,
      dashEvery: 2.5,
      dashFor: 0.35,
      dashTimer: rand(0.4, 1.4),
      dashing: false,
      dashRemain: 0,
      dashDx: 1,
      dashDy: 0,
    };
  }

  function spawnAwayFromPlayer(minDist) {
    const margin = 26;
    for (let i = 0; i < 60; i++) {
      const x = rand(margin, LOGICAL_W - margin);
      const y = rand(margin, LOGICAL_H - margin);
      if (len2(x - Player.x, y - Player.y) >= minDist * minDist) return { x, y };
    }
    return { x: margin, y: margin };
  }

  function spawnShardPos() {
    // Spec: must be at least 80px from player.
    const margin = 20;
    const minDist = 80;
    for (let i = 0; i < 80; i++) {
      const x = rand(margin, LOGICAL_W - margin);
      const y = rand(margin, LOGICAL_H - margin);
      if (len2(x - Player.x, y - Player.y) >= minDist * minDist) return { x, y };
    }
    return spawnAwayFromPlayer(minDist);
  }

  function enqueueShardSpawn(atSeconds) {
    State.shardSpawnQueue.push(atSeconds);
    State.shardSpawnQueue.sort((a, b) => a - b);
  }

  function emitPop(x, y, color) {
    State.particles.push({
      kind: "pop",
      x, y,
      t: 0,
      life: 0.22,
      color,
    });
  }

  function emitStreak(x, y, dx, dy, color) {
    State.particles.push({
      kind: "streak",
      x, y,
      dx, dy,
      t: 0,
      life: 0.20,
      color,
    });
  }

  function update(dt) {
    if (State.mode !== "running") return;

    State.now += dt;
    const elapsed = State.now - State.startedAt;
    State.timeLeft = clamp(60 - elapsed, 0, 60);

    // Apply fixed-time ramps.
    if (!State.rampsApplied.d20 && elapsed >= 20) {
      State.rampsApplied.d20 = true;
      Hazards.push(makeDrifter(spawnAwayFromPlayer(150)));
      emitPop(LOGICAL_W * 0.5, 40, Colors.drifter);
    }
    if (!State.rampsApplied.k30 && elapsed >= 30) {
      State.rampsApplied.k30 = true;
      Hazards.push(makeDasher(spawnAwayFromPlayer(170)));
      emitPop(LOGICAL_W * 0.5, 40, Colors.dasher);
    }
    if (!State.rampsApplied.d40 && elapsed >= 40) {
      State.rampsApplied.d40 = true;
      Hazards.push(makeDrifter(spawnAwayFromPlayer(150)));
      emitPop(LOGICAL_W * 0.5, 40, Colors.drifter);
    }

    // Spawn queued shards to keep exactly 3 present.
    while (Shards.length < 3 && State.shardSpawnQueue.length > 0 && State.shardSpawnQueue[0] <= State.now) {
      State.shardSpawnQueue.shift();
      Shards.push(makeShard(spawnShardPos()));
    }

    // Player movement.
    let dx = 0, dy = 0;
    if (isDown("KeyW", "ArrowUp")) dy -= 1;
    if (isDown("KeyS", "ArrowDown")) dy += 1;
    if (isDown("KeyA", "ArrowLeft")) dx -= 1;
    if (isDown("KeyD", "ArrowRight")) dx += 1;
    if (dx !== 0 || dy !== 0) {
      const [nx, ny] = norm(dx, dy);
      dx = nx; dy = ny;
      Player.faceX = dx;
      Player.faceY = dy;
    }

    const baseSpeed = 220;
    const damp = (State.now < Player.dampenUntil) ? 0.45 : 1.0;
    const vx = dx * baseSpeed * damp;
    const vy = dy * baseSpeed * damp;

    // Knockback decays quickly so it "hits" but doesn't take over.
    const kbDecay = Math.pow(0.001, dt); // ~1e-3 per second
    Player.kbvx *= kbDecay;
    Player.kbvy *= kbDecay;

    Player.x += (vx + Player.kbvx) * dt;
    Player.y += (vy + Player.kbvy) * dt;

    // Keep within bounds.
    Player.x = clamp(Player.x, Player.r, LOGICAL_W - Player.r);
    Player.y = clamp(Player.y, Player.r, LOGICAL_H - Player.r);

    // Update hazards.
    for (const h of Hazards) {
      if (h.type === "drifter") updateDrifter(h, dt);
      else updateDasher(h, dt);
      keepHazardInBounds(h);
    }

    // Collisions: shards.
    for (let i = Shards.length - 1; i >= 0; i--) {
      const s = Shards[i];
      if (circleOverlap(Player, s)) {
        Shards.splice(i, 1);
        State.shardsCollected += 1;
        State.score += 10;
        emitPop(s.x, s.y, Colors.shard);
        enqueueShardSpawn(State.now + 0.25);
      }
    }

    // Win check.
    if (State.shardsCollected >= 25) {
      endGame("WIN");
      return;
    }

    // Lose check: time or health.
    if (State.timeLeft <= 0) {
      endGame("LOSE");
      return;
    }

    // Collisions: hazards -> hit with invuln.
    if (State.now >= Player.invulnUntil) {
      const p = { x: Player.x, y: Player.y, r: Player.r };
      for (const h of Hazards) {
        if (circleOverlap(p, h)) {
          applyHit(h);
          break;
        }
      }
    }

    // Particles.
    for (let i = State.particles.length - 1; i >= 0; i--) {
      const pa = State.particles[i];
      pa.t += dt;
      if (pa.t >= pa.life) State.particles.splice(i, 1);
    }
  }

  function updateDrifter(h, dt) {
    h.turnIn -= dt;
    if (h.turnIn <= 0) {
      h.turnIn = rand(0.9, 1.8);
      const a = Math.atan2(h.vy, h.vx) + rand(-Math.PI * 0.65, Math.PI * 0.65);
      const sp = rand(90, 115);
      h.vx = Math.cos(a) * sp;
      h.vy = Math.sin(a) * sp;
    }

    h.x += h.vx * dt;
    h.y += h.vy * dt;
  }

  function updateDasher(h, dt) {
    if (h.dashing) {
      h.dashRemain -= dt;
      h.vx = h.dashDx * 380;
      h.vy = h.dashDy * 380;
      h.x += h.vx * dt;
      h.y += h.vy * dt;
      emitStreak(h.x, h.y, -h.dashDx, -h.dashDy, "rgba(249,115,22,0.35)");
      if (h.dashRemain <= 0) {
        h.dashing = false;
        // Coast after dash.
        h.vx = h.dashDx * 140;
        h.vy = h.dashDy * 140;
        h.dashTimer = h.dashEvery;
      }
      return;
    }

    h.dashTimer -= dt;
    if (h.dashTimer <= 0) {
      h.dashing = true;
      h.dashRemain = h.dashFor;
      const toPx = Player.x - h.x;
      const toPy = Player.y - h.y;
      const [nx, ny] = norm(toPx, toPy);
      const baseA = Math.atan2(ny, nx);
      const a = baseA + rand(-0.35, 0.35);
      h.dashDx = Math.cos(a);
      h.dashDy = Math.sin(a);
      emitPop(h.x, h.y, Colors.dasher);
    }

    // Coast with mild damping.
    h.x += h.vx * dt;
    h.y += h.vy * dt;
    h.vx *= Math.pow(0.18, dt);
    h.vy *= Math.pow(0.18, dt);
    // Keep it moving a bit.
    const sp = len(h.vx, h.vy);
    if (sp < 40) {
      const [nx, ny] = norm(h.vx || rand(-1, 1), h.vy || rand(-1, 1));
      h.vx = nx * 70;
      h.vy = ny * 70;
    }
  }

  function keepHazardInBounds(h) {
    // Bounce off walls, with slight energy loss so movement feels organic.
    const loss = 0.92;
    if (h.x < h.r) { h.x = h.r; h.vx = Math.abs(h.vx) * loss; }
    if (h.x > LOGICAL_W - h.r) { h.x = LOGICAL_W - h.r; h.vx = -Math.abs(h.vx) * loss; }
    if (h.y < h.r) { h.y = h.r; h.vy = Math.abs(h.vy) * loss; }
    if (h.y > LOGICAL_H - h.r) { h.y = LOGICAL_H - h.r; h.vy = -Math.abs(h.vy) * loss; }
  }

  function applyHit(h) {
    Player.hearts -= 1;
    Player.invulnUntil = State.now + 0.75;
    Player.dampenUntil = State.now + 0.25;

    const awayX = Player.x - h.x;
    const awayY = Player.y - h.y;
    const [nx, ny] = norm(awayX, awayY);
    Player.kbvx = nx * 520;
    Player.kbvy = ny * 520;

    emitPop(Player.x, Player.y, Colors.hurt);

    if (Player.hearts <= 0) endGame("LOSE");
  }

  function draw() {
    // Background.
    const g = ctx.createLinearGradient(0, 0, 0, LOGICAL_H);
    g.addColorStop(0, Colors.bg0);
    g.addColorStop(1, Colors.bg1);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

    drawGrid();

    // Arena border.
    ctx.strokeStyle = "rgba(255,255,255,0.10)";
    ctx.lineWidth = 2;
    ctx.strokeRect(10, 10, LOGICAL_W - 20, LOGICAL_H - 20);

    // Entities.
    if (State.mode !== "title") {
      for (const s of Shards) drawShard(s);
      for (const h of Hazards) drawHazard(h);
      drawPlayer();
      drawParticles();
      drawHud();
    }

    // Screens/overlays.
    if (State.mode === "title") drawTitle();
    if (State.mode === "paused") drawPause();
    if (State.mode === "end") drawEnd();
  }

  function drawGrid() {
    ctx.save();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = Colors.grid;
    ctx.lineWidth = 1;
    const step = 32;
    ctx.beginPath();
    for (let x = 0; x <= LOGICAL_W; x += step) {
      ctx.moveTo(x + 0.5, 0);
      ctx.lineTo(x + 0.5, LOGICAL_H);
    }
    for (let y = 0; y <= LOGICAL_H; y += step) {
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(LOGICAL_W, y + 0.5);
    }
    ctx.stroke();
    ctx.restore();
  }

  function drawPlayer() {
    const inv = State.now < Player.invulnUntil;
    const pulse = inv ? (0.55 + 0.45 * Math.sin(State.now * 30)) : 1;

    // Body.
    ctx.save();
    ctx.translate(Player.x, Player.y);
    ctx.fillStyle = inv ? `rgba(251,113,133,${0.55 + 0.25 * pulse})` : "rgba(232,245,255,0.92)";
    ctx.strokeStyle = "rgba(255,255,255,0.18)";
    ctx.lineWidth = 2;

    ctx.beginPath();
    ctx.arc(0, 0, Player.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Directional notch.
    const fx = Player.faceX, fy = Player.faceY;
    ctx.fillStyle = inv ? "rgba(0,0,0,0.35)" : "rgba(0,0,0,0.22)";
    ctx.beginPath();
    ctx.arc(fx * (Player.r * 0.55), fy * (Player.r * 0.55), 3.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  function drawShard(s) {
    s.tw += 0.06;
    const wob = 1 + 0.08 * Math.sin(s.tw);
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.scale(wob, wob);
    ctx.rotate(s.tw * 0.33);

    // Diamond shard.
    ctx.fillStyle = "rgba(167,243,208,0.90)";
    ctx.strokeStyle = "rgba(103,232,249,0.35)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -12);
    ctx.lineTo(10, 0);
    ctx.lineTo(0, 12);
    ctx.lineTo(-10, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.restore();
  }

  function drawHazard(h) {
    if (h.type === "drifter") {
      ctx.save();
      ctx.translate(h.x, h.y);
      ctx.fillStyle = "rgba(96,165,250,0.80)";
      ctx.strokeStyle = "rgba(255,255,255,0.14)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, h.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Small internal ring.
      ctx.strokeStyle = "rgba(103,232,249,0.20)";
      ctx.beginPath();
      ctx.arc(0, 0, h.r * 0.55, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      return;
    }

    // Dasher: triangle arrow-ish.
    const a = Math.atan2(h.vy, h.vx);
    ctx.save();
    ctx.translate(h.x, h.y);
    ctx.rotate(a);
    ctx.fillStyle = "rgba(249,115,22,0.82)";
    ctx.strokeStyle = "rgba(255,255,255,0.14)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(16, 0);
    ctx.lineTo(-10, -10);
    ctx.lineTo(-6, 0);
    ctx.lineTo(-10, 10);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  function drawParticles() {
    for (const p of State.particles) {
      const k = p.t / p.life;
      if (p.kind === "pop") {
        const r = 6 + 22 * k;
        const a = 1 - k;
        ctx.save();
        ctx.globalAlpha = a;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      } else {
        const a = (1 - k) * 0.9;
        const l = 10 + 26 * (1 - k);
        ctx.save();
        ctx.globalAlpha = a;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x + p.dx * l, p.y + p.dy * l);
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  function drawHud() {
    // Top-left block.
    ctx.save();
    ctx.font = "14px ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, Helvetica, Arial";
    ctx.fillStyle = Colors.ink;
    ctx.textBaseline = "top";

    // Hearts.
    const hx = 22, hy = 18;
    for (let i = 0; i < 3; i++) {
      const on = i < Player.hearts;
      drawHeart(hx + i * 20, hy + 6, on ? Colors.accent2 : "rgba(255,255,255,0.18)");
    }

    // Shards / quota.
    ctx.fillStyle = Colors.muted;
    ctx.fillText(`Shards: ${State.shardsCollected} / 25`, 22, 42);

    // Timer.
    const t = Math.max(0, State.timeLeft);
    const ss = Math.ceil(t);
    ctx.fillText(`Time: ${ss}s`, 22, 62);

    // Score.
    ctx.fillText(`Score: ${State.score}`, 22, 82);

    ctx.restore();
  }

  function drawHeart(x, y, color) {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = color;
    ctx.beginPath();
    // Simple heart shape.
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(-6, -6, -14, -1, 0, 12);
    ctx.bezierCurveTo(14, -1, 6, -6, 0, 0);
    ctx.fill();
    ctx.restore();
  }

  function drawTitle() {
    dimScreen(0.55);
    ctx.save();
    ctx.fillStyle = Colors.ink;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    ctx.font = "800 54px ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, Helvetica, Arial";
    ctx.fillText("Shard Runner", LOGICAL_W / 2, LOGICAL_H / 2 - 70);

    ctx.font = "16px ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, Helvetica, Arial";
    ctx.fillStyle = Colors.muted;
    ctx.fillText("Move: WASD / Arrows", LOGICAL_W / 2, LOGICAL_H / 2 - 20);
    ctx.fillText("Pause: Space", LOGICAL_W / 2, LOGICAL_H / 2 + 5);

    ctx.font = "700 18px ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, Helvetica, Arial";
    ctx.fillStyle = Colors.accent;
    ctx.fillText("Press Enter to Start", LOGICAL_W / 2, LOGICAL_H / 2 + 52);
    ctx.restore();
  }

  function drawPause() {
    dimScreen(0.35);
    ctx.save();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "800 40px ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, Helvetica, Arial";
    ctx.fillStyle = Colors.ink;
    ctx.fillText("Paused", LOGICAL_W / 2, LOGICAL_H / 2 - 8);
    ctx.font = "16px ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, Helvetica, Arial";
    ctx.fillStyle = Colors.muted;
    ctx.fillText("Press Space", LOGICAL_W / 2, LOGICAL_H / 2 + 28);
    ctx.restore();
  }

  function drawEnd() {
    dimScreen(0.50);
    ctx.save();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    const win = State.result === "WIN";
    ctx.font = "900 54px ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, Helvetica, Arial";
    ctx.fillStyle = win ? Colors.ok : Colors.hurt;
    ctx.fillText(State.result || "", LOGICAL_W / 2, LOGICAL_H / 2 - 90);

    ctx.font = "16px ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, Helvetica, Arial";
    ctx.fillStyle = Colors.ink;
    ctx.fillText(`Shards: ${State.shardsCollected} / 25`, LOGICAL_W / 2, LOGICAL_H / 2 - 40);
    const shownTime = win ? Math.max(0, State.timeLeft) : 0;
    ctx.fillText(`Time remaining: ${Math.ceil(shownTime)}s`, LOGICAL_W / 2, LOGICAL_H / 2 - 14);
    ctx.fillText(`Final score: ${State.score}`, LOGICAL_W / 2, LOGICAL_H / 2 + 12);

    ctx.font = "700 18px ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, Helvetica, Arial";
    ctx.fillStyle = Colors.accent;
    ctx.fillText("Press Enter to Restart", LOGICAL_W / 2, LOGICAL_H / 2 + 58);

    ctx.restore();
  }

  function dimScreen(alpha) {
    ctx.save();
    ctx.fillStyle = `rgba(0,0,0,${alpha})`;
    ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);
    ctx.restore();
  }

  let lastT = performance.now();
  function frame(tms) {
    const t = tms / 1000;
    let dt = (tms - lastT) / 1000;
    lastT = tms;

    // Keep dt sane.
    dt = clamp(dt, 0, 1 / 20);

    // Keep State.now advancing even on title/end so animations can pulse.
    if (State.mode === "title") {
      State.now = t;
    }
    if (State.mode === "end") {
      State.now = t;
    }

    update(dt);
    draw();
    requestAnimationFrame(frame);
  }

  // Start on title screen.
  State.mode = "title";
  State.now = performance.now() / 1000;
  requestAnimationFrame(frame);
})();
