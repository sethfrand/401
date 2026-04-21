import * as THREE from "three";

import {
  LANDMARK_CLUSTER_COUNT,
  PICKUP_COUNT,
  ROCK_COUNT,
  SNOW_PARTICLE_COUNT,
  TREE_COUNT,
  WORLD_OBSTACLE_COUNT,
  WORLD_SIZE
} from "./constants.js";

function createRng(seed) {
  let value = seed % 2147483647;
  if (value <= 0) {
    value += 2147483646;
  }

  return () => {
    value = (value * 16807) % 2147483647;
    return (value - 1) / 2147483646;
  };
}

function randomRange(rng, min, max) {
  return min + (max - min) * rng();
}

function randomChoice(rng, values) {
  return values[Math.floor(rng() * values.length)];
}

function createMaterial(color, extra = {}) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: 0.92,
    metalness: 0.05,
    ...extra
  });
}

function registerObstacle(obstacles, x, z, radius) {
  obstacles.push({ x, z, radius });
}

function canPlace(x, z, radius, obstacles, keepAwayFromCenter = 18) {
  if (Math.hypot(x, z) < keepAwayFromCenter) {
    return false;
  }
  return !obstacles.some((obstacle) => {
    return Math.hypot(obstacle.x - x, obstacle.z - z) < obstacle.radius + radius + 2.2;
  });
}

function makePine() {
  const group = new THREE.Group();
  const trunkMaterial = createMaterial(0x3e2f28);
  const foliageMaterial = createMaterial(0x243a33, { flatShading: true });

  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.55, 5.4, 8), trunkMaterial);
  trunk.position.y = 2.7;
  trunk.castShadow = true;
  group.add(trunk);

  for (let index = 0; index < 3; index += 1) {
    const cone = new THREE.Mesh(
      new THREE.ConeGeometry(2.9 - index * 0.45, 4.8, 10),
      foliageMaterial
    );
    cone.position.y = 4.8 + index * 1.25;
    cone.castShadow = true;
    group.add(cone);
  }

  return group;
}

function makeRock(scale) {
  const rock = new THREE.Mesh(
    new THREE.DodecahedronGeometry(scale, 0),
    createMaterial(0x7f8890, { flatShading: true })
  );
  rock.scale.set(1.2, 0.72, 0.95);
  rock.castShadow = true;
  return rock;
}

function createLanternPost(height = 8.5) {
  const group = new THREE.Group();
  const post = new THREE.Mesh(
    new THREE.CylinderGeometry(0.22, 0.28, height, 8),
    createMaterial(0x2d241f)
  );
  post.position.y = height / 2;
  post.castShadow = true;

  const arm = new THREE.Mesh(
    new THREE.BoxGeometry(2, 0.18, 0.18),
    createMaterial(0x2d241f)
  );
  arm.position.set(0.8, height - 0.9, 0);
  arm.castShadow = true;

  const lantern = new THREE.Mesh(
    new THREE.BoxGeometry(0.5, 0.7, 0.5),
    createMaterial(0xf0bf66, { emissive: 0xd28d2a, emissiveIntensity: 0.85 })
  );
  lantern.position.set(1.55, height - 1.45, 0);
  lantern.castShadow = true;

  group.add(post, arm, lantern);
  return { group, lightAnchor: lantern.position.clone() };
}

function createWallSection(width, height, depth = 0.9) {
  const group = new THREE.Group();
  const brick = createMaterial(0x8b4338, { flatShading: true });
  const base = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), brick);
  base.position.y = height / 2;
  base.castShadow = true;
  base.receiveShadow = true;
  group.add(base);

  const snowCap = new THREE.Mesh(
    new THREE.BoxGeometry(width + 0.35, 0.25, depth + 0.22),
    createMaterial(0xecf4f7)
  );
  snowCap.position.y = height + 0.1;
  snowCap.castShadow = true;
  group.add(snowCap);
  return group;
}

function createFenceRun(segmentCount) {
  const group = new THREE.Group();
  const timber = createMaterial(0x2c241f, { flatShading: true });

  for (let index = 0; index < segmentCount; index += 1) {
    const x = index * 2.7;
    for (const offset of [-0.7, 0.7]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.22, 2.8, 0.22), timber);
      post.position.set(x, 1.4, offset * 0.15);
      post.castShadow = true;
      group.add(post);
    }
  }

  for (const y of [1.1, 2]) {
    const rail = new THREE.Mesh(
      new THREE.BoxGeometry(segmentCount * 2.7, 0.18, 0.18),
      timber
    );
    rail.position.set((segmentCount * 2.7) / 2 - 1.35, y, 0);
    rail.rotation.z = y === 1.1 ? 0.04 : -0.05;
    rail.castShadow = true;
    group.add(rail);
  }

  return group;
}

