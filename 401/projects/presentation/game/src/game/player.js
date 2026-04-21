import * as THREE from "three";

import {
  CAMERA_EYE_HEIGHT,
  MAX_HEALTH,
  MAX_PITCH,
  MIN_PITCH,
  PLAYER_RADIUS
} from "./constants.js";

function createMaterial(color, extra = {}) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: 0.9,
    metalness: 0.04,
    transparent: true,
    opacity: 1,
    ...extra
  });
}

function createHealthBar() {
  const root = new THREE.Group();
  root.position.set(0, 12, 0);

  const frame = new THREE.Mesh(
    new THREE.PlaneGeometry(3.5, 0.62),
    new THREE.MeshBasicMaterial({
      color: 0x1a1310,
      transparent: true,
      opacity: 0.9,
      depthWrite: false
    })
  );
  root.add(frame);

  const backing = new THREE.Mesh(
    new THREE.PlaneGeometry(3.16, 0.3),
    new THREE.MeshBasicMaterial({
      color: 0x5c211c,
      transparent: true,
      opacity: 0.9,
      depthWrite: false
    })
  );
  backing.position.z = 0.01;
  root.add(backing);

  const fill = new THREE.Mesh(
    new THREE.PlaneGeometry(3.16, 0.3),
    new THREE.MeshBasicMaterial({
      color: 0xf0bf66,
      transparent: true,
      opacity: 0.95,
      depthWrite: false
    })
  );
  fill.position.set(0, 0, 0.02);
  root.add(fill);

  return { root, fill, width: 3.16 };
}

