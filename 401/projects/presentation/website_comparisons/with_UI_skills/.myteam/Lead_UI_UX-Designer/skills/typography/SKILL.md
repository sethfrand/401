---
name: typography
description: >
  All decisions about typefaces, font pairing, type scale, text hierarchy,
  spacing, and typographic expression in UI interfaces. Use whenever choosing
  fonts or setting up a type system for any web interface.
version: 1.0
---

# Typography Skill

Typography is 80% of what makes an interface feel designed versus assembled.
It is the fastest and most reliable way to create a distinctive visual identity.
Every typographic decision must serve the aesthetic direction chosen in
`frontend-design/SKILL.md`.

---

## The Pairing System

Always use exactly two typefaces. One display, one body.
They must contrast in personality, harmonize in proportion.
Never use more than two typefaces in a single interface.
Never use three or more font weights beyond what is listed for each role.

### Display / Heading Font

Has personality. Creates the first impression. Can be serif, slab, display sans,
or monospace — as long as it is *specific to the aesthetic world chosen*.
Used for: page titles, section headers, hero text, agent names, feature labels.

### Body / UI Font

Clean and readable at 12–14px. Supports the display font without competing.
Can be humanist sans, geometric sans, or mono if the aesthetic calls for it.
Used for: body copy, labels, input fields, descriptions, timestamps, captions.

---

## Font Pairing Reference

| Display Font | Body Font | Best For |
|---|---|---|
| Fraunces | DM Sans | Warm, organic, editorial |
| Lora (italic) | DM Sans | Trustworthy, humanist |
| Playfair Display | Nunito | Soft, premium, approachable |
| Cormorant Garamond | IBM Plex Sans | Luxury, refined, editorial |
| DM Serif Display | DM Sans | Clean elegance, modern serif |
| Syne | Geist | Bold, modern, confident |
| Orbitron | Share Tech Mono | Dark, technical, precision |
| Orbitron | JetBrains Mono | Terminal, systems, data |
| Bebas Neue | DM Sans | Bold editorial, high contrast |
| VT323 | Share Tech Mono | Retro, terminal, nostalgic |
| Nunito | Nunito | Soft/playful (same font, varied weight) |
| Instrument Serif | DM Sans | Contemporary editorial |
| Rajdhani | JetBrains Mono | Utilitarian, dense, technical |

**Rule:** Never use the same font pairing twice in the same session.
Each interface must have its own typographic identity.

---

## Google Fonts Import Pattern

```css
/* Always at the very top of the CSS string, before any other rules */
@import url('https://fonts.googleapis.com/css2?family=Fraunces:ital,wght@0,300;0,400;0,600;1,300&family=DM+Sans:wght@300;400;500&display=swap');

/* Then reference in :root or body */
:root {
  --font-display: 'Fraunces', serif;
  --font-body: 'DM Sans', sans-serif;
  --font-mono: 'JetBrains Mono', monospace;
}

body { font-family: var(--font-body); }
```

**Weight selection:** Only import the weights you will actually use.
Common sets: `300;400;500` for body, `400;600;700` for display.
Importing unused weights increases load time with no benefit.

---

## Type Scale

Establish a clear hierarchy and use it consistently throughout the interface.
Every text element should map to exactly one level of this scale.

```css
:root {
  /* Display — hero moments, page titles */
  --text-display: clamp(32px, 5vw, 64px);
  --leading-display: 1.05;
  --tracking-display: -0.04em;

  /* Heading — section titles, card headers */
  --text-heading: clamp(20px, 3vw, 32px);
  --leading-heading: 1.2;
  --tracking-heading: -0.02em;

  /* Subheading — subsections, panel titles */
  --text-subheading: clamp(15px, 2vw, 20px);
  --leading-subheading: 1.3;
  --tracking-subheading: -0.01em;

  /* Body — primary reading text */
  --text-body: 14px;
  --leading-body: 1.6;
  --tracking-body: 0;

  /* Small — secondary descriptions, meta text */
  --text-small: 12.5px;
  --leading-small: 1.5;
  --tracking-small: 0;

  /* Caption — timestamps, labels, hints */
  --text-caption: 11px;
  --leading-caption: 1.4;
  --tracking-caption: 0;

  /* Label — all-caps UI labels, section headings */
  --text-label: 10px;
  --leading-label: 1.2;
  --tracking-label: 0.1em; /* always loosen all-caps */
}
```

---

## Tracking (Letter Spacing) Rules

