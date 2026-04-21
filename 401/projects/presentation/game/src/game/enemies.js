import * as THREE from "three";

import {
  ENEMY_BRICK_WARNING_TIME,
  ENEMY_CONTACT_COOLDOWN,
  ENEMY_CONTACT_DAMAGE,
  ENEMY_CONTACT_DISTANCE,
  ENEMY_COUNT,
  ENEMY_HEALTH,
  ENEMY_RADIUS,
  ENEMY_RANGED_MAX_DISTANCE,
  ENEMY_RANGED_MIN_DISTANCE,
  ENEMY_RESPAWN_DELAY,
  ENEMY_SPEED,
  ENEMY_SPAWN_PADDING,
  ENEMY_STRAFE_SPEED,
  ENEMY_THROW_COOLDOWN_MAX,
  ENEMY_THROW_COOLDOWN_MIN,
  ENEMY_THROW_DAMAGE,
  ENEMY_THROW_PROJECTILE_ARC,
  ENEMY_THROW_PROJECTILE_SPEED,
  ENEMY_THROW_WINDUP
} from "./constants.js";

function createRng(seed) {
  let value = seed % 2147483647;
  if (value <= 0) {
    value += 2147483646;
  }

  return () => {
    value = (value * 48271) % 2147483647;
    return (value - 1) / 2147483646;
  };
}

function createTrollMesh() {
  const group = new THREE.Group();

  const skin = new THREE.MeshStandardMaterial({ color: 0x607b63, flatShading: true });
  const fur = new THREE.MeshStandardMaterial({ color: 0x4b372b, flatShading: true });
  const leather = new THREE.MeshStandardMaterial({ color: 0x6c5137, flatShading: true });
  const brickMat = new THREE.MeshStandardMaterial({
    color: 0x8b4338,
    emissive: 0x532218,
    emissiveIntensity: 0.15,
    flatShading: true
  });
  const eyeMaterial = new THREE.MeshStandardMaterial({
    color: 0xd55d4a,
    emissive: 0x6b1b14,
    emissiveIntensity: 1
  });

  const body = new THREE.Mesh(new THREE.CapsuleGeometry(1.55, 2.8, 6, 12), skin);
  body.position.y = 3.35;
  body.castShadow = true;

  const head = new THREE.Mesh(new THREE.SphereGeometry(1.2, 16, 16), skin);
  head.position.set(0, 6.05, 0.4);
  head.castShadow = true;

  const shoulderWrap = new THREE.Mesh(new THREE.CylinderGeometry(1.95, 2.1, 1.3, 10), fur);
  shoulderWrap.position.y = 4.5;
  shoulderWrap.castShadow = true;

  const hat = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.2, 0.7, 10), leather);
  hat.position.set(0.05, 7.15, 0.18);
  hat.castShadow = true;

  const rightArm = new THREE.Group();
  rightArm.position.set(1.7, 4.9, 0.1);
  const upperArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.26, 1.9, 4, 8), skin);
  upperArm.rotation.z = -0.55;
  upperArm.castShadow = true;
  upperArm.position.set(0, -0.7, 0);
  rightArm.add(upperArm);

  const heldBrick = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.62, 0.74), brickMat);
  heldBrick.position.set(0.8, -1.6, 0.2);
  heldBrick.rotation.set(0.15, 0.2, 0.25);
  heldBrick.castShadow = true;
  rightArm.add(heldBrick);

  const leftArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.25, 2.1, 4, 8), skin);
  leftArm.position.set(-1.65, 4.1, 0.2);
  leftArm.rotation.z = 0.48;
  leftArm.castShadow = true;

  const satchel = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.1, 0.7), leather);
  satchel.position.set(-0.95, 3.4, -1.15);
  satchel.rotation.z = 0.24;
  satchel.castShadow = true;

  for (const x of [-0.35, 0.35]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 8), eyeMaterial);
    eye.position.set(x, 6.1, 1.2);
    group.add(eye);
  }

  group.add(body, head, shoulderWrap, hat, rightArm, leftArm, satchel);
  group.userData = {
    rightArm,
    heldBrick,
    brickMat,
    healthBar: createHealthBar()
  };
  group.add(group.userData.healthBar.root);
  return group;
}