export function createPlayer({ hasHat }) {
  const root = new THREE.Group();

  const snowMaterial = createMaterial(0xf3f8fb);
  const coalMaterial = createMaterial(0x14181c);
  const carrotMaterial = createMaterial(0xd57924);
  const scarfMaterial = createMaterial(0x7c2326);
  const woodMaterial = createMaterial(0x5c4433);
  const hatMaterial = createMaterial(0x2e2118);
  const hatBandMaterial = createMaterial(0xb78642, { metalness: 0.16 });

  const base = new THREE.Mesh(new THREE.SphereGeometry(2.95, 28, 28), snowMaterial);
  base.position.y = 2.95;
  base.castShadow = true;

  const middle = new THREE.Mesh(new THREE.SphereGeometry(2.15, 26, 26), snowMaterial);
  middle.position.y = 6.2;
  middle.castShadow = true;

  const head = new THREE.Mesh(new THREE.SphereGeometry(1.55, 24, 24), snowMaterial);
  head.position.y = 8.82;
  head.castShadow = true;

  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.24, 1.5, 12), carrotMaterial);
  nose.position.set(0, 8.7, 1.42);
  nose.rotation.x = Math.PI / 2;
  nose.castShadow = true;

  const scarf = new THREE.Mesh(new THREE.TorusGeometry(1.22, 0.24, 10, 24), scarfMaterial);
  scarf.rotation.x = Math.PI / 2;
  scarf.position.y = 7.1;
  scarf.castShadow = true;

  const scarfTail = new THREE.Mesh(new THREE.BoxGeometry(0.34, 1.6, 0.82), scarfMaterial);
  scarfTail.position.set(0.78, 6.2, 1.4);
  scarfTail.rotation.z = -0.22;
  scarfTail.castShadow = true;

  const eyeGeometry = new THREE.SphereGeometry(0.12, 10, 10);
  for (const x of [-0.35, 0.35]) {
    const eye = new THREE.Mesh(eyeGeometry, coalMaterial);
    eye.position.set(x, 9.0, 1.32);
    root.add(eye);
  }

  for (let index = 0; index < 4; index += 1) {
    const button = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 10), coalMaterial);
    button.position.set(0, 6.4 - index * 0.85, 1.95);
    root.add(button);
  }

  for (const side of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 4.4, 8), woodMaterial);
    arm.position.set(side * 2.35, 6.7, 0.2);
    arm.rotation.z = side * (Math.PI / 2.6);
    arm.rotation.x = side * 0.08;
    arm.castShadow = true;
    root.add(arm);
  }

  const hatPieces = [];
  if (hasHat) {
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(1.65, 1.95, 0.14, 22), hatMaterial);
    brim.position.y = 10.08;
    brim.rotation.z = -0.08;
    brim.castShadow = true;

    const crown = new THREE.Mesh(new THREE.CylinderGeometry(1.08, 1.28, 1.45, 18), hatMaterial);
    crown.position.set(0.12, 10.78, 0);
    crown.rotation.z = -0.08;
    crown.castShadow = true;

    const band = new THREE.Mesh(new THREE.TorusGeometry(1.1, 0.07, 8, 20), hatBandMaterial);
    band.position.set(0.1, 10.34, 0);
    band.rotation.x = Math.PI / 2;
    band.rotation.z = -0.08;
    band.castShadow = true;

    hatPieces.push(brim, crown, band);
  }

  root.add(base, middle, head, nose, scarf, scarfTail, ...hatPieces);

  const healthBar = createHealthBar();
  root.add(healthBar.root);

  const bodyParts = [base, middle, head, nose, scarf, scarfTail, ...hatPieces];

  const position = new THREE.Vector3();
  let yaw = 0;
  let pitch = -0.08;
  let currentHealth = MAX_HEALTH;
  let healthBarVisible = true;

  function setPosition(nextPosition) {
    position.copy(nextPosition);
    root.position.copy(position);
  }

  function setLookState(nextYaw, nextPitch) {
    yaw = nextYaw;
    pitch = THREE.MathUtils.clamp(nextPitch, MIN_PITCH, MAX_PITCH);
    root.rotation.y = yaw;
  }

  function getForwardVector() {
    return new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
  }

  function getCameraTarget() {
    return new THREE.Vector3(position.x, CAMERA_EYE_HEIGHT, position.z);
  }

  function getFirstPersonAnchor() {
    const anchor = getCameraTarget();
    const faceOffset = getLookDirection().clone().multiplyScalar(0.42);
    anchor.add(faceOffset);
    anchor.y += 0.08;
    return anchor;
  }

  function getHitCenter() {
    return new THREE.Vector3(position.x, CAMERA_EYE_HEIGHT - 0.45, position.z);
  }

  function getLookDirection() {
    const horizontal = Math.cos(pitch);
    return new THREE.Vector3(
      Math.sin(yaw) * horizontal,
      Math.sin(pitch),
      Math.cos(yaw) * horizontal
    ).normalize();
  }

  function setFirstPersonVisible(visible) {
    for (const part of bodyParts) {
      part.visible = visible;
    }
    healthBarVisible = visible;
    refreshHealthBar();
  }

  function refreshHealthBar() {
    const ratio = THREE.MathUtils.clamp(currentHealth / MAX_HEALTH, 0, 1);
    healthBar.root.visible = healthBarVisible && ratio > 0;
    if (!healthBar.root.visible) {
      return;
    }
    healthBar.fill.scale.x = Math.max(ratio, 0.001);
    healthBar.fill.position.x = -(healthBar.width * (1 - ratio)) / 2;
  }

  function setHealth(nextHealth) {
    currentHealth = THREE.MathUtils.clamp(nextHealth, 0, MAX_HEALTH);
    refreshHealthBar();
  }

  function orientHealthBar(cameraQuaternion) {
    healthBar.root.quaternion.copy(cameraQuaternion);
  }

  setPosition(new THREE.Vector3(0, 0, 0));
  setLookState(0, pitch);
  setHealth(MAX_HEALTH);

  return {
    root,
    radius: PLAYER_RADIUS,
    setPosition,
    setLookState,
    get position() {
      return position.clone();
    },
    get yaw() {
      return yaw;
    },
    get pitch() {
      return pitch;
    },
    getForwardVector,
    getLookDirection,
    getCameraTarget,
    getFirstPersonAnchor,
    getHitCenter,
    setFirstPersonVisible,
    setHealth,
    orientHealthBar
  };
}
