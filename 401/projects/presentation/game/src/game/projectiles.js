import * as THREE from "three";

import {
  BRICK_PROJECTILE_LIFETIME,
  BRICK_PROJECTILE_MAX_DISTANCE,
  BRICK_PROJECTILE_RADIUS,
  PROJECTILE_ARC,
  PROJECTILE_DAMAGE,
  PROJECTILE_EFFECT_LIFETIME,
  PROJECTILE_LIFETIME,
  PROJECTILE_MAX_DISTANCE,
  PROJECTILE_RADIUS,
  PROJECTILE_SPEED
} from "./constants.js";

function createSnowballMesh() {
  const group = new THREE.Group();

  const core = new THREE.Mesh(
    new THREE.SphereGeometry(PROJECTILE_RADIUS, 16, 16),
    new THREE.MeshStandardMaterial({
      color: 0xf8fbff,
      emissive: 0xeaf5fb,
      emissiveIntensity: 0.22,
      roughness: 0.68
    })
  );
  core.castShadow = true;
  group.add(core);

  const halo = new THREE.Mesh(
    new THREE.SphereGeometry(PROJECTILE_RADIUS * 1.45, 14, 14),
    new THREE.MeshBasicMaterial({
      color: 0xdff4ff,
      transparent: true,
      opacity: 0.18
    })
  );
  group.add(halo);

  group.userData = { core, halo };
  return group;
}

function createBrickMesh() {
  const group = new THREE.Group();

  const brick = new THREE.Mesh(
    new THREE.BoxGeometry(1.22, 0.72, 0.8),
    new THREE.MeshStandardMaterial({
      color: 0x8b4338,
      emissive: 0x54251c,
      emissiveIntensity: 0.3,
      roughness: 0.9
    })
  );
  brick.castShadow = true;
  group.add(brick);

  const edge = new THREE.Mesh(
    new THREE.BoxGeometry(1.3, 0.08, 0.88),
    new THREE.MeshBasicMaterial({
      color: 0xf0bf66,
      transparent: true,
      opacity: 0.14
    })
  );
  edge.position.y = 0.42;
  group.add(edge);

  group.userData = { brick, edge };
  return group;
}

function createImpactMesh(kind) {
  if (kind === "brick") {
    return new THREE.Mesh(
      new THREE.IcosahedronGeometry(1.1, 0),
      new THREE.MeshBasicMaterial({
        color: 0xc85a48,
        transparent: true,
        opacity: 0.46
      })
    );
  }

  return new THREE.Mesh(
    new THREE.SphereGeometry(1.2, 12, 12),
    new THREE.MeshBasicMaterial({
      color: 0xf4fbff,
      transparent: true,
      opacity: 0.3
    })
  );
}

function cloneVector(vector) {
  return vector.clone ? vector.clone() : new THREE.Vector3(vector.x, vector.y, vector.z);
}

