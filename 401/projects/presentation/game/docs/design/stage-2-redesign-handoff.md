# Stage 2 Redesign Handoff

## Scope Compliance

This handoff stays within the `Lead_UI_UX_Designer` role boundary. It defines the darker action-comedy western presentation for the redesigned game and does not modify implementation files.

## Experience Direction

The game should feel like a cursed frontier skirmish at blue-hour dusk: a lonely snowman holding ground in a half-buried western outpost while troll raiders rip bricks from ruined structures and throw them through the storm. The tone should be threatening but slightly absurd, with readable silhouettes and stylized menace instead of grim realism.

### Tone Goals

- Darker, but still playful enough for exaggerated troll behavior
- Western frontier identity visible in props, lighting, and UI language
- Readable combat over visual noise
- Strong sense of place from the first frame

## Visual System

### Palette

- Dusk sky: `#7c93ad`
- Storm blue: `#40576a`
- Snow highlight: `#edf4f7`
- Dirty snow shadow: `#9caab2`
- Charcoal timber: `#2c241f`
- Brick red: `#8b4338`
- Rust brass: `#b78642`
- Lantern gold: `#f0bf66`
- Danger ember: `#c85a48`
- Frosted panel: `rgba(15, 23, 29, 0.58)`
- Cold border: `rgba(237, 244, 247, 0.18)`

### Lighting

- Use a dusky ambient base with cold blue fog
- Add warm lantern pockets near landmarks and the player’s staging area
- Keep enemies readable with rim light or contrast edges against the snowfield
- Brick projectiles should catch warmer highlights than snowballs so threats read instantly

### Materials

- Snow: matte with soft specular shimmer, not glossy ice
- Timber: rough, near-black wood with pale frost on top edges
- Brick: worn red-brown with chipped corners and snow dust
- Metal accents: dull brass and iron, used sparingly on UI and props

### Silhouette Priorities

- Snowman: broad stacked body, compact western hat option, clear scarf or face accents if feasible
- Trolls: heavy shoulders, thick arms, uneven gait, obvious throwing arm silhouette
- Bricks: chunky rectangular shape, never visually confused with snowballs
- Snow piles: low rounded mounds with bright, clean snow value so they read as safe resources

## World Composition Guidance

The world should read like a damaged frontier stop rather than a blank arena. The procedural generator should favor a few memorable clusters instead of evenly scattering props.

### Landmark Kit

- Broken brick chimney remains
- Partial saloon or outpost wall fragments
- Wagon wrecks with tilted wheels
- Timber barricades and fence lines
- Lantern posts marking paths or cover pockets
- Warning signs and half-buried crates

### Composition Rules

- Keep a readable central yard for the player start
- Put stronger landmarks on the outer ring to draw exploration
- Build short cover chains rather than single isolated props
- Leave clear lanes between cover groups for movement and projectile tracking
- Avoid filling the skyline with too many equal-height props; one or two tall silhouettes per cluster is enough

### Atmosphere

- Light blowing snow should drift across the map continuously
- Use fog density to compress distance without hiding threats
- Warm lantern accents should create navigational anchors, not cozy safety everywhere

## Player Presentation

### Snowman

- Keep the snowman cute enough to sustain the action-comedy tone
- Improve face readability so first-person and close aerial shots still feel characterful
- Throw animation and projectile origin should feel decisive, more like a frontier quick-draw than a soft toss

### Hat Choice

Present the hat choice as a western identity choice, not a generic on/off toggle.

- Section label: `Trail Hat`
- Option 1: `Hat On`
- Option 2: `Bare Frost`
- Supporting note: `A frontier silhouette or the clean snowman look.`

The hat should feel like a compact western trail hat with a slightly curled brim rather than a formal top hat.

## Overlay And Page Shell

### Shell Treatment

- Full-screen game surface with the UI floating as dark frosted brass-trimmed panels
- Title treatment should feel poster-like, not arcade neon
- Controls legend remains visible but compact and low-profile

### Start Overlay Structure

1. Eyebrow
2. Title
3. One-sentence pitch
4. Hat choice block
5. Camera note
6. Controls legend
7. Primary action

### Recommended Copy

- Eyebrow: `Frozen Frontier Alert`
- Title: `Snowman Vs Trolls`
- Body: `Hold the frontier, gather fresh powder, and knock down raiders before the bricks start flying.`
- Camera note: `Switch between snowman-eyes and aerial lookout at any time.`
- Primary button: `Ride Into The Storm`

