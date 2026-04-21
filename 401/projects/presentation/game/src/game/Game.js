import * as THREE from "three";

import {
  CAMERA_AERIAL_DISTANCE,
  CAMERA_AERIAL_HEIGHT,
  CAMERA_SMOOTHING,
  ENEMY_BRICK_WARNING_TIME,
  ENEMY_COUNT,
  LOOK_PITCH_SPEED,
  LOOK_YAW_SPEED,
  MAX_AMMO,
  MAX_HEALTH,
  MAX_PITCH,
  MIN_PITCH,
  PROJECTILE_COOLDOWN,
  PLAYER_SPEED,
  SCORE_PER_TROLL,
  WORLD_SIZE
} from "./constants.js";
import { createEnemyManager } from "./enemies.js";
import { createPlayer } from "./player.js";
import { createPickupManager } from "./pickups.js";
import { createProjectileManager } from "./projectiles.js";
import { createWorld } from "./world.js";

function createSnowDrift() {
  const geometry = new THREE.BufferGeometry();
  const count = 96;
  const positions = new Float32Array(count * 3);
  for (let index = 0; index < count; index += 1) {
    positions[index * 3] = (Math.random() - 0.5) * WORLD_SIZE;
    positions[index * 3 + 1] = Math.random() * 18 + 4;
    positions[index * 3 + 2] = (Math.random() - 0.5) * WORLD_SIZE;
  }
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  return new THREE.Points(
    geometry,
    new THREE.PointsMaterial({
      color: 0xf3f8fb,
      size: 0.48,
      opacity: 0.4,
      transparent: true,
      depthWrite: false
    })
  );
}

export class Game {
  constructor({ mount, hud }) {
    this.mount = mount;
    this.hud = hud;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x314657);
    this.scene.fog = new THREE.FogExp2(0x334758, 0.0105);

    this.clock = new THREE.Clock();
    this.camera = new THREE.PerspectiveCamera(63, 1, 0.1, 420);
    this.camera.position.set(0, 24, 36);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.mount.appendChild(this.renderer.domElement);

    this.input = new Set();
    this.cameraMode = "aerial";
    this.state = {
      health: MAX_HEALTH,
      ammo: MAX_AMMO,
      score: 0,
      statusText: "Choose your trail hat and ride into the storm."
    };

    this.player = null;
    this.pickups = null;
    this.projectiles = null;
    this.enemies = null;
    this.world = null;
    this.previewWorld = null;
    this.previewPlayer = null;
    this.currentRunOptions = { hasHat: true };
    this.fireCooldown = 0;
    this.isGameOver = false;
    this.brickWarningTimer = 0;
    this.recentHitTimer = 0;
    this.cameraTargetPosition = new THREE.Vector3(0, 28, 42);
    this.cameraLookTarget = new THREE.Vector3();
    this.lanternLights = [];
    this.windSnow = createSnowDrift();
    this.scene.add(this.windSnow);

