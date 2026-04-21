# Snowman Vs Trolls Redesign Plan

## Goal

Rebuild the existing browser game into a stronger 3D action experience with a darker action-comedy western identity. The player still controls a snowman in a procedurally generated snowfield, but the world should now feel like a frozen frontier under siege: crooked outposts, broken fences, wagon debris, lantern-lit trails, and trolls hurling bricks from range while closing in for pressure. The redesign must improve three areas equally:

- visual atmosphere and world presence
- combat depth and encounter readability
- procedural exploration and moment-to-moment pacing

## Product Direction

### Tone

- Genre feel: darker action-comedy western
- Visual blend: snowbound frontier town, haunted trail camp, exaggerated troll menace
- Mood target: moody dusk blizzards, sharp silhouettes, warm lantern accents, absurdly dangerous brick-throwing trolls

### Core Fantasy

- You are a stubborn snowman gunslinger-equivalent surviving a frozen troll raid
- Trolls feel like brutish frontier raiders who rip loose bricks from ruined structures and throw them at you
- The snowfield should read like a hostile frontier with landmarks, not just an arena with scattered props

## Experience Pillars

### 1. Stronger 3D Presence

- Replace the current mostly-generic snow arena feel with landmark-rich procedural layouts
- Add stronger vertical layering, silhouettes, weather, and set dressing so the world reads immediately
- Make the snowman, trolls, pickups, and projectiles more expressive and easier to parse in motion

### 2. Better Combat

- Keep the keyboard-only control contract unless implementation quality requires a small, justified change
- Preserve arrow-key movement, `WASD` aim/view direction, `Space` attack, and first-person or aerial view switching
- Expand enemy pressure beyond contact damage by adding brick throws, ranged telegraphs, and more readable threat timing
- Improve the player attack feel with clearer launch, travel, impact, and hit feedback

### 3. Better World And Pacing

- Make procedural runs feel like routes through a frontier battleground rather than one open bowl
- Support exploration through landmarks, short safe pockets, ranged threat zones, and pickup routes
- Keep the world readable enough that first-person and aerial modes both remain playable

## Recommended Stack

- Vite for local development and production builds
- Three.js for 3D rendering, lighting, cameras, meshes, particles, and simple effects
- Plain JavaScript modules and CSS for HUD and overlay systems

## Redesign Scope

### World Direction

The procedural map should shift toward a frozen western outpost theme:

- ruined brick chimneys and partial walls
- wagon wrecks and timber barricades
- lantern posts and warning signs
- fence lines and snow-buried paths
- clustered landmark pockets that imply a frontier settlement under attack

The map should still be navigable and generated per run, but each run should contain:

- a readable central staging area
- outer lanes or landmark pockets for exploration
- cover objects that matter against brick throws
- snow-pile routes that encourage movement under pressure

### Enemy Direction

Trolls should become more characterful and more dangerous:

- melee pressure still exists at close range
- ranged pressure comes from thrown bricks
- brick throws need readable wind-up and travel
- trolls should look rougher, heavier, and more western-raider themed

Reasonable scope for this pass:

- one upgraded troll type with both ranged and close-range behavior
- optional small behavior variation through timing, accuracy, or aggression values if it stays maintainable

### Player Direction

The snowman should still support the optional hat, but the full silhouette should feel stronger:

- clearer body proportions and face readability
- optional western-influenced hat styling
- stronger throw presentation
- better readability in first-person and aerial views

### Camera And Readability

Keep the current control scheme unless a targeted adjustment is required for quality. The redesign should specifically improve:

- projectile readability in both camera modes
- horizon line and landmark readability in aerial view
- first-person clarity when enemies throw bricks from range
- status messaging for incoming ranged danger and low ammo

## Stage Breakdown

### Stage 1: Redesign Planning

Owner: `project planner`

Deliverables:

- this redesign plan
- updated README that reflects the redesign direction at a high level

### Stage 2: Visual And UX Redesign Handoff

Owner: `Lead_UI_UX_Designer`

Allowed files:

- `docs/design/stage-2-redesign-handoff.md`

Scope:

- define the darker action-comedy western visual system
- specify updated HUD, overlay, status messaging, and camera mode presentation
- document the presentation treatment for brick threats, damage feedback, and pickup readability
- provide implementation-ready guidance for the runtime and UI surfaces

Out of scope:

- application source code
- build or runtime commands

### Stage 3: Environment And Presentation Rebuild

Owner: `developer`

Allowed files:

