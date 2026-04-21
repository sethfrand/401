---
name: color
description: >
  All decisions about color palettes, theme construction, CSS custom properties,
  dark/light modes, semantic color, contrast, and color expression in UI
  interfaces. Use whenever building or auditing the color system of any interface.
version: 1.0
---

# Color Skill

Color is the fastest way to communicate the emotional world of a product.
The dominant background color sets the entire mood before the user reads a
single word. Every color decision must serve the aesthetic direction chosen
in `frontend-design/SKILL.md`.

---

## Palette Construction Order

Build in this order. Do not jump ahead.

1. **Choose the dominant background tone** — this creates the world
2. **Derive 2–3 surface tones** — lighter/darker elevations of that base
3. **Build the border system** — 2 values: subtle and strong
4. **Build the text hierarchy** — 4 values from primary to faint
5. **Choose the primary accent** — the signal color
6. **Derive accent tints** — background and border versions of the accent
7. **Add semantic colors** — only what the product actually needs
8. **Define shadows** — layered, realistic
9. **Define all as CSS custom properties** — never hardcode a hex value twice

---

## CSS Variable Structure (Copy This Template)

```css
:root {
  /* ── Backgrounds ── */
  --bg-base: ;       /* outermost canvas — the void behind everything */
  --bg-surface: ;    /* cards, panels, modals — first elevation */
  --bg-raised: ;     /* dropdowns, popovers — second elevation */
  --bg-sunken: ;     /* inputs, code blocks, recessed areas */

  /* ── Borders ── */
  --border: ;        /* standard, subtle borders */
  --border-strong: ; /* emphasized borders, active states, dividers */

  /* ── Text Hierarchy ── */
  --text-1: ;        /* headings, primary labels — full contrast */
  --text-2: ;        /* body copy, descriptions — slightly muted */
  --text-3: ;        /* timestamps, hints, secondary — clearly muted */
  --text-4: ;        /* placeholders, decorative, disabled — very faint */

  /* ── Accent ── */
  --accent: ;        /* primary CTA, active states, key highlights */
  --accent-hover: ;  /* darker on hover */
  --accent-bg: ;     /* tinted background behind accent elements */
  --accent-border: ; /* tinted border for accent-adjacent elements */
  --accent-text: ;   /* text color ON the accent (usually white or dark) */

  /* ── Semantic (only include what the product needs) ── */
  --success: ;
  --success-bg: ;
  --success-border: ;

  --warning: ;
  --warning-bg: ;
  --warning-border: ;

  --error: ;
  --error-bg: ;
  --error-border: ;

  --info: ;
  --info-bg: ;
  --info-border: ;

  /* ── Shadows ── */
  --shadow-sm: ;
  --shadow-md: ;
  --shadow-lg: ;
}
```

---

## Accent Color Rules

The accent is the most important color in the palette.
It should feel intentional and slightly unexpected — not the default blue.

**Use it for:** primary CTAs, active/selected states, focus rings, key indicators,
notification dots, progress bars, links.

**Surface area:** 5–10% of the interface maximum. More than that and it loses
all meaning as a signal. Less than 5% and it has no presence.

**On dark themes:** increase saturation slightly — dark backgrounds absorb color
energy and accents need to compensate.

### Accent Reference by Direction

| Direction | Accent Options | Hex Examples |
|---|---|---|
| Warm & Organic | Terracotta, Rust, Ochre | `#C1714F` `#A85638` `#D4A853` |
| Dark & Precision | Amber, Electric Teal, Ice Blue | `#F5A623` `#2DD4BF` `#60A5FA` |
| Soft & Playful | Violet, Coral, Mint Green | `#8B5CF6` `#FB7185` `#34D399` |
| Bold Editorial | Signal Red, Chartreuse, Electric Blue | `#C92A2A` `#A3E635` `#2563EB` |
| Retro / Terminal | Phosphor Green, Amber Terminal | `#00FF6A` `#FFB830` |
| Refined Minimalism | Slate Blue, Deep Teal, Warm Brown | `#3B5BDB` `#0F766E` `#7C5C3E` |
| Luxury | Champagne, Burgundy, Warm Gold | `#C9A96E` `#722F37` `#B8963E` |
| Utilitarian | Functional Blue, Status Green | `#2563EB` `#16A34A` |

---

## Full Palette Examples