function createWagon() {
  const group = new THREE.Group();
  const timber = createMaterial(0x342821, { flatShading: true });
  const metal = createMaterial(0x66584e);

  const bed = new THREE.Mesh(new THREE.BoxGeometry(5.2, 1.2, 3.2), timber);
  bed.position.y = 2.2;
  bed.castShadow = true;
  group.add(bed);

  const side = new THREE.Mesh(new THREE.BoxGeometry(5.4, 1, 0.22), timber);
  side.position.set(0, 2.9, 1.55);
  side.castShadow = true;
  group.add(side);
  const side2 = side.clone();
  side2.position.z = -1.55;
  group.add(side2);

  for (const x of [-1.9, 1.9]) {
    for (const z of [-1.8, 1.8]) {
      const wheel = new THREE.Mesh(new THREE.TorusGeometry(1.05, 0.16, 8, 18), metal);
      wheel.position.set(x, 1.05, z);
      wheel.rotation.y = Math.PI / 2;
      wheel.castShadow = true;
      group.add(wheel);
    }
  }

  return group;
}

function createChimney() {
  const group = new THREE.Group();
  const brick = createMaterial(0x8b4338, { flatShading: true });
  const base = new THREE.Mesh(new THREE.BoxGeometry(2.6, 8.8, 2.2), brick);
  base.position.y = 4.4;
  base.castShadow = true;
  group.add(base);

  const opening = new THREE.Mesh(new THREE.BoxGeometry(1.4, 2.1, 1.4), createMaterial(0x1c1512));
  opening.position.set(0, 1.4, 0);
  group.add(opening);

  const cap = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.5, 2.8), brick);
  cap.position.y = 8.95;
  cap.castShadow = true;
  group.add(cap);

  return group;
}

function createCrateStack(rng) {
  const group = new THREE.Group();
  const timber = createMaterial(0x3a2a1d);
  const count = 2 + Math.floor(rng() * 3);
  for (let index = 0; index < count; index += 1) {
    const box = new THREE.Mesh(
      new THREE.BoxGeometry(1.7, 1.5, 1.7),
      timber
    );
    box.position.set(index * 1.2, 0.75 + (index % 2) * 0.15, (index % 2) * 0.8);
    box.rotation.y = randomRange(rng, -0.12, 0.14);
    box.castShadow = true;
    group.add(box);
  }
  return group;
}

function createWarningSign() {
  const group = new THREE.Group();
  const timber = createMaterial(0x30251e);
  const post = new THREE.Mesh(new THREE.BoxGeometry(0.2, 3.8, 0.2), timber);
  post.position.y = 1.9;
  post.castShadow = true;
  const board = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.1, 0.15), createMaterial(0x5a4535));
  board.position.set(0.6, 3.1, 0);
  board.rotation.z = -0.08;
  board.castShadow = true;
  group.add(post, board);
  return group;
}

function addCoverLine(group, obstacles, center, directionAngle, segmentCount, spacing, radius) {
  for (let index = 0; index < segmentCount; index += 1) {
    const offset = (index - (segmentCount - 1) / 2) * spacing;
    const x = center.x + Math.cos(directionAngle) * offset;
    const z = center.z + Math.sin(directionAngle) * offset;
    const cover = createWallSection(3.2, 3.2 + (index % 2) * 1.3, 0.8);
    cover.position.set(x, 0, z);
    cover.rotation.y = directionAngle + Math.PI / 2;
    group.add(cover);
    registerObstacle(obstacles, x, z, radius);
  }
}