- `index.html`
- `src/styles.css`
- `src/ui/overlay.js`
- `src/ui/hud.js`
- `src/main.js`
- `src/game/Game.js`
- `src/game/constants.js`
- `src/game/world.js`
- `src/game/player.js`
- `src/game/pickups.js`

Scope:

- rebuild the page shell, overlay, and HUD to match the redesign handoff
- reshape the world generation toward a frozen western battlefield with stronger landmarks and cover
- improve lighting, atmosphere, set dressing, and player presentation
- preserve current controls while improving readability and camera feel
- keep systems ready for ranged combat integration

Out of scope:

- enemy brick-throw combat implementation
- final balancing and verification

### Stage 4: Combat Rebuild And Final Tuning

Owner: `developer`

Allowed files:

- `src/game/enemies.js`
- `src/game/projectiles.js`
- `src/game/Game.js`
- `src/game/constants.js`
- `README.md`

Scope:

- redesign troll behavior around brick throwing plus close-range pressure
- improve snowball feel, projectile readability, and impact feedback
- tune health, ammo, score, status messaging, and restart flow for the new encounter pacing
- update README with accurate final run instructions and verified commands
- run final verification

Out of scope:

- large structural changes to world generation created in Stage 3 unless required for integration

## File Structure

```text
.
├── index.html
├── package.json
├── vite.config.js
├── docs/
│   ├── implementation-plan.md
│   └── design/
│       └── stage-2-redesign-handoff.md
└── src/
    ├── main.js
    ├── styles.css
    ├── game/
    │   ├── Game.js
    │   ├── constants.js
    │   ├── world.js
    │   ├── player.js
    │   ├── enemies.js
    │   ├── projectiles.js
    │   └── pickups.js
    └── ui/
        ├── overlay.js
        └── hud.js
```

## System Implications

### `src/game/world.js`

- generate stronger landmark clusters rather than evenly scattered props
- reserve cover objects that can help against brick throws
- support traversal lanes and clearer encounter pockets

### `src/game/player.js`

- improve the snowman silhouette and first-person readability
- preserve hat selection while making it fit the new western tone

### `src/game/enemies.js`

- support brick wind-up, throw cooldowns, projectile aim, and melee fallback
- expose clearer combat events back to `Game`

### `src/game/projectiles.js`

- support distinct projectile behaviors for snowballs and troll bricks, or a clean abstraction that can represent both
- improve visible motion and impact handling

### `src/ui/hud.js`

- show clearer survival information under ranged pressure
- surface camera mode, ammo, health, score, and danger/status messaging without clutter

## Gameplay Rules

- Arrow keys move the snowman on the ground plane
- `W`, `A`, `S`, and `D` control view direction
- `Space` throws snowballs when ammo and cooldown allow
- `C` toggles first-person and aerial views
- `R` restarts the run
- Snow piles refill ammo
- Trolls threaten the player at range with bricks and at close range with contact attacks
- Defeating trolls increases score
- Restarting creates a fresh procedural frontier map

## Procedural Generation Plan

- Generate one seeded frontier map per run
- Blend open snow lanes with denser landmark pockets
- Use ruined brick structures, timber props, and paths to imply a western settlement layout
- Place cover and snow resources intentionally so the player can reposition under ranged fire
- Keep spawn safety around the player start while ensuring quick engagement

## Acceptance Criteria

### Visual And World Quality

- The game reads as a darker action-comedy western within seconds of starting
- The map contains strong visual landmarks, cover, and frontier-themed set dressing
- Each run feels noticeably different while preserving readability and navigability

### Combat Quality

- Trolls can throw bricks at the player with visible telegraphing and readable flight
- Trolls still apply close-range pressure
- Snowball throwing feels responsive and clearly communicates hits or misses
- Combat remains understandable in both first-person and aerial views

### UI And Readability

- The overlay and HUD reflect the updated tone without hiding critical action
- The player can easily read health, ammo, score, camera mode, and danger/restart status
- Brick threats and ammo scarcity are communicated clearly

### Technical Delivery

- `npm install` succeeds
- `npm run build` succeeds
- The game remains playable as a web-based Vite project

## Risks And Assumptions

- A true end-to-end art overhaul is out of scope, so the redesign should rely on stronger composition, materials, lighting, animation cues, and prop silhouettes rather than custom asset pipelines
- Adding ranged enemy attacks increases readability demands, especially in first-person mode
- The current keyboard-only control scheme is retained by default, but minor presentation or feedback changes may be needed to keep combat fair
- Three.js chunk-size warnings may remain acceptable if runtime performance and grading expectations are met