| Text Type | Tracking | Why |
|---|---|---|
| Display / large headings | −0.02em to −0.05em | Tighten for visual mass |
| Normal headings | −0.01em to −0.02em | Subtle refinement |
| Body copy | 0 | Default — optimal for reading |
| Small UI text | 0 to +0.01em | Slightly open for readability |
| All-caps labels | +0.05em to +0.12em | Mandatory — all-caps needs air |
| Monospace / code | 0 | Let the font handle it |

**Hard rule:** All-caps text must always have positive letter-spacing.
Tight all-caps is a common mistake that makes text look amateur.

---

## Line Height (Leading) Rules

| Text Type | Line Height | Notes |
|---|---|---|
| Display / hero | 1.0 – 1.15 | Tight, impactful, graphic |
| Large headings | 1.15 – 1.25 | Comfortable but still tight |
| Subheadings | 1.25 – 1.4 | Starts to breathe |
| Body copy | 1.5 – 1.65 | Optimal for sustained reading |
| UI labels / captions | 1.2 – 1.4 | Compact, functional |
| Chat bubbles | 1.5 – 1.6 | Conversational rhythm |
| Code / mono | 1.6 – 1.8 | Extra space aids readability |

---

## Typographic Expression by Aesthetic Direction

Each direction has a typographic signature. Lean into it.

**Warm & Organic**
Use italic cuts of the display font for warmth. Mix upright and italic.
Generous line-height. Soft weight transitions. Avoid anything that feels rigid.
```css
.hero { font-family: var(--font-display); font-style: italic; font-weight: 300; }
```

**Dark & Precision**
Tight tracking on everything. Heavy weight for display. Mono for all UI text.
High contrast between display and body. Label text in all-caps + wide tracking.
```css
.heading { letter-spacing: -0.04em; font-weight: 700; text-transform: uppercase; }
.label { font-family: var(--font-mono); font-size: 10px; letter-spacing: 0.15em; }
```

**Refined Minimalism**
Serif display, light weight. Body in a clean geometric sans.
Hierarchy achieved primarily through size and weight — minimal decorative type.
```css
.title { font-family: var(--font-display); font-weight: 400; font-style: italic; }
```

**Soft & Playful**
Rounded characters, friendly weights (600–700 for headings).
Same font family for display and body — differentiate through weight and size only.
```css
.heading { font-family: 'Nunito', sans-serif; font-weight: 700; }
.body { font-family: 'Nunito', sans-serif; font-weight: 400; }
```

**Bold Editorial**
Maximum contrast. Display at enormous scale. Body as a counterpoint.
Type as a structural element, not just labels.
```css
.display { font-size: clamp(48px, 10vw, 120px); font-weight: 900; line-height: 0.95; }
```

**Retro / Terminal**
Monospace exclusively, or near-exclusively.
VT323 for glyphs and decorative moments. Embrace the constraints of the era.
```css
.terminal { font-family: 'VT323', monospace; font-size: 18px; line-height: 1.4; }
```

---

## Typography Anti-Patterns

**Never:**
- Inter, Roboto, Arial, Helvetica, or system fonts as primary typefaces
- More than 2 typefaces in one interface
- More than 3 font weights in one interface
- All-caps text without increased letter-spacing
- The same font pairing used in a previous design this session
- Space Grotesk (overused in AI interfaces)
- Mixing more than 2 type scales on a single component

**Watch out for:**
- Body text below 12px — unreadable on most screens
- Heading line-height above 1.3 — feels loose and undesigned
- Display text with default (0) tracking — always tighten large text
- Using font-weight: 400 for everything — creates no hierarchy

---

## Quick Reference Card

```css
/* Warm editorial example */
@import url('https://fonts.googleapis.com/css2?family=Fraunces:ital,wght@0,300;0,600;1,300&family=DM+Sans:wght@400;500&display=swap');
h1 { font-family: 'Fraunces', serif; font-style: italic; font-weight: 300; letter-spacing: -0.03em; line-height: 1.1; }
p  { font-family: 'DM Sans', sans-serif; font-weight: 400; line-height: 1.6; }

/* Dark precision example */
@import url('https://fonts.googleapis.com/css2?family=Orbitron:wght@600;700&family=Share+Tech+Mono&display=swap');
h1 { font-family: 'Orbitron', monospace; font-weight: 700; letter-spacing: -0.02em; line-height: 1.1; }
p  { font-family: 'Share Tech Mono', monospace; font-size: 13px; line-height: 1.55; }

/* Soft playful example */
@import url('https://fonts.googleapis.com/css2?family=Nunito:wght@400;500;600;700&display=swap');
h1 { font-family: 'Nunito', sans-serif; font-weight: 700; line-height: 1.2; }
p  { font-family: 'Nunito', sans-serif; font-weight: 400; line-height: 1.6; }
```