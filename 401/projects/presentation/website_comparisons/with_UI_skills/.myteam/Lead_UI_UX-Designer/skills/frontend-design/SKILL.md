---
name: frontend-design
description: >
  Create distinctive, production-grade frontend interfaces with high design
  quality. Use this skill when the user asks to build web components, pages,
  applications, posters, dashboards, or any visual UI in HTML, CSS, JSX, or
  React. Generates creative, polished code that avoids generic AI aesthetics.
version: 1.0
---

# Frontend Design Skill

This skill guides the creation of distinctive, production-grade frontend
interfaces. The goal is not just code that renders correctly — it is
interfaces that are functional, memorable, and feel genuinely designed
for their specific context.

---

## Step 1 — Think Before You Build

Before writing any code, answer these four questions. Do not skip this step.
Every bad interface is the result of skipping this step.

**Purpose:** What problem does this interface solve? Who uses it?
Not what the feature does — what job is the user hiring this interface to do?

**Tone:** Pick one extreme and commit fully:
brutally minimal · maximalist · retro-futuristic · organic/natural ·
luxury/refined · playful/toy-like · editorial/magazine · brutalist/raw ·
art deco/geometric · soft/pastel · industrial/utilitarian · dark precision

Do not blend directions. Do not hedge. One world, fully realized.

**Constraints:** Framework requirements, performance needs, accessibility
requirements, browser targets.

**Differentiation:** What is the one thing someone will remember about this
interface? If the answer is "nothing in particular" — the design has failed
before it started.

---

## Step 2 — Commit to the Aesthetic Direction

This is the decision that determines whether the interface is memorable or
forgettable. Match the aesthetic to the emotional target and the audience.

| Emotional Target | Audience | Direction |
|---|---|---|
| Calm, trustworthy | General consumers | Warm & organic |
| Powerful, in control | Power users, developers | Dark & precision |
| Focused, efficient | Professionals | Refined minimalism |
| Playful, safe | Casual users, beginners | Soft & playful |
| Authoritative, serious | Enterprise, legal, finance | Bold editorial |
| Memorable, distinctive | Creatives, enthusiasts | Retro / nostalgic |
| Exclusive, premium | Luxury buyers | Refined luxury |
| No-nonsense, fast | Technical operators | Utilitarian / systems |

### Direction Reference

**Warm & Organic**
Colors: cream, terracotta, clay, sage, forest, sand
Fonts: Fraunces, Lora, Playfair Display + DM Sans or Nunito
Textures: subtle grain, natural gradients, soft shadows
Feel: a well-loved notebook, a thoughtfully designed café

**Dark & Precision**
Colors: deep navy or near-black, electric amber or ice-blue accent
Fonts: Orbitron, Rajdhani, or Syne + Share Tech Mono or JetBrains Mono
Textures: frosted glass, subtle glow, scanlines for terminal
Feel: Bloomberg terminal, precision instrument

**Refined Minimalism**
Colors: white dominant, one restrained accent, slate text hierarchy
Fonts: Lora or Cormorant (serif) + clean geometric sans
Textures: generous whitespace, hairline borders, micro-shadows only
Feel: premium print publication, Apple product page

**Soft & Playful**
Colors: pastels — lavender, peach, mint — with one saturated accent
Fonts: Nunito, Fredoka, or Quicksand
Textures: rounded corners everywhere, spring animations, illustrated empty states
Feel: Duolingo, a well-designed children's app

**Bold Editorial**
Colors: high contrast — black/white + one aggressive accent
Fonts: Bebas Neue, Anton, or heavy Syne + body sans
Textures: large type moments, asymmetric layouts, diagonal elements
Feel: magazine cover, Pentagram-designed brand identity

**Retro / Nostalgic**
Colors: era-specific — phosphor green, Y2K chrome, 70s earth tones
Fonts: VT323, Press Start 2P for terminal; period-appropriate otherwise
Textures: scanlines, grain, dither patterns, deliberate imperfection
Feel: deeply specific to a cultural moment

**Utilitarian / Systems**
Colors: neutral backgrounds, semantic color for status only
Fonts: IBM Plex Mono, JetBrains Mono, or Geist Mono throughout
Textures: dense information, tight spacing, monochrome
Feel: professional trading terminal, server monitoring dashboard

### The Commitment Rule

Once direction is chosen, every decision — color, font, spacing, border-radius,
shadow, animation easing, component shape — must serve that direction.
No exceptions. The moment you start making exceptions, the aesthetic becomes generic.