## HUD Treatment

The HUD should feel like survival gear nailed onto the viewport, not a sci-fi dashboard.

### Layout

- Top-left: health and ammo chips
- Top-center: camera mode chip plus view-toggle button
- Top-right: score chip
- Bottom-center: compact controls strip
- Lower-center: transient warning and restart text

### Label Style

- Health: `Fortitude`
- Ammo: `Snowballs`
- Score: `Bounty`
- First-person mode: `Snowman Eyes`
- Aerial mode: `Trail Overlook`
- Camera button: `Switch View`

### Surface Behavior

- Chips should use dark translucent panels with brass borders
- Danger states can push the border toward ember red
- Status text should appear on a narrow center rail, not a giant modal panel

## Combat Readability Guidance

### Troll Brick Throws

- Every brick throw needs a visible wind-up pose before release
- Use a warm danger accent on the troll’s throwing arm or a short anticipatory pose rather than a large fantasy glow
- Bricks should spin minimally; too much spin hurts readability
- Brick flight should feel heavy, slightly arcing, and fast enough to threaten
- Impacts should kick up dirty snow and small brick fragments

### Snowball Throws

- Snowballs should stay brighter and cleaner than bricks
- Give snowballs a brief cold trail or burst on impact
- Successful hits should read instantly through enemy flinch, bright hit puff, or both

### Damage And Warning Messaging

- Low health: increase ember accents on the Fortitude chip and status rail
- Low ammo: pulse the Snowballs chip subtly and show concise pickup-directed text
- Incoming ranged danger: prefer short warnings such as `Brick incoming` or `Move for cover`
- Avoid stacking multiple long messages; only the most important warning should hold the center rail

### Camera Considerations

- In first-person, incoming bricks need stronger peripheral readability through contrast and motion, not oversized UI indicators
- In aerial mode, preserve horizon clarity so projectile arcs remain readable against the ground
- If threat visibility becomes weak in first-person, use a brief vignette pulse or directional damage emphasis before adding more HUD clutter

## Controls Legend Treatment

The control strip should remain always visible but visually compressed.

- `Arrows` move
- `WASD` aim view
- `Space` throw
- `C` switch view
- `R` restart

Render key labels as inset brass tabs with muted dark backgrounds instead of bright rounded pills.

## Motion Guidance

- Overlay enters with a short upward drift and fade
- Buttons and toggles should feel weighty, not bouncy
- HUD warnings can slide or fade in quickly, then settle
- Camera-mode switches should feel crisp; avoid long transitions that hurt combat readability

## Accessibility Guidance

- Keep text contrast high against snow-heavy backgrounds
- Do not rely on red alone for danger; pair color with text and shape change
- Maintain clear focus rings on hat-choice controls, start button, and camera toggle
- Keep control legends readable on smaller laptop screens
- Reserve center-screen overlays for short warnings only so active threats stay visible

## Implementation Guidance For Developer

The next role should implement the redesign across these areas:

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

Recommended module boundaries:

- Overlay module owns the start presentation, hat choice, and tone-setting copy
- HUD module owns runtime chips, danger/status rail, and camera toggle presentation
- World/player modules express the western frontier identity primarily through composition, lighting, and silhouette
- Combat-event surfaces should expose hooks for later brick warnings and impact messaging without hardcoding combat logic into the HUD

Recommended UI API direction:

- `createStartOverlay({ onStart })`
- `getSelectedHat()`
- `hideStartOverlay()`
- `createHud({ onToggleCamera })`
- `setHudState({ health, ammo, score, cameraMode, statusText, dangerLevel })`

`dangerLevel` is optional, but useful if the runtime wants a simple visual switch for low health or incoming-pressure states.

## Risks And Assumptions

- The darker western tone depends heavily on lighting and prop composition; if the runtime keeps broad flat daylight, the redesign will miss even with better UI.
- First-person ranged readability may need one small assistive effect beyond pure world rendering.
- Because this is still a lightweight browser game, the western identity should come from silhouette, color, and landmark composition rather than dense prop counts.

## Implementation Boundaries

- This handoff is presentation and UX guidance only.
- It does not authorize UI-only polish without corresponding world/combat readability improvements.
- The next role should preserve keyboard controls unless a targeted quality issue forces a documented adjustment.

Ready for: developer