function createHealthBar() {
  const root = new THREE.Group();
  root.position.set(0, 8.85, 0);
  root.visible = false;

  const frame = new THREE.Mesh(
    new THREE.PlaneGeometry(3.1, 0.52),
    new THREE.MeshBasicMaterial({
      color: 0x1b120f,
      transparent: true,
      opacity: 0.9,
      depthWrite: false
    })
  );
  root.add(frame);

  const backing = new THREE.Mesh(
    new THREE.PlaneGeometry(2.82, 0.26),
    new THREE.MeshBasicMaterial({
      color: 0x5c211c,
      transparent: true,
      opacity: 0.92,
      depthWrite: false
    })
  );
  backing.position.z = 0.01;
  root.add(backing);

  const fill = new THREE.Mesh(
    new THREE.PlaneGeometry(2.82, 0.26),
    new THREE.MeshBasicMaterial({
      color: 0xf0bf66,
      transparent: true,
      opacity: 0.95,
      depthWrite: false
    })
  );
  fill.position.set(0, 0, 0.02);
  root.add(fill);

  const fillWidth = 2.82;
  return { root, fill, fillWidth };
}

function isBlocked(position, obstacles, radius) {
  return obstacles.some((obstacle) => {
    return Math.hypot(obstacle.x - position.x, obstacle.z - position.z) < obstacle.radius + radius;
  });
}

function randomRange(rng, min, max) {
  return min + (max - min) * rng();
}

function findSpawnPosition({ rng, worldRadius, obstacles, playerPosition }) {
  for (let attempt = 0; attempt < 80; attempt += 1) {
    const angle = rng() * Math.PI * 2;
    const distance = worldRadius - ENEMY_SPAWN_PADDING - rng() * 18;
    const position = new THREE.Vector3(Math.cos(angle) * distance, 0, Math.sin(angle) * distance);
    if (position.distanceTo(playerPosition) < worldRadius * 0.45) {
      continue;
    }
    if (isBlocked(position, obstacles, ENEMY_RADIUS + 1.8)) {
      continue;
    }
    return position;
  }
  return new THREE.Vector3(worldRadius - ENEMY_SPAWN_PADDING, 0, 0);
}

function resetThrowTiming(enemy, rng) {
  enemy.throwCooldown = randomRange(rng, ENEMY_THROW_COOLDOWN_MIN, ENEMY_THROW_COOLDOWN_MAX);
  enemy.windupTimer = 0;
  enemy.state = "advance";
}

function updateThrowPose(enemy, intensity) {
  const arm = enemy.mesh.userData.rightArm;
  const heldBrick = enemy.mesh.userData.heldBrick;
  const brickMat = enemy.mesh.userData.brickMat;

  arm.rotation.x = -0.18 - intensity * 1.28;
  arm.rotation.y = -0.1 + intensity * 0.54;
  arm.rotation.z = -0.18 + intensity * 0.52;
  heldBrick.visible = intensity > 0.02;
  brickMat.emissiveIntensity = 0.15 + intensity * 0.75;
}

function getEnemyHitCenter(enemy) {
  return enemy.position.clone().setY(4.2);
}

function updateHealthBar(enemy) {
  const healthBar = enemy.mesh.userData.healthBar;
  if (!healthBar) {
    return;
  }

  const healthRatio = THREE.MathUtils.clamp(enemy.health / ENEMY_HEALTH, 0, 1);
  const isVisible = enemy.active && healthRatio > 0 && healthRatio < 1;
  healthBar.root.visible = isVisible;
  if (!isVisible) {
    return;
  }

  healthBar.fill.scale.x = Math.max(healthRatio, 0.001);
  healthBar.fill.position.x = -(healthBar.fillWidth * (1 - healthRatio)) / 2;
}

function segmentIntersectsSphere(start, end, center, radius) {
  const segment = end.clone().sub(start);
  const toCenter = center.clone().sub(start);
  const segmentLengthSq = segment.lengthSq();
  if (segmentLengthSq <= 1e-6) {
    return start.distanceTo(center) <= radius;
  }

  const t = THREE.MathUtils.clamp(toCenter.dot(segment) / segmentLengthSq, 0, 1);
  const closestPoint = start.clone().addScaledVector(segment, t);
  return closestPoint.distanceTo(center) <= radius;
}

