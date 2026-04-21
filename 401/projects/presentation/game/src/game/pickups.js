import * as THREE from "three";

import { MAX_AMMO, PICKUP_AMOUNT, PICKUP_RESPAWN_DISTANCE } from "./constants.js";

function createSnowPile() {
  const group = new THREE.Group();

  const snowMaterial = new THREE.MeshStandardMaterial({
    color: 0xf8fcff,
    roughness: 0.98,
    metalness: 0.01
  });
  const sackMaterial = new THREE.MeshStandardMaterial({
    color: 0x715747,
    roughness: 0.92
  });
  const lanternMaterial = new THREE.MeshStandardMaterial({
    color: 0xf0bf66,
    emissive: 0xd49238,
    emissiveIntensity: 0.7
  });

  const mound = new THREE.Mesh(new THREE.SphereGeometry(1.85, 18, 18), snowMaterial);
  mound.scale.set(1.26, 0.6, 1.1);
  mound.position.y = 1.15;
  mound.castShadow = true;

  const secondary = new THREE.Mesh(new THREE.SphereGeometry(1.2, 16, 16), snowMaterial);
  secondary.scale.set(1, 0.56, 1.18);
  secondary.position.set(1.32, 0.88, 0.22);
  secondary.castShadow = true;

  const sack = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.72, 1.2, 10), sackMaterial);
  sack.position.set(-1.15, 0.64, 0.15);
  sack.rotation.z = -0.2;
  sack.castShadow = true;

  const lantern = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.5, 0.36), lanternMaterial);
  lantern.position.set(0.1, 2.15, 0.08);
  lantern.castShadow = true;

  group.add(mound, secondary, sack, lantern);
  return group;
}

function isFarEnough(candidate, positions, playerPosition) {
  if (candidate.distanceTo(playerPosition) < PICKUP_RESPAWN_DISTANCE) {
    return false;
  }
  return positions.every((position) => position.distanceTo(candidate) > 8);
}

export function createPickupManager({ scene, spawnPoints, playerPosition, onCollect }) {
  const group = new THREE.Group();
  scene.add(group);
  let latestPlayerPosition = playerPosition.clone();

  const piles = spawnPoints.map((spawn, index) => {
    const mesh = createSnowPile();
    mesh.position.copy(spawn);
    group.add(mesh);
    return {
      mesh,
      position: spawn.clone(),
      active: true,
      bobOffset: index * 0.65
    };
  });

  function repositionPile(pile) {
    const activePositions = piles.filter((item) => item !== pile).map((item) => item.position);
    const shuffled = [...spawnPoints].sort(() => Math.random() - 0.5);
    const nextPosition = shuffled.find((candidate) => {
      return isFarEnough(candidate, activePositions, latestPlayerPosition);
    });
    pile.position.copy(nextPosition ?? spawnPoints[0]);
    pile.mesh.position.copy(pile.position);
    pile.active = true;
    pile.mesh.visible = true;
  }

  let elapsed = 0;

  return {
    update({ playerPosition: currentPosition, ammo }) {
      elapsed += 0.016;
      latestPlayerPosition.copy(currentPosition);
      for (const pile of piles) {
        if (!pile.active) {
          continue;
        }
        pile.mesh.rotation.y += 0.006;
        pile.mesh.position.y = Math.sin(elapsed + pile.bobOffset) * 0.12;
        if (pile.position.distanceTo(currentPosition) > 4.6) {
          continue;
        }
        if (ammo >= MAX_AMMO) {
          continue;
        }
        pile.active = false;
        pile.mesh.visible = false;
        onCollect?.(Math.min(PICKUP_AMOUNT, MAX_AMMO - ammo));
        repositionPile(pile);
      }
    },
    dispose() {
      scene.remove(group);
    }
  };
}
