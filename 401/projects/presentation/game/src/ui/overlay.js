export function createStartOverlay({ mount, onStart }) {
  const layer = document.createElement("div");
  layer.className = "ui-layer";

  const titleBadge = document.createElement("div");
  titleBadge.className = "title-badge";
  titleBadge.innerHTML = "<strong>Snowman Vs Trolls</strong><span>Frozen Frontier Alert</span>";

  const overlay = document.createElement("section");
  overlay.className = "start-overlay";
  overlay.setAttribute("aria-label", "Start game options");

  overlay.innerHTML = `
    <div class="start-card">
      <div class="start-eyebrow">Frozen Frontier Alert</div>
      <div>
        <h1 class="start-title">Snowman<br />Vs Trolls</h1>
        <p class="start-copy">
          Hold the frontier, gather fresh powder, and knock down raiders before the bricks start flying.
        </p>
      </div>
      <div class="start-panel-grid">
        <div class="option-group">
          <div class="option-hint">Trail Hat</div>
          <div class="option-row" role="radiogroup" aria-label="Trail hat choice">
            <label class="option-pill">
              <input type="radio" name="hat-choice" value="hat-on" checked />
              <span>Hat On</span>
            </label>
            <label class="option-pill">
              <input type="radio" name="hat-choice" value="hat-off" />
              <span>Bare Frost</span>
            </label>
          </div>
          <div class="option-support">A frontier silhouette or the clean snowman look.</div>
        </div>
        <div class="note-card">
          <div class="start-note">Lookout</div>
          <div class="camera-note">Switch between snowman-eyes and aerial lookout at any time.</div>
        </div>
      </div>
      <div class="controls-grid" aria-label="Controls">
        <div class="legend-chip"><span class="legend-key">WASD</span><span class="legend-copy">Move</span></div>
        <div class="legend-chip"><span class="legend-key">Arrows</span><span class="legend-copy">Aim View</span></div>
        <div class="legend-chip"><span class="legend-key">Space</span><span class="legend-copy">Throw</span></div>
        <div class="legend-chip"><span class="legend-key">C</span><span class="legend-copy">Switch View</span></div>
        <div class="legend-chip"><span class="legend-key">R</span><span class="legend-copy">Restart</span></div>
      </div>
      <button type="button" class="start-button">Ride Into The Storm</button>
    </div>
  `;

  layer.append(titleBadge, overlay);
  mount.appendChild(layer);

  const startButton = overlay.querySelector(".start-button");
  const hatInputs = [...overlay.querySelectorAll('input[name="hat-choice"]')];

  startButton.addEventListener("click", () => {
    onStart?.({ hasHat: getSelectedHat() });
    hide();
  });

  function getSelectedHat() {
    return hatInputs.find((input) => input.checked)?.value !== "hat-off";
  }

  function hide() {
    overlay.classList.add("is-hidden");
  }

  function show() {
    overlay.classList.remove("is-hidden");
  }

  return {
    getSelectedHat,
    hide,
    show,
    focusPrimaryAction() {
      startButton.focus();
    }
  };
}