function addLandmarkCluster({ group, obstacles, pickupSpawns, lanterns, rng, center, angle }) {
  const clusterType = randomChoice(rng, ["chimney-yard", "wagon-stop", "wall-pocket"]);

  if (clusterType === "chimney-yard") {
    const chimney = createChimney();
    chimney.position.set(center.x, 0, center.z);
    chimney.rotation.y = angle;
    group.add(chimney);
    registerObstacle(obstacles, center.x, center.z, 3.8);

    addCoverLine(group, obstacles, new THREE.Vector3(center.x + 6, 0, center.z - 2), angle, 2, 4.2, 2.6);

    const sign = createWarningSign();
    sign.position.set(center.x - 5.4, 0, center.z + 4.3);
    sign.rotation.y = angle + 0.4;
    group.add(sign);

    const lantern = createLanternPost(7.8);
    lantern.group.position.set(center.x - 3.8, 0, center.z - 5.2);
    lantern.group.rotation.y = angle + 0.1;
    group.add(lantern.group);
    lanterns.push(lantern.group.position.clone().add(lantern.lightAnchor));
  } else if (clusterType === "wagon-stop") {
    const wagon = createWagon();
    wagon.position.set(center.x, 0, center.z);
    wagon.rotation.y = angle;
    group.add(wagon);
    registerObstacle(obstacles, center.x, center.z, 4.8);

    const fence = createFenceRun(3 + Math.floor(rng() * 2));
    fence.position.set(center.x - 6.2, 0, center.z + 4.4);
    fence.rotation.y = angle + 0.24;
    group.add(fence);
    registerObstacle(obstacles, center.x - 3.4, center.z + 4.2, 3.2);

    const lantern = createLanternPost(7.2);
    lantern.group.position.set(center.x + 4.6, 0, center.z - 4.1);
    lantern.group.rotation.y = angle;
    group.add(lantern.group);
    lanterns.push(lantern.group.position.clone().add(lantern.lightAnchor));
  } else {
    addCoverLine(group, obstacles, center, angle, 3, 4.8, 2.8);
    const crates = createCrateStack(rng);
    crates.position.set(center.x + 5.5, 0, center.z + 3.4);
    crates.rotation.y = angle + 0.5;
    group.add(crates);
    registerObstacle(obstacles, center.x + 6.2, center.z + 3.8, 2.8);

    const fence = createFenceRun(3);
    fence.position.set(center.x - 6.5, 0, center.z - 4.2);
    fence.rotation.y = angle + Math.PI / 2;
    group.add(fence);
    registerObstacle(obstacles, center.x - 6.5, center.z - 4.2, 2.7);
  }

  pickupSpawns.push(
    new THREE.Vector3(center.x + Math.cos(angle + Math.PI / 2) * 7.2, 0, center.z + Math.sin(angle + Math.PI / 2) * 7.2)
  );
}

function scatterNature({ group, obstacles, rng }) {
  for (let index = 0; index < TREE_COUNT; index += 1) {
    let attempts = 0;
    while (attempts < 60) {
      attempts += 1;
      const radius = randomRange(rng, 3.1, 4.1);
      const x = randomRange(rng, -WORLD_SIZE * 0.47, WORLD_SIZE * 0.47);
      const z = randomRange(rng, -WORLD_SIZE * 0.47, WORLD_SIZE * 0.47);
      if (!canPlace(x, z, radius, obstacles, 28)) {
        continue;
      }
      const tree = makePine();
      tree.position.set(x, 0, z);
      tree.rotation.y = randomRange(rng, 0, Math.PI * 2);
      group.add(tree);
      registerObstacle(obstacles, x, z, radius);
      break;
    }
  }

  for (let index = 0; index < ROCK_COUNT; index += 1) {
    let attempts = 0;
    while (attempts < 40) {
      attempts += 1;
      const radius = randomRange(rng, 1.6, 3.2);
      const x = randomRange(rng, -WORLD_SIZE * 0.45, WORLD_SIZE * 0.45);
      const z = randomRange(rng, -WORLD_SIZE * 0.45, WORLD_SIZE * 0.45);
      if (!canPlace(x, z, radius, obstacles, 20)) {
        continue;
      }
      const rock = makeRock(radius);
      rock.position.set(x, radius * 0.44, z);
      rock.rotation.y = randomRange(rng, 0, Math.PI * 2);
      group.add(rock);
      registerObstacle(obstacles, x, z, radius + 0.5);
      break;
    }
  }
}

