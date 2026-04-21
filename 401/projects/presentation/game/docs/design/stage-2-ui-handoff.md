# Stage 2 UI Handoff

## Scope Compliance

This handoff stays within the `Lead_UI_UX_Designer` role boundary. No implementation files were modified. This document defines the UI shell, overlay, HUD, and presentation requirements for the implementation role.

## Experience Direction

The game should open on a snowstorm-lit staging scene that feels playable before the player clicks anything. The page should not look like a generic game jam overlay. Use a cold daylight palette with warm brass accents for controls and status surfaces.

### Visual Tone

- Snowfield atmosphere: pale ice blue, overcast white, steel blue shadows
- UI accents: brass, cranberry red, dark pine
- Shape language: rounded cards with beveled edges, frosted panels, compact status badges
- Motion: soft fade and slight rise for overlay entry, quick press feedback on toggles and buttons

## Layout Spec

### Page Shell

- Full-viewport canvas region centered in the page
- Persistent top-left game title badge: `Snowman Vs Trolls`
- Bottom-center compact controls strip visible before the game starts and during play
- HUD anchored around the viewport edges so the center remains unobstructed

### Start Overlay

The overlay should appear immediately on load above the canvas with the following structure:

1. Title block
2. One-sentence pitch
3. Hat choice control
4. Camera-mode note
5. Controls legend
6. Primary `Start Game` button

#### Overlay Copy

- Eyebrow: `Snowfront Defense`
- Title: `Snowman Vs Trolls`
- Body: `Roam a fresh snowfield, gather powder, and keep the trolls back with fast throws.`
- Hat label: `Snowman Hat`
- Hat options:
  - `Classic Hat On`
  - `No Hat`
- Camera note: `Swap between snowman-eye and aerial views anytime.`
- Primary action: `Start Game`

### HUD

The in-game HUD should include:

- Top-left: health and ammo chips
- Top-center: camera mode chip and clickable camera toggle button
- Top-right: score chip
- Bottom-center: compact controls legend
- Center-bottom: transient status text for restart or warnings

#### HUD Labels

- Health: `Health`
- Ammo: `Snowballs`
- Score: `Score`
- Camera mode values:
  - `Snowman Eyes`
  - `Aerial View`
- Camera toggle button label: `Switch View`

## Interaction Spec

### Hat Choice

- Default selection: hat enabled
- Control type: segmented toggle or pill radio group
- Selection state must be obvious before the player starts

### Camera Toggle

- Provide both a clickable button and a displayed keyboard shortcut hint: `C`
- Button should visually indicate the active mode
- The HUD text should update immediately when the mode changes

### Controls Legend

Always show the exact scheme:

- `Arrows` move
- `WASD` aim view
- `Space` throw
- `C` switch view

## Accessibility Guidance

- Maintain strong contrast on frosted panels against the bright snow background
- Use visible focus rings for the hat selector, start button, and camera toggle
- Avoid placing critical text over the center of the canvas
- Keep interactive targets large enough for trackpads and touchpads
- Do not rely on color alone to communicate selected state

## Design Tokens

### Color

- Background sky: `#cfe6f5`
- Snow surface: `#eef7fb`
- Shadow blue: `#7c99ac`
- Pine ink: `#17313d`
- Brass accent: `#c89a3d`
- Cranberry accent: `#b74a57`
- Frost glass: `rgba(244, 251, 255, 0.76)`
- Border ice: `rgba(23, 49, 61, 0.14)`

### Type

- Display: `"Bricolage Grotesque", "Trebuchet MS", sans-serif`
- Body: `"Plus Jakarta Sans", "Trebuchet MS", sans-serif`
- Labels should be slightly condensed and uppercase where used for chips

### Spacing And Surface

- Panel radius: `24px`
- Chip radius: `999px`
- Primary panel padding: `24px`
- HUD gap: `12px`
- Frost blur: `18px`

## Implementation Boundary For Developer

The next role should implement only the following UI files using this spec:

- `index.html`
- `src/styles.css`
- `src/ui/overlay.js`
- `src/ui/hud.js`

Recommended integration surface:

- `createStartOverlay({ onStart })`
- `getSelectedHat()`
- `hideStartOverlay()`
- `createHud({ onToggleCamera })`
- `setHudState({ health, ammo, score, cameraMode, status })`

The developer may adjust exact function names, but the separation should remain:

- overlay module owns start/restart shell
- HUD module owns status rendering and camera toggle UI
- gameplay modules should only push state into the HUD, not own DOM layout

## Risks And Assumptions

- First-person mode may need a stronger warning label or vignette later if users feel disoriented.
- If custom fonts are undesirable for startup speed, fall back to the provided system-safe stack while keeping the same sizing and weight hierarchy.
- The centered control legend must stay compact so it does not obscure action in aerial view.

Ready for: developer
