# Control / Camera / Hit-Fix Handoff

## Scope

This handoff covers three bounded gameplay fixes for the current redesigned build:

- swap movement and look controls so `WASD` moves and arrow keys aim
- correct first-person camera behavior
- make projectile hits forgiving enough to catch pass-through overlaps

## Control Contract

After this fix, the control scheme should be:

- `W`, `A`, `S`, `D`: move the snowman on the ground plane
- Arrow keys: change view direction
- `Space`: throw a snowball
- `C`: switch camera mode
- `R`: restart

Implementation note:

- only the input mapping should change; movement should still be relative to the current facing/aim direction, and aiming should remain independent from movement
- update any visible control text in UI files to match, but the gameplay-side mapping belongs in `src/game/Game.js`

## First-Person Camera Correction

### Likely Cause

The current first-person view appears to reuse the same smoothed camera interpolation used by aerial mode and anchors the eye target at a generic `CAMERA_EYE_HEIGHT` point instead of a head-forward camera socket. That combination can make first-person feel detached, floaty, or slightly behind the snowman’s real look direction.

### Concrete Correction Guidance

- add an explicit first-person camera anchor on the player model in `src/game/player.js`
- the anchor should sit slightly forward from the face, near the eye line, rather than at the center of the body stack
- keep a separate first-person look target derived from the same anchor plus the look direction
- in `src/game/Game.js`, use a much tighter or direct camera snap for first-person mode instead of the full aerial smoothing path
- keep aerial smoothing, but treat first-person as a different camera behavior with minimal lag
- ensure the snowman body/hat visibility logic still prevents self-occlusion in first-person

Recommended practical rule:

- aerial mode keeps the current smoothed chase behavior
- first-person mode either snaps directly each frame or uses a much higher smoothing constant so the camera stays locked to the head

## Forgiving Projectile Hit Registration

### Current Problem

The current collision approach checks projectile distance only at the projectile’s current frame position. Fast snowballs and bricks can move from one side of a target to the other between frames and never register.

### Concrete Correction Guidance

- keep per-projectile previous position data in `src/game/projectiles.js`
- on each update, preserve both the previous world position and the new world position for every projectile
- in `src/game/enemies.js`, replace point-only hit checks with swept checks against the segment from previous position to current position
- for troll hits:
  - test the projectile movement segment against a sphere centered on the troll position
  - use `enemy.radius + projectile.radius` as the collision radius
- for player hits:
  - test the brick segment against a sphere centered on the player camera/body target
  - use player radius plus projectile radius
- if the segment intersects or passes through the target sphere at any point during the frame, count it as a hit immediately

Recommended implementation shape:

- add a helper such as `segmentIntersectsSphere(start, end, center, radius)`
- store `previousPosition` on each projectile before movement
- use the swept segment for hit tests before removing expired projectiles

This is the minimum reliable fix for tunneling without introducing a full physics system.

## Developer Stage Recommendation

Recommended file ownership for the implementation stage:

- `src/game/Game.js`
- `src/game/player.js`
- `src/game/enemies.js`
- `src/game/projectiles.js`
- `src/ui/overlay.js`
- `src/ui/hud.js`
- `README.md`

Reasoning:

- `Game.js` owns input mapping and camera mode behavior
- `player.js` should expose a better first-person camera anchor
- `enemies.js` and `projectiles.js` own hit registration and projectile movement data
- `overlay.js`, `hud.js`, and `README.md` should be updated only for control text parity if the developer stage includes user-facing text changes

## Risks And Assumptions

- first-person feel may improve substantially from the camera-anchor and smoothing split alone, but a small FOV or near-plane adjustment may still be useful if clipping persists
- swept sphere checks will make hits more forgiving, which matches the request, but can slightly increase perceived projectile size during edge cases
- if the player collision center is chosen too low, brick hits may still feel inconsistent in first-person; use the snowman’s upper body / eye-line region rather than ground origin

Ready for: developer