export function createProjectileManager({ scene }) {
  const projectileGroup = new THREE.Group();
  const effectsGroup = new THREE.Group();
  scene.add(projectileGroup);
  scene.add(effectsGroup);

  const projectiles = [];
  const effects = [];

  function spawnImpact(position, kind) {
    const mesh = createImpactMesh(kind);
    mesh.position.copy(position);
    effectsGroup.add(mesh);
    effects.push({
      mesh,
      kind,
      lifetime: PROJECTILE_EFFECT_LIFETIME
    });
  }

  function destroyProjectile(projectile, impactKind = null) {
    if (!projectile.active) {
      return;
    }
    projectile.active = false;
    projectileGroup.remove(projectile.mesh);
    if (impactKind) {
      spawnImpact(projectile.mesh.position, impactKind);
    }
  }

  function firePlayerSnowball({ origin, direction }) {
    const mesh = createSnowballMesh();
    mesh.position.copy(origin);
    projectileGroup.add(mesh);

    const projectile = {
      mesh,
      active: true,
      owner: "player",
      kind: "snowball",
      radius: PROJECTILE_RADIUS,
      damage: PROJECTILE_DAMAGE,
      velocity: direction.clone().normalize().multiplyScalar(PROJECTILE_SPEED),
      traveled: 0,
      lifetime: PROJECTILE_LIFETIME,
      gravity: PROJECTILE_ARC,
      previousPosition: cloneVector(origin),
      expiredImpactKind: null
    };
    projectiles.push(projectile);
    return projectile;
  }

  function fireEnemyBrick({ origin, direction, speed, arc, damage }) {
    const mesh = createBrickMesh();
    mesh.position.copy(origin);
    mesh.rotation.set(Math.random() * 0.2, Math.random() * Math.PI, Math.random() * 0.2);
    projectileGroup.add(mesh);

    const velocity = direction.clone().normalize().multiplyScalar(speed);
    velocity.y += arc;

    const projectile = {
      mesh,
      active: true,
      owner: "enemy",
      kind: "brick",
      radius: BRICK_PROJECTILE_RADIUS,
      damage,
      velocity,
      traveled: 0,
      lifetime: BRICK_PROJECTILE_LIFETIME,
      gravity: 13.5,
      previousPosition: cloneVector(origin),
      expiredImpactKind: null
    };
    projectiles.push(projectile);
    return projectile;
  }

  return {
    fire(args) {
      return firePlayerSnowball(args);
    },
    fireEnemyBrick(args) {
      return fireEnemyBrick(args);
    },
    update(delta) {
      for (const projectile of projectiles) {
        if (!projectile.active) {
          continue;
        }

        projectile.previousPosition.copy(projectile.mesh.position);
        projectile.velocity.y -= projectile.gravity * delta;
        const step = projectile.velocity.clone().multiplyScalar(delta);
        projectile.mesh.position.add(step);
        projectile.traveled += step.length();
        projectile.lifetime -= delta;

        if (projectile.kind === "brick") {
          projectile.mesh.rotation.x += delta * 1.8;
          projectile.mesh.rotation.z += delta * 1.25;
        } else {
          projectile.mesh.rotation.x += delta * 8;
          projectile.mesh.rotation.z += delta * 5;
        }

        const fade =
          projectile.kind === "brick"
            ? THREE.MathUtils.clamp(projectile.lifetime / BRICK_PROJECTILE_LIFETIME, 0.15, 1)
            : THREE.MathUtils.clamp(projectile.lifetime / PROJECTILE_LIFETIME, 0.18, 1);
        projectile.mesh.children.forEach((child) => {
          if (child.material && "opacity" in child.material) {
            child.material.opacity = Math.min(child.material.opacity, fade);
          }
        });

        const maxDistance = projectile.kind === "brick" ? BRICK_PROJECTILE_MAX_DISTANCE : PROJECTILE_MAX_DISTANCE;
        const groundHit = projectile.mesh.position.y <= (projectile.kind === "brick" ? 0.9 : 1.2);
        if (projectile.lifetime <= 0 || projectile.traveled >= maxDistance || groundHit) {
          projectile.expiredImpactKind = projectile.kind;
        }
      }

      for (const effect of effects) {
        effect.lifetime -= delta;
        const progress = 1 - effect.lifetime / PROJECTILE_EFFECT_LIFETIME;
        effect.mesh.scale.setScalar(1 + progress * (effect.kind === "brick" ? 1.3 : 0.9));
        if (effect.mesh.material && "opacity" in effect.mesh.material) {
          effect.mesh.material.opacity = Math.max(0, 0.42 - progress * 0.42);
        }
        effect.mesh.position.y += delta * (effect.kind === "brick" ? 0.9 : 0.5);
      }

      for (let index = effects.length - 1; index >= 0; index -= 1) {
        if (effects[index].lifetime > 0) {
          continue;
        }
        effectsGroup.remove(effects[index].mesh);
        effects.splice(index, 1);
      }
    },
    getActiveProjectiles() {
      return projectiles.filter((projectile) => projectile.active);
    },
    consumeProjectile(projectile, impactKind = projectile.kind) {
      destroyProjectile(projectile, impactKind);
    },
    finalizeExpiredProjectiles() {
      for (const projectile of projectiles) {
        if (!projectile.active || !projectile.expiredImpactKind) {
          continue;
        }
        destroyProjectile(projectile, projectile.expiredImpactKind);
      }
    },
    dispose() {
      for (const projectile of projectiles) {
        destroyProjectile(projectile);
      }
      for (const effect of effects) {
        effectsGroup.remove(effect.mesh);
      }
      effects.length = 0;
      scene.remove(projectileGroup);
      scene.remove(effectsGroup);
    }
  };
}