---

## Step 3 — Implement with Precision

The code must be:
- **Production-grade and functional** — all states work, no broken interactions
- **Visually striking and memorable** — passes the identity test (see below)
- **Cohesive** — every element belongs to the same aesthetic world
- **Meticulously refined** — spacing, alignment, and hierarchy are intentional

### Typography
→ See `typography/SKILL.md` for full guidance.
Short version: pair a distinctive display font with a refined body font.
Never use Arial, Inter, Roboto, or system fonts as primary typefaces.
Import from Google Fonts.

### Color
→ See `color/SKILL.md` for full guidance.
Short version: commit to a palette, define everything as CSS variables,
use the accent color sparingly (5–10% of surface area).

### Motion
→ See `motion/SKILL.md` for full guidance.
Short version: animate 4 key moments only — entry, state transition,
feedback, attention. CSS-only preferred.

### Spatial Composition
Unexpected layouts. Asymmetry. Grid-breaking elements.
Generous negative space OR controlled density — never both, never neither.
Establish a grid, then break it in exactly one or two intentional places.

### Backgrounds & Atmosphere
Never default to flat solid colors.
Use: gradient meshes, noise textures, geometric patterns, layered
transparencies, dramatic shadows, decorative borders, grain overlays.
Create a world, not a canvas.

---

## Step 4 — Never Do These Things

- Purple gradients on white backgrounds (the most overused AI aesthetic)
- Inter, Roboto, Arial, or system fonts as the primary typeface
- Generic card grids with no compositional tension
- "AI product" clichés: glowing orbs, blue-on-dark circuit patterns, floating particles
- Equal visual weight on all elements — hierarchy must be obvious
- Any layout that could belong to 10 other products with the logo swapped
- The same font pairing used in a previous design in this session
- Space Grotesk (overused in AI interfaces)

---

## Step 5 — Quality Gates

Before delivering, pass every gate:

**Functional completeness**
- [ ] All states: default, hover, active, empty, loading, error
- [ ] All interactions work end-to-end
- [ ] No broken layouts at edge-case content lengths

**Aesthetic integrity**
- [ ] One clear direction, executed without exceptions
- [ ] Two fonts, consistent hierarchy, no system fonts
- [ ] All colors as CSS variables, none hardcoded twice
- [ ] Animations feel considered, not decorative

**The Identity Test**
Ask: "Would a designer immediately know what aesthetic world this belongs to?"
If yes — ship. If "it looks like a SaaS tool" — return to Step 2.

**The Swap Test**
Ask: "Could I swap the logo and use this for a different product?"
If yes — it is a template, not a design. Return to Step 2.

**The Hierarchy Test**
Ask: "What is the most important action on this screen?"
If not immediately obvious — the layout has failed. Fix before shipping.

---

## Code Standards

```css
/* Always start with this reset */
*, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }

/* All design tokens as custom properties */
:root {
  --accent: ...;
  --bg: ...;
  --radius: ...;
  /* etc */
}

/* Fonts imported at top of CSS string */
@import url('https://fonts.googleapis.com/css2?family=...&display=swap');

/* Prefer gap over margin in flex/grid */
.container { display: flex; gap: 12px; }

/* Always style scrollbars */
.scroll::-webkit-scrollbar { width: 4px; }
.scroll::-webkit-scrollbar-thumb { background: var(--border); border-radius: 4px; }
```

```jsx
// Single file unless complexity demands otherwise
// All styles in template literal injected via <style>{css}</style>
// No localStorage, no external state libraries
// Realistic sample data pre-loaded — never empty arrays, never lorem ipsum
// Simulate async with setTimeout to demonstrate full interaction model

export default function ComponentName() {
  const [state, setState] = useState(initialValue);
  const ref = useRef(null);

  useEffect(() => {
    const timer = setTimeout(() => {}, 1000);
    return () => clearTimeout(timer); // always clean up
  }, []);

  return (
    <>
      <style>{css}</style>
      <div className="app">...</div>
    </>
  );
}
```

---

## Related Skills

| Need | Skill File |
|---|---|
| Font pairing & type scale | `typography/SKILL.md` |
| Palette construction | `color/SKILL.md` |
| Animations & transitions | `motion/SKILL.md` |
| Component patterns & CSS | `components/SKILL.md` |
| Accessibility audit | `accessibility/SKILL.md` |