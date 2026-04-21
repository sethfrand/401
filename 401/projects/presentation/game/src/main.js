import "./styles.css";

import { Game } from "./game/Game.js";
import { createHud } from "./ui/hud.js";
import { createStartOverlay } from "./ui/overlay.js";

const mount = document.querySelector("#game-stage");

const hud = createHud({
  mount,
  onToggleCamera: () => {
    game.toggleCameraMode();
  }
});

const game = new Game({ mount, hud });

createStartOverlay({
  mount,
  onStart({ hasHat }) {
    game.start({ hasHat });
  }
});