function createGround(group, rng) {
  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(WORLD_SIZE * 0.52, 72),
    createMaterial(0xdfe8eb, {
      roughness: 0.98,
      metalness: 0.02
    })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  group.add(ground);

  const driftMaterial = createMaterial(0xf2f7fa);
  for (let index = 0; index < WORLD_OBSTACLE_COUNT; index += 1) {
    const drift = new THREE.Mesh(new THREE.SphereGeometry(randomRange(rng, 2.4, 5.2), 18, 18), driftMaterial);
    drift.position.set(
      randomRange(rng, -WORLD_SIZE * 0.44, WORLD_SIZE * 0.44),
      randomRange(rng, 0.6, 1.8),
      randomRange(rng, -WORLD_SIZE * 0.44, WORLD_SIZE * 0.44)
    );
    drift.scale.set(randomRange(rng, 1.1, 1.8), 0.28 + rng() * 0.25, randomRange(rng, 0.8, 1.3));
    drift.castShadow = true;
    group.add(drift);
  }
}

function createBoundary(group, rng, lanterns) {
  const postMaterial = createMaterial(0x342821);
  for (let index = 0; index < 28; index += 1) {
    const angle = (index / 28) * Math.PI * 2;
    const radius = WORLD_SIZE * 0.5;
    const post = new THREE.Mesh(
      new THREE.CylinderGeometry(0.3, 0.34, 6 + rng() * 3.6, 7),
      postMaterial
    );
    post.position.set(Math.cos(angle) * radius, 3, Math.sin(angle) * radius);
    post.castShadow = true;
    group.add(post);

    if (index % 4 === 0) {
      const lantern = createLanternPost(6.6);
      lantern.group.position.copy(post.position);
      lantern.group.position.y = 0;
      lantern.group.rotation.y = angle;
      group.add(lantern.group);
      lanterns.push(lantern.group.position.clone().add(lantern.lightAnchor));
    }
  }
}

function createAtmosphere(seed) {
  const rng = createRng(seed + 991);
  const geometry = new THREE.BufferGeometry();
  const positions = new Float32Array(SNOW_PARTICLE_COUNT * 3);
  for (let index = 0; index < SNOW_PARTICLE_COUNT; index += 1) {
    positions[index * 3] = randomRange(rng, -WORLD_SIZE * 0.52, WORLD_SIZE * 0.52);
    positions[index * 3 + 1] = randomRange(rng, 4, 24);
    positions[index * 3 + 2] = randomRange(rng, -WORLD_SIZE * 0.52, WORLD_SIZE * 0.52);
  }
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  const material = new THREE.PointsMaterial({
    color: 0xf8fcff,
    size: 0.42,
    transparent: true,
    opacity: 0.58,
    depthWrite: false
  });
  const particles = new THREE.Points(geometry, material);
  particles.userData.isAtmosphere = true;
  return particles;
}

export function createWorld(seed) {
  const rng = createRng(seed);
  const group = new THREE.Group();
  const obstacles = [];
  const pickupSpawns = [];
  const lanterns = [];

  createGround(group, rng);

  const laneRing = WORLD_SIZE * 0.27;
  for (let index = 0; index < LANDMARK_CLUSTER_COUNT; index += 1) {
    const angle = (index / LANDMARK_CLUSTER_COUNT) * Math.PI * 2 + randomRange(rng, -0.18, 0.18);
    const distance = laneRing + randomRange(rng, -12, 14);
    const center = new THREE.Vector3(Math.cos(angle) * distance, 0, Math.sin(angle) * distance);
    addLandmarkCluster({ group, obstacles, pickupSpawns, lanterns, rng, center, angle });
  }

  scatterNature({ group, obstacles, rng });
  createBoundary(group, rng, lanterns);
  group.add(createAtmosphere(seed));

  while (pickupSpawns.length < PICKUP_COUNT) {
    const angle = randomRange(rng, 0, Math.PI * 2);
    const distance = randomRange(rng, WORLD_SIZE * 0.18, WORLD_SIZE * 0.38);
    const candidate = new THREE.Vector3(Math.cos(angle) * distance, 0, Math.sin(angle) * distance);
    const blocked = obstacles.some((obstacle) => {
      return Math.hypot(obstacle.x - candidate.x, obstacle.z - candidate.z) < obstacle.radius + 5.8;
    });
    if (blocked || candidate.length() < 16) {
      continue;
    }
    pickupSpawns.push(candidate);
  }

  return {
    group,
    obstacles,
    pickupSpawns,
    lanterns,
    playerSpawn: new THREE.Vector3(0, 0, 0),
    worldRadius: WORLD_SIZE * 0.49
  };
}
