function createChip(labelText, valueText = "") {
  const chip = document.createElement("div");
  chip.className = "hud-chip";

  const label = document.createElement("span");
  label.className = "hud-chip-label";
  label.textContent = labelText;

  const value = document.createElement("span");
  value.className = "hud-chip-value";
  value.textContent = valueText;

  chip.append(label, value);

  return { chip, value };
}

function setDangerLevel(element, level) {
  if (!level || level === "none") {
    delete element.dataset.danger;
    return;
  }
  element.dataset.danger = level;
}

export function createHud({ mount, onToggleCamera }) {
  const hud = document.createElement("section");
  hud.className = "hud ui-layer";
  hud.setAttribute("aria-label", "Game HUD");

  const left = document.createElement("div");
  left.className = "hud-cluster hud-left";
  const center = document.createElement("div");
  center.className = "hud-cluster hud-center";
  const right = document.createElement("div");
  right.className = "hud-cluster hud-right";

  const { chip: healthChip, value: healthValue } = createChip("Fortitude", "5");
  const { chip: ammoChip, value: ammoValue } = createChip("Snowballs", "0");
  const { chip: cameraChip, value: cameraValue } = createChip("Lookout", "Trail Overlook");
  const { chip: scoreChip, value: scoreValue } = createChip("Bounty", "0");

  const cameraButton = document.createElement("button");
  cameraButton.className = "hud-button";
  cameraButton.type = "button";
  cameraButton.innerHTML = `Switch View <span aria-hidden="true">C</span>`;
  cameraButton.addEventListener("click", () => onToggleCamera?.());

  left.append(healthChip, ammoChip);
  center.append(cameraChip, cameraButton);
  right.append(scoreChip);

  const legendStrip = document.createElement("div");
  legendStrip.className = "hud-strip";
  legendStrip.innerHTML = `
    <div class="legend-chip"><span class="legend-key">WASD</span><span class="legend-copy">Move</span></div>
    <div class="legend-chip"><span class="legend-key">Arrows</span><span class="legend-copy">Aim View</span></div>
    <div class="legend-chip"><span class="legend-key">Space</span><span class="legend-copy">Throw</span></div>
    <div class="legend-chip"><span class="legend-key">C</span><span class="legend-copy">Switch View</span></div>
    <div class="legend-chip"><span class="legend-key">R</span><span class="legend-copy">Restart</span></div>
  `;

  const status = document.createElement("div");
  status.className = "status-banner";
  status.setAttribute("aria-live", "polite");

  hud.append(left, center, right, legendStrip, status);
  mount.appendChild(hud);

  return {
    setState({ health, ammo, score, cameraMode, statusText, dangerLevel }) {
      if (health != null) {
        healthValue.textContent = String(health);
      }
      if (ammo != null) {
        ammoValue.textContent = String(ammo);
      }
      if (score != null) {
        scoreValue.textContent = String(score);
      }
      if (cameraMode != null) {
        cameraValue.textContent = cameraMode === "first-person" ? "Snowman Eyes" : "Trail Overlook";
      }
      if (statusText != null) {
        status.textContent = statusText;
      }

      const ammoDanger = ammo != null && ammo <= 3 ? (ammo <= 1 ? "high" : "medium") : "none";
      setDangerLevel(healthChip, dangerLevel === "high" ? "high" : dangerLevel === "medium" ? "medium" : "none");
      setDangerLevel(ammoChip, ammoDanger);
      setDangerLevel(status, dangerLevel === "high" ? "high" : "none");
    }
  };
}