export function createEnemyManager({
  scene,
  worldRadius,
  obstacles,
  playerPosition,
  seed,
  onPlayerHit,
  onEnemyDefeated,
  onBrickIncoming
}) {
  const rng = createRng(seed);
  const group = new THREE.Group();
  scene.add(group);
  const enemies = [];

  for (let index = 0; index < ENEMY_COUNT; index += 1) {
    const mesh = createTrollMesh();
    const spawn = findSpawnPosition({ rng, worldRadius, obstacles, playerPosition });
    mesh.position.copy(spawn);
    group.add(mesh);
    enemies.push({
      mesh,
      position: spawn.clone(),
      radius: ENEMY_RADIUS,
      health: ENEMY_HEALTH,
      active: true,
      respawnTimer: 0,
      contactCooldown: 0,
      throwCooldown: randomRange(rng, 0.4, ENEMY_THROW_COOLDOWN_MAX),
      windupTimer: 0,
      state: "advance",
      strafeDirection: rng() > 0.5 ? 1 : -1
    });
    updateHealthBar(enemies[enemies.length - 1]);
  }

  function respawnEnemy(enemy, currentPlayerPosition) {
    enemy.health = ENEMY_HEALTH;
    enemy.active = true;
    enemy.respawnTimer = 0;
    enemy.contactCooldown = 0;
    enemy.position.copy(findSpawnPosition({ rng, worldRadius, obstacles, playerPosition: currentPlayerPosition }));
    enemy.mesh.position.copy(enemy.position);
    enemy.mesh.visible = true;
    enemy.strafeDirection = rng() > 0.5 ? 1 : -1;
    resetThrowTiming(enemy, rng);
    updateThrowPose(enemy, 0);
    updateHealthBar(enemy);
  }

  function moveEnemy(enemy, delta, currentPlayerPosition) {
    const toPlayer = currentPlayerPosition.clone().sub(enemy.position);
    const distance = toPlayer.length();
    const direction = distance > 0.001 ? toPlayer.clone().normalize() : new THREE.Vector3(0, 0, 1);
    const right = new THREE.Vector3(direction.z, 0, -direction.x);

    const separation = new THREE.Vector3();
    for (const other of enemies) {
      if (other === enemy || !other.active) {
        continue;
      }
      const offset = enemy.position.clone().sub(other.position);
      const spacing = offset.length();
      if (spacing > 0 && spacing < enemy.radius * 2.6) {
        separation.add(offset.normalize().multiplyScalar((enemy.radius * 2.6 - spacing) * 0.48));
      }
    }

    let travel = new THREE.Vector3();
    if (distance > ENEMY_RANGED_MAX_DISTANCE) {
      travel.add(direction.multiplyScalar(ENEMY_SPEED));
      enemy.state = "advance";
    } else if (distance < ENEMY_RANGED_MIN_DISTANCE) {
      travel.add(direction.multiplyScalar(-ENEMY_SPEED * 0.72));
      enemy.state = "retreat";
    } else {
      travel.add(right.multiplyScalar(enemy.strafeDirection * ENEMY_STRAFE_SPEED));
      travel.add(direction.multiplyScalar(ENEMY_SPEED * 0.18));
      enemy.state = enemy.windupTimer > 0 ? "windup" : "strafe";
    }
    travel.add(separation);

    if (travel.lengthSq() > 0) {
      const candidate = enemy.position.clone().add(travel.normalize().multiplyScalar(ENEMY_SPEED * delta));
      if (candidate.length() <= worldRadius - 3 && !isBlocked(candidate, obstacles, enemy.radius + 0.9)) {
        enemy.position.copy(candidate);
        enemy.mesh.position.copy(enemy.position);
      } else {
        enemy.strafeDirection *= -1;
      }
    }

    enemy.mesh.lookAt(currentPlayerPosition.x, 4.2, currentPlayerPosition.z);
    enemy.mesh.userData.healthBar.root.quaternion.copy(enemy.mesh.quaternion).invert();
    return { distance, direction };
  }

  function updateEnemy(enemy, delta, currentPlayerPosition, projectileManager) {
    const { distance, direction } = moveEnemy(enemy, delta, currentPlayerPosition);

    if (enemy.contactCooldown > 0) {
      enemy.contactCooldown -= delta;
    }
    if (enemy.throwCooldown > 0) {
      enemy.throwCooldown -= delta;
    }

    if (distance <= ENEMY_CONTACT_DISTANCE && enemy.contactCooldown <= 0) {
      enemy.contactCooldown = ENEMY_CONTACT_COOLDOWN;
      onPlayerHit?.({
        amount: ENEMY_CONTACT_DAMAGE,
        source: "melee",
        message: "A raider crashed into you. Break away."
      });
    }

    const canThrow =
      distance >= ENEMY_RANGED_MIN_DISTANCE &&
      distance <= ENEMY_RANGED_MAX_DISTANCE &&
      enemy.throwCooldown <= 0 &&
      enemy.windupTimer <= 0;

    if (canThrow) {
      enemy.windupTimer = ENEMY_THROW_WINDUP;
      enemy.state = "windup";
      onBrickIncoming?.({
        position: enemy.position.clone(),
        direction: direction.clone(),
        duration: ENEMY_BRICK_WARNING_TIME
      });
    }

    if (enemy.windupTimer > 0) {
      enemy.windupTimer -= delta;
      const progress = 1 - Math.max(enemy.windupTimer, 0) / ENEMY_THROW_WINDUP;
      updateThrowPose(enemy, progress);
      if (enemy.windupTimer <= 0) {
        const origin = enemy.position.clone();
        origin.y = 5.2;
        const throwDirection = currentPlayerPosition.clone().sub(origin);
        throwDirection.y = 0.16;
        projectileManager.fireEnemyBrick({
          origin,
          direction: throwDirection,
          speed: ENEMY_THROW_PROJECTILE_SPEED,
          arc: ENEMY_THROW_PROJECTILE_ARC,
          damage: ENEMY_THROW_DAMAGE
        });
        resetThrowTiming(enemy, rng);
      }
    } else {
      updateThrowPose(enemy, 0);
    }
  }

  return {
    update({ delta, playerPosition: currentPlayerPosition, playerHitCenter, playerRadius, projectileManager, isPlayerAlive }) {
      for (const enemy of enemies) {
        if (!enemy.active) {
          enemy.respawnTimer -= delta;
          if (enemy.respawnTimer <= 0 && isPlayerAlive) {
            respawnEnemy(enemy, currentPlayerPosition);
          }
          continue;
        }

        if (!isPlayerAlive) {
          updateThrowPose(enemy, 0);
          continue;
        }

        updateEnemy(enemy, delta, currentPlayerPosition, projectileManager);
      }

      if (!isPlayerAlive) {
        return;
      }

      for (const projectile of projectileManager.getActiveProjectiles()) {
        if (projectile.owner === "player") {
          for (const enemy of enemies) {
            if (!enemy.active) {
              continue;
            }
            const hitDistance = enemy.radius + projectile.radius;
            if (
              !segmentIntersectsSphere(
                projectile.previousPosition,
                projectile.mesh.position,
                getEnemyHitCenter(enemy),
                hitDistance
              )
            ) {
              continue;
            }
            enemy.health -= projectile.damage;
            updateHealthBar(enemy);
            projectileManager.consumeProjectile(projectile, "snowball");
            if (enemy.health <= 0) {
              enemy.active = false;
              enemy.mesh.visible = false;
              enemy.respawnTimer = ENEMY_RESPAWN_DELAY;
              onEnemyDefeated?.();
            }
            break;
          }
          continue;
        }

        const playerHitDistance = playerRadius + projectile.radius;
        if (
          !segmentIntersectsSphere(
            projectile.previousPosition,
            projectile.mesh.position,
            playerHitCenter,
            playerHitDistance
          )
        ) {
          continue;
        }
        projectileManager.consumeProjectile(projectile, "brick");
        onPlayerHit?.({
          amount: projectile.damage,
          source: "brick",
          message: "Brick hit. Move for cover."
        });
      }
    },
    dispose() {
      scene.remove(group);
    }
  };
}