    this.setupLights();
    this.createPreview();
    this.bindEvents();
    this.handleResize();
    this.render = this.render.bind(this);
    this.render();
  }

  setupLights() {
    this.hemi = new THREE.HemisphereLight(0x8aa0b7, 0x182028, 0.72);
    this.scene.add(this.hemi);

    this.moon = new THREE.DirectionalLight(0xc4d4e0, 1.25);
    this.moon.position.set(-34, 42, -18);
    this.moon.castShadow = true;
    this.moon.shadow.mapSize.set(2048, 2048);
    this.moon.shadow.camera.left = -90;
    this.moon.shadow.camera.right = 90;
    this.moon.shadow.camera.top = 90;
    this.moon.shadow.camera.bottom = -90;
    this.scene.add(this.moon);

    this.stageGlow = new THREE.PointLight(0xf0bf66, 0.8, 60, 2.3);
    this.stageGlow.position.set(0, 11, 0);
    this.scene.add(this.stageGlow);
  }

  bindEvents() {
    this.onKeyDown = (event) => {
      const key = event.key.toLowerCase();
      if (["arrowup", "arrowdown", "arrowleft", "arrowright", "w", "a", "s", "d", " ", "r"].includes(key)) {
        event.preventDefault();
      }
      if (key === "c") {
        this.toggleCameraMode();
        return;
      }
      if (key === "r") {
        this.restart();
        return;
      }
      this.input.add(key);
    };

    this.onKeyUp = (event) => {
      this.input.delete(event.key.toLowerCase());
    };

    this.onResize = () => this.handleResize();

    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", this.onKeyUp);
    window.addEventListener("resize", this.onResize);
  }

  createPreview() {
    this.previewWorld = createWorld(101);
    this.scene.add(this.previewWorld.group);
    this.previewPlayer = createPlayer({ hasHat: true });
    this.previewPlayer.setPosition(new THREE.Vector3(0, 0, 0));
    this.previewPlayer.setHealth(MAX_HEALTH);
    this.scene.add(this.previewPlayer.root);
    this.refreshLanternLights(this.previewWorld.lanterns);
  }

  clearPreview() {
    if (this.previewWorld) {
      this.scene.remove(this.previewWorld.group);
      this.previewWorld = null;
    }
    if (this.previewPlayer) {
      this.scene.remove(this.previewPlayer.root);
      this.previewPlayer = null;
    }
  }

  refreshLanternLights(positions = []) {
    for (const light of this.lanternLights) {
      this.scene.remove(light);
    }
    this.lanternLights = positions.map((position) => {
      const light = new THREE.PointLight(0xf0bf66, 0.7, 18, 2);
      light.position.copy(position);
      this.scene.add(light);
      return light;
    });
  }

  start({ hasHat }) {
    this.currentRunOptions = { hasHat };
    this.resetRun();
  }

  resetRun() {
    this.clearPreview();
    if (this.world) {
      this.scene.remove(this.world.group);
    }
    if (this.player) {
      this.scene.remove(this.player.root);
    }
    if (this.pickups) {
      this.pickups.dispose();
    }
    if (this.projectiles) {
      this.projectiles.dispose();
    }
    if (this.enemies) {
      this.enemies.dispose();
    }

    const seed = Math.floor(Math.random() * 1_000_000) + 1;
    this.world = createWorld(seed);
    this.scene.add(this.world.group);
    this.refreshLanternLights(this.world.lanterns);

    this.player = createPlayer({ hasHat: this.currentRunOptions.hasHat });
    this.player.setPosition(this.world.playerSpawn);
    this.player.setHealth(MAX_HEALTH);
    this.scene.add(this.player.root);

    this.projectiles = createProjectileManager({ scene: this.scene });
    this.pickups = createPickupManager({
      scene: this.scene,
      spawnPoints: this.world.pickupSpawns,
      playerPosition: this.player.position,
      onCollect: (amount) => {
        this.state.ammo = Math.min(MAX_AMMO, this.state.ammo + amount);
        this.state.statusText = `Fresh powder secured. Snowballs +${amount}.`;
      }
    });
    this.enemies = createEnemyManager({
      scene: this.scene,
      worldRadius: this.world.worldRadius,
      obstacles: this.world.obstacles,
      playerPosition: this.player.position,
      seed: seed + 97,
      onPlayerHit: (event) => this.applyDamage(event),
      onEnemyDefeated: () => {
        this.state.score += SCORE_PER_TROLL;
        this.state.statusText = "Brick raider dropped. Keep the lane clear.";
      },
      onBrickIncoming: () => {
        this.brickWarningTimer = ENEMY_BRICK_WARNING_TIME;
        if (!this.isGameOver && this.state.health > 0) {
          this.state.statusText = "Brick incoming. Move for cover.";
        }
      }
    });

    this.state = {
      health: MAX_HEALTH,
      ammo: MAX_AMMO,
      score: 0,
      statusText: `Frontier breached. ${ENEMY_COUNT} raiders are in the storm.`
    };
    this.cameraMode = "aerial";
    this.fireCooldown = 0;
    this.isGameOver = false;
    this.brickWarningTimer = 0;
    this.recentHitTimer = 0;
    this.player.setHealth(this.state.health);
    this.syncHud();
  }

  toggleCameraMode() {
    this.cameraMode = this.cameraMode === "aerial" ? "first-person" : "aerial";
    this.state.statusText =
      this.cameraMode === "first-person"
        ? "Snowman eyes on the trail."
        : "Trail overlook engaged.";
    this.syncHud();
  }

  restart() {
    if (!this.player) {
      return;
    }
    this.resetRun();
  }

  applyDamage(event) {
    if (this.isGameOver) {
      return;
    }
    const amount = typeof event === "number" ? event : event?.amount ?? 1;
    const source = typeof event === "object" ? event?.source : "melee";
    this.state.health = Math.max(0, this.state.health - amount);
    this.player?.setHealth(this.state.health);
    this.recentHitTimer = 0.7;
    if (this.state.health === 0) {
      this.isGameOver = true;
      this.state.statusText =
        source === "brick"
          ? "A brick shattered the line. Press R to ride back in on a fresh map."
          : "You lost the yard. Press R to ride back in on a fresh map.";
      return;
    }
    this.state.statusText =
      typeof event === "object" && event?.message ? event.message : "Move for cover. The raiders are closing.";
  }

  handleResize() {
    const width = this.mount.clientWidth || window.innerWidth;
    const height = this.mount.clientHeight || window.innerHeight;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
  }

  updateLook(delta) {
    if (!this.player) {
      return;
    }

    let yaw = this.player.yaw;
    let pitch = this.player.pitch;

    if (this.input.has("arrowleft")) {
      yaw += LOOK_YAW_SPEED * delta;
    }
    if (this.input.has("arrowright")) {
      yaw -= LOOK_YAW_SPEED * delta;
    }
    if (this.input.has("arrowup")) {
      pitch = THREE.MathUtils.clamp(pitch + LOOK_PITCH_SPEED * delta, MIN_PITCH, MAX_PITCH);
    }
    if (this.input.has("arrowdown")) {
      pitch = THREE.MathUtils.clamp(pitch - LOOK_PITCH_SPEED * delta, MIN_PITCH, MAX_PITCH);
    }

    this.player.setLookState(yaw, pitch);
  }

  updateMovement(delta) {
    if (!this.player || !this.world) {
      return;
    }

    const forward = this.player.getForwardVector();
    const right = new THREE.Vector3(forward.z, 0, -forward.x);
    const movement = new THREE.Vector3();

    if (this.input.has("w")) {
      movement.add(forward);
    }
    if (this.input.has("s")) {
      movement.addScaledVector(forward, -1);
    }
    if (this.input.has("d")) {
      movement.add(right);
    }
    if (this.input.has("a")) {
      movement.addScaledVector(right, -1);
    }

    if (movement.lengthSq() === 0) {
      return;
    }

    movement.normalize().multiplyScalar(PLAYER_SPEED * delta);
    const nextPosition = this.player.position.add(movement);

    if (nextPosition.length() > this.world.worldRadius - 2.8) {
      nextPosition.setLength(this.world.worldRadius - 2.8);
    }

    const blocked = this.world.obstacles.some((obstacle) => {
      return Math.hypot(obstacle.x - nextPosition.x, obstacle.z - nextPosition.z) < obstacle.radius + this.player.radius;
    });
    if (!blocked) {
      this.player.setPosition(new THREE.Vector3(nextPosition.x, 0, nextPosition.z));
    }
  }

  updateCamera(delta) {
    const activePlayer = this.player ?? this.previewPlayer;
    if (!activePlayer) {
      this.camera.position.set(0, 36, 42);
      this.camera.lookAt(0, 0, 0);
      return;
    }

    const target = activePlayer.getCameraTarget();
    const lookDirection = activePlayer.getLookDirection();

    if (this.cameraMode === "first-person" && this.player) {
      const firstPersonAnchor = activePlayer.getFirstPersonAnchor();
      this.camera.position.copy(firstPersonAnchor);
      this.cameraLookTarget.copy(firstPersonAnchor.clone().addScaledVector(lookDirection, 24));
      this.camera.lookAt(this.cameraLookTarget);
      activePlayer.setFirstPersonVisible(false);
      activePlayer.orientHealthBar(this.camera.quaternion);
      return;
    } else {
      const aerialOffset = lookDirection
        .clone()
        .multiplyScalar(-CAMERA_AERIAL_DISTANCE)
        .setY(CAMERA_AERIAL_HEIGHT);
      this.cameraTargetPosition.copy(target.clone().add(aerialOffset));
      this.cameraLookTarget.copy(target.clone().addScaledVector(lookDirection, 18));
      activePlayer.setFirstPersonVisible(true);
    }

    const alpha = 1 - Math.exp(-CAMERA_SMOOTHING * delta);
    this.camera.position.lerp(this.cameraTargetPosition, alpha);
    const currentLook = new THREE.Vector3();
    this.camera.getWorldDirection(currentLook);
    const absoluteLook = this.camera.position.clone().add(currentLook.multiplyScalar(10));
    absoluteLook.lerp(this.cameraLookTarget, alpha);
    this.camera.lookAt(absoluteLook);
    activePlayer.orientHealthBar(this.camera.quaternion);
  }

  tryThrowSnowball() {
    if (!this.player || !this.projectiles || this.isGameOver) {
      return;
    }
    if (!this.input.has(" ") || this.fireCooldown > 0) {
      return;
    }
    if (this.state.ammo <= 0) {
      this.state.statusText = "Out of powder. Grab a lantern pile and reload.";
      this.fireCooldown = PROJECTILE_COOLDOWN * 0.5;
      return;
    }

    const direction = this.player.getLookDirection();
    const origin =
      this.cameraMode === "first-person"
        ? this.player.getFirstPersonAnchor().addScaledVector(direction, 0.55)
        : this.player.getCameraTarget().addScaledVector(direction, 2.8);
    origin.y = Math.max(origin.y, 3.6);

    this.projectiles.fire({ origin, direction });
    this.state.ammo -= 1;
    this.fireCooldown = PROJECTILE_COOLDOWN;
    this.state.statusText = this.state.ammo <= 1 ? "Last shot loaded. Find fresh powder." : "Snowball away.";
    if (this.state.ammo === 0) {
      this.state.statusText = "Snowballs empty. Move for fresh powder.";
    }
  }

  updateAtmosphere(delta) {
    const positions = this.windSnow.geometry.attributes.position.array;
    for (let index = 0; index < positions.length; index += 3) {
      positions[index] += delta * 2.6;
      positions[index + 2] += delta * 5.8;
      positions[index + 1] -= delta * 1.4;
      if (positions[index] > WORLD_SIZE * 0.56) {
        positions[index] = -WORLD_SIZE * 0.56;
      }
      if (positions[index + 2] > WORLD_SIZE * 0.56) {
        positions[index + 2] = -WORLD_SIZE * 0.56;
      }
      if (positions[index + 1] < 1) {
        positions[index + 1] = 20;
      }
    }
    this.windSnow.geometry.attributes.position.needsUpdate = true;
  }

  syncHud() {
    const dangerLevel =
      this.state.health <= 1 || this.recentHitTimer > 0 || this.brickWarningTimer > 0
        ? "high"
        : this.state.health <= 2 || this.state.ammo <= 2
          ? "medium"
          : "none";

    this.hud.setState({
      health: this.state.health,
      ammo: this.state.ammo,
      score: this.state.score,
      cameraMode: this.cameraMode,
      statusText: this.state.statusText,
      dangerLevel
    });
  }

  update(delta) {
    if (this.fireCooldown > 0) {
      this.fireCooldown -= delta;
    }
    if (this.brickWarningTimer > 0) {
      this.brickWarningTimer -= delta;
    }
    if (this.recentHitTimer > 0) {
      this.recentHitTimer -= delta;
    }

    if (!this.isGameOver) {
      this.updateLook(delta);
      this.updateMovement(delta);
      this.tryThrowSnowball();
    }

    if (this.projectiles) {
      this.projectiles.update(delta);
    }

    if (!this.isGameOver && this.player && this.pickups) {
      this.pickups.update({
        playerPosition: this.player.position,
        ammo: this.state.ammo
      });
    }

    if (this.enemies && this.projectiles && this.player) {
      this.enemies.update({
        delta,
        playerPosition: this.player.position,
        playerHitCenter: this.player.getHitCenter(),
        playerRadius: this.player.radius,
        projectileManager: this.projectiles,
        isPlayerAlive: !this.isGameOver
      });
    }

    if (this.projectiles) {
      this.projectiles.finalizeExpiredProjectiles();
    }

    if (this.previewPlayer && !this.player) {
      this.previewPlayer.setLookState(this.previewPlayer.yaw + delta * 0.18, this.previewPlayer.pitch);
    }

    this.updateAtmosphere(delta);
    this.updateCamera(delta);
    this.syncHud();
  }

  render() {
    const delta = Math.min(this.clock.getDelta(), 0.05);
    this.update(delta);
    this.renderer.render(this.scene, this.camera);
    requestAnimationFrame(this.render);
  }
}