### Warm & Organic (Light)
```css
:root {
  --bg-base: #FAF7F2;
  --bg-surface: #FFF9F2;
  --bg-raised: #FFFFFF;
  --bg-sunken: #EDE6DC;
  --border: #E8DDD0;
  --border-strong: #C4A882;
  --text-1: #2A2420;
  --text-2: #5C4A3A;
  --text-3: #C4A882;
  --text-4: rgba(44,36,32,0.25);
  --accent: #C1714F;
  --accent-hover: #A85638;
  --accent-bg: rgba(193,113,79,0.10);
  --accent-border: rgba(193,113,79,0.30);
  --accent-text: #FFFFFF;
  --success: #4A6741;
  --success-bg: #EBF5E9;
  --error: #C92A2A;
  --error-bg: #FFF5F5;
  --shadow-sm: 0 1px 3px rgba(90,60,40,0.06), 0 1px 2px rgba(90,60,40,0.04);
  --shadow-md: 0 4px 12px rgba(90,60,40,0.08), 0 2px 4px rgba(90,60,40,0.04);
  --shadow-lg: 0 12px 32px rgba(90,60,40,0.10), 0 4px 8px rgba(90,60,40,0.04);
}
```

### Dark & Precision
```css
:root {
  --bg-base: #080C14;
  --bg-surface: #0D1421;
  --bg-raised: #121A2E;
  --bg-sunken: #060E18;
  --border: rgba(255,255,255,0.07);
  --border-strong: rgba(255,255,255,0.12);
  --text-1: #E8F4FF;
  --text-2: rgba(232,244,255,0.65);
  --text-3: rgba(232,244,255,0.35);
  --text-4: rgba(232,244,255,0.15);
  --accent: #F5A623;
  --accent-hover: #E09420;
  --accent-bg: rgba(245,166,35,0.10);
  --accent-border: rgba(245,166,35,0.25);
  --accent-text: #080C14;
  --success: #2DD4BF;
  --success-bg: rgba(45,212,191,0.10);
  --error: #FF3B3B;
  --error-bg: rgba(255,59,59,0.12);
  --shadow-sm: 0 1px 4px rgba(0,0,0,0.3);
  --shadow-md: 0 4px 16px rgba(0,0,0,0.4);
  --shadow-lg: 0 16px 40px rgba(0,0,0,0.5);
}
```

### Soft & Playful (Light)
```css
:root {
  --bg-base: #F7F5FF;
  --bg-surface: #FFFFFF;
  --bg-raised: #FFFFFF;
  --bg-sunken: #F1EFFE;
  --border: #E5E7EB;
  --border-strong: #C4B5FD;
  --text-1: #1E1B4B;
  --text-2: #4338CA;
  --text-3: #6B7280;
  --text-4: #C4B5FD;
  --accent: #7C3AED;
  --accent-hover: #6D28D9;
  --accent-bg: #EDE9FE;
  --accent-border: #C4B5FD;
  --accent-text: #FFFFFF;
  --success: #059669;
  --success-bg: #ECFDF5;
  --error: #DC2626;
  --error-bg: #FEF2F2;
  --shadow-sm: 0 1px 3px rgba(124,58,237,0.06), 0 1px 2px rgba(0,0,0,0.04);
  --shadow-md: 0 4px 12px rgba(124,58,237,0.10), 0 2px 4px rgba(0,0,0,0.04);
  --shadow-lg: 0 12px 32px rgba(124,58,237,0.12), 0 4px 8px rgba(0,0,0,0.04);
}
```

### Retro Terminal
```css
:root {
  --bg-base: #020805;
  --bg-surface: #040F08;
  --bg-raised: #061210;
  --bg-sunken: #020805;
  --border: rgba(0,255,106,0.10);
  --border-strong: rgba(0,255,106,0.20);
  --text-1: #A8F0C8;
  --text-2: rgba(168,240,200,0.65);
  --text-3: rgba(168,240,200,0.35);
  --text-4: rgba(168,240,200,0.15);
  --accent: #00FF6A;
  --accent-hover: #00E060;
  --accent-bg: rgba(0,255,106,0.08);
  --accent-border: rgba(0,255,106,0.20);
  --accent-text: #020805;
  --success: #00FF6A;
  --success-bg: rgba(0,255,106,0.08);
  --error: #FF3B3B;
  --error-bg: rgba(255,59,59,0.12);
  --shadow-sm: 0 1px 4px rgba(0,0,0,0.6);
  --shadow-md: 0 4px 16px rgba(0,0,0,0.7);
  --shadow-lg: 0 0 30px rgba(0,255,106,0.05), 0 16px 40px rgba(0,0,0,0.8);
}
```

---

## Dark Theme Rules

Dark themes are not inverted light themes. Rebuild the palette from scratch.

