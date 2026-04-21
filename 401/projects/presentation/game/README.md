# Snowman Vs Trolls

A darker action-comedy western 3D browser game built with Vite and Three.js. You play as a snowman holding a frozen frontier yard against troll raiders, gathering powder from snow piles while the trolls throw bricks from ruined outpost cover.

## Features

- Procedurally generated frozen-frontier map with chimneys, wagons, barricades, lantern posts, and cover lanes
- Optional western-style trail hat for the snowman at the start of each run
- `WASD` movement with arrow-key aim control in both first-person and aerial camera modes
- Snowball combat with brighter projectile feedback and stronger hit readability
- Troll raiders that throw bricks from range, then pressure up close
- Snow-pile ammo loop, health pressure, score tracking, and fresh-map restart flow

## Controls

- `W`, `A`, `S`, `D`: move
- Arrow keys: aim view
- `Space`: throw a snowball
- `C`: switch between snowman-eyes and trail-overlook views
- `R`: restart on a fresh procedural run

## Run Locally

1. Install dependencies:

   ```bash
   npm install
   ```

2. Start the dev server:

   ```bash
   npm run dev
   ```

3. Build the production bundle:

   ```bash
   npm run build
   ```

## Verified

- `node --check src/game/constants.js`
- `node --check src/game/enemies.js`
- `node --check src/game/projectiles.js`
- `node --check src/game/Game.js`
- `npm run build`

## Notes

- Brick throws are tuned to be readable in both first-person and aerial modes through a visible wind-up, heavier projectile shape, and stronger warning messaging.
- Every restart generates a fresh frontier layout.
- The production build currently emits a large client chunk warning because Three.js ships in the main bundle, but the build succeeds.