**Background progression:** The lightest backgrounds are the highest elevation.
`--bg-base` (darkest) → `--bg-surface` → `--bg-raised` (lightest)
This matches how physical surfaces work — things closer to a light source appear lighter.

**Borders on dark:** Use rgba white at 6–12% opacity. Never solid colors.
```css
--border: rgba(255,255,255,0.07);
--border-strong: rgba(255,255,255,0.12);
```

**Shadows on dark:** Shadows are invisible on dark backgrounds.
Use glow effects with the accent color instead.
```css
--shadow-lg: 0 0 40px rgba(0,255,106,0.08), 0 16px 40px rgba(0,0,0,0.6);
```

**Saturation:** Increase accent saturation by 10–20% on dark themes.
Dark backgrounds absorb color energy — compensate to maintain visual presence.

---

## Glass / Frosted Effects

```css
/* Light glass */
.glass-light {
  background: rgba(255,255,255,0.60);
  backdrop-filter: blur(16px);
  -webkit-backdrop-filter: blur(16px);
  border: 1px solid rgba(255,255,255,0.80);
}

/* Dark glass */
.glass-dark {
  background: rgba(255,255,255,0.04);
  backdrop-filter: blur(20px);
  -webkit-backdrop-filter: blur(20px);
  border: 1px solid rgba(255,255,255,0.08);
}

/* Focused / highlighted glass */
.glass-accent {
  background: rgba(var(--accent-rgb), 0.08);
  backdrop-filter: blur(16px);
  border: 1px solid rgba(var(--accent-rgb), 0.20);
}
```

---

## Shadow Construction

Layered shadows always look more natural than single shadows.
Build shadows with 2 layers: a tight near-shadow and a soft far-shadow.

```css
/* The formula */
--shadow-sm:
  0 1px 3px  rgba(0,0,0,0.06),   /* near, tight */
  0 1px 2px  rgba(0,0,0,0.04);   /* definition */

--shadow-md:
  0 4px 12px rgba(0,0,0,0.08),   /* near, moderate */
  0 2px 4px  rgba(0,0,0,0.04);   /* definition */

--shadow-lg:
  0 12px 32px rgba(0,0,0,0.10),  /* far, diffuse */
  0 4px  8px  rgba(0,0,0,0.04);  /* near, definition */

/* For colored/ambient shadows (match to accent) */
--shadow-accent:
  0 8px 24px rgba(var(--accent-rgb), 0.25),
  0 2px 8px  rgba(var(--accent-rgb), 0.15);
```

---

## Contrast Requirements (WCAG AA)

| Element | Minimum Ratio | Check Against |
|---|---|---|
| Body text | 4.5 : 1 | Background behind it |
| Large text (18px+ or 14px+ bold) | 3.0 : 1 | Background behind it |
| UI components (borders, icons, focus) | 3.0 : 1 | Adjacent color |
| Placeholder text | 4.5 : 1 | Input background |
| White text on accent | 4.5 : 1 | Accent color |

**Rule:** Never use color as the only means of conveying information.
Always pair color with an icon, label, pattern, or shape.

---

## Gradient Patterns

```css
/* Subtle mesh gradient (background atmosphere) */
.mesh-bg {
  background:
    radial-gradient(ellipse at 20% 50%, rgba(193,113,79,0.08) 0%, transparent 60%),
    radial-gradient(ellipse at 80% 20%, rgba(74,103,65,0.06) 0%, transparent 60%),
    var(--bg-base);
}

/* Linear gradient card header */
.card-header {
  background: linear-gradient(135deg, var(--accent-bg), transparent);
}

/* Glow ring on focused element */
.focused {
  box-shadow:
    0 0 0 3px var(--accent-bg),
    0 0 0 1px var(--accent-border);
}

/* Gradient text */
.gradient-text {
  background: linear-gradient(135deg, var(--accent), var(--accent-hover));
  -webkit-background-clip: text;
  -webkit-text-fill-color: transparent;
  background-clip: text;
}
```

---

## Color Anti-Patterns

**Never:**
- Hardcode a hex value more than once — use CSS variables
- Purple gradients on white as an accent scheme (the most generic AI aesthetic)
- Use color as the only differentiator between states
- Apply the accent color to more than 10% of the interface surface area
- Use pure black (`#000000`) or pure white (`#FFFFFF`) for text — always slightly off

**Watch out for:**
- Borders that are too dark — they create visual noise
- Text that is too light — accessibility failures are silent
- Shadows that are too heavy on light themes — looks dated
- Monochromatic palettes with no accent — everything becomes the same visual weight