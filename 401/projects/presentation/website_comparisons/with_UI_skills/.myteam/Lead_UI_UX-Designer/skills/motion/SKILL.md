---
name: motion
description: >
  All decisions about animation, transitions, hover effects, loading states,
  and interactive motion in UI interfaces. Use whenever adding movement to
  any web interface element.
version: 1.0
---

# Motion Skill

Motion should communicate something — a state change, a hierarchy, a
relationship between elements. Never animate just to look impressive.
Every animation must earn its place by making the interface clearer,
more responsive, or more satisfying to use.

---

## The Golden Rule

**One well-executed animation at the right moment creates more delight
than ten scattered micro-interactions.**

Choose the 3–4 most important moments in the interface. Animate those
precisely. Leave everything else static. Restraint is a feature.

---

## The 4 Moments Worth Animating

### 1. Entry / Appearance
When something enters the screen for the first time.
New messages, modals opening, notifications arriving, page load reveals,
dropdown menus appearing, sidebar panels sliding in.

```css
@keyframes fade-up {
  from { opacity: 0; transform: translateY(8px); }
  to   { opacity: 1; transform: translateY(0); }
}

@keyframes fade-in {
  from { opacity: 0; }
  to   { opacity: 1; }
}

@keyframes slide-in-left {
  from { opacity: 0; transform: translateX(-12px); }
  to   { opacity: 1; transform: translateX(0); }
}

@keyframes slide-in-right {
  from { opacity: 0; transform: translateX(12px); }
  to   { opacity: 1; transform: translateX(0); }
}

@keyframes slide-down {
  from { opacity: 0; transform: translateY(-8px); }
  to   { opacity: 1; transform: translateY(0); }
}

/* Spring — for notifications, badges, important reveals */
@keyframes spring-in {
  from { opacity: 0; transform: scale(0.92) translateY(8px); }
  to   { opacity: 1; transform: scale(1) translateY(0); }
}

/* Usage */
.message-new { animation: fade-up 0.22s cubic-bezier(0,0,0.2,1) both; }
.notification { animation: spring-in 0.35s cubic-bezier(0.34,1.56,0.64,1) both; }
.modal        { animation: fade-up 0.28s cubic-bezier(0,0,0.2,1) both; }
.sidebar      { animation: slide-in-left 0.25s cubic-bezier(0,0,0.2,1) both; }
```

**Duration guide:** 200–350ms. Faster feels snappy. Slower feels sluggish.

### 2. State Transitions
Hover, active/pressed, selected, focused, disabled state changes.
These should feel nearly instantaneous — they confirm the user's action.

```css
/* Base pattern — apply to all interactive elements */
.interactive {
  transition:
    background-color 0.15s ease,
    border-color     0.15s ease,
    color            0.15s ease,
    box-shadow       0.15s ease,
    transform        0.15s ease,
    opacity          0.15s ease;
}

/* Hover lift — for cards, buttons */
.card:hover {
  transform: translateY(-2px);
  box-shadow: var(--shadow-md);
}

/* Hover press — for buttons */
.button:active {
  transform: scale(0.97) translateY(0);
}

/* Focus ring — for accessibility */
.input:focus {
  border-color: var(--accent);
  box-shadow: 0 0 0 3px var(--accent-bg);
}
```

**Duration guide:** 100–200ms. If it feels slow, halve it.

### 3. User Feedback
Confirming that an action registered. Button click, form submit,
successful operation, item added.

```css
/* Button press confirmation */
@keyframes button-press {
  0%   { transform: scale(1); }
  40%  { transform: scale(0.96); }
  100% { transform: scale(1); }
}

/* Success flash */
@keyframes success-flash {
  0%   { background-color: var(--bg-surface); }
  30%  { background-color: var(--success-bg); }
  100% { background-color: var(--bg-surface); }
}

/* Checkmark pop */
@keyframes check-pop {
  0%   { transform: scale(0) rotate(-10deg); opacity: 0; }
  60%  { transform: scale(1.2) rotate(5deg); opacity: 1; }
  100% { transform: scale(1) rotate(0); opacity: 1; }
}
```

**Duration guide:** 150–250ms total. Should feel immediate.

### 4. Attention / Live Status
Something the user needs to notice. Notification dots, live indicators,
new message badges, alert states, real-time status.

```css
/* Gentle pulse for online status */
@keyframes pulse-gentle {
  0%, 100% { opacity: 1; transform: scale(1); }
  50%       { opacity: 0.6; transform: scale(0.85); }
}

/* Glow pulse for live indicators (dark themes) */
@keyframes pulse-glow {
  0%, 100% { box-shadow: 0 0 6px var(--accent); }
  50%       { box-shadow: 0 0 16px var(--accent), 0 0 24px rgba(var(--accent-rgb),0.3); }
}

/* Alert blink for critical states */
@keyframes blink-alert {
  0%, 100% { opacity: 1; }
  50%       { opacity: 0.3; }
}

/* Badge bounce for new notifications */
@keyframes badge-pop {
  0%   { transform: scale(0); }
  60%  { transform: scale(1.25); }
  100% { transform: scale(1); }
}

/* Usage */
.status-online  { animation: pulse-gentle 2.5s ease-in-out infinite; }
.status-live    { animation: pulse-glow 1.8s ease-in-out infinite; }
.status-alert   { animation: blink-alert 1s ease-in-out infinite; }
.badge-new      { animation: badge-pop 0.3s cubic-bezier(0.34,1.56,0.64,1) both; }
```

**Duration guide:** 1.5–2.5s cycles for gentle pulses. 0.8–1.2s for alerts.
**Use sparingly:** attention animations on 3+ elements simultaneously = chaos.

---

## Easing Reference

```css
/* ── Standard Easings ── */

/* Entrance — decelerate to rest (things arriving) */
cubic-bezier(0.0, 0.0, 0.2, 1)

/* Exit — accelerate out (things leaving) */
cubic-bezier(0.4, 0.0, 1, 1)

/* Standard — smooth, general purpose transitions */
cubic-bezier(0.4, 0.0, 0.2, 1)

/* ── Expressive Easings ── */

/* Spring — overshoots and snaps back (notifications, badges, modals) */
cubic-bezier(0.34, 1.56, 0.64, 1)

/* Bounce-light — slight overshoot (buttons, confirmations) */
cubic-bezier(0.175, 0.885, 0.32, 1.275)

/* Sharp — immediate, crisp (state changes, toggles) */
cubic-bezier(0.4, 0.0, 0.6, 1)

/* ── When to Use ── */
/* Entrance:     cubic-bezier(0.0, 0.0, 0.2, 1)         */
/* Exit:         cubic-bezier(0.4, 0.0, 1, 1)           */
/* Hover/state:  ease or ease-in-out                     */
/* Notification: cubic-bezier(0.34, 1.56, 0.64, 1)      */
/* General:      cubic-bezier(0.4, 0.0, 0.2, 1)         */
```

---

## Staggered Reveals (Page Load / List Entry)

Creates a sense of content arriving in sequence — feels considered and alive.
Use on lists of 3–8 items. Beyond 8, the delay on late items becomes annoying.

```css
/* Pattern A — fixed delay steps */
.item { animation: fade-up 0.28s cubic-bezier(0,0,0.2,1) both; }
.item:nth-child(1) { animation-delay: 0ms; }
.item:nth-child(2) { animation-delay: 50ms; }
.item:nth-child(3) { animation-delay: 100ms; }
.item:nth-child(4) { animation-delay: 150ms; }
.item:nth-child(5) { animation-delay: 200ms; }

/* Pattern B — CSS custom property (for dynamic lists in JSX) */
/* Set --i on each element */
.item { animation: fade-up 0.25s ease both; animation-delay: calc(var(--i) * 50ms); }
```

```jsx
/* Pattern B in React */
{items.map((item, i) => (
  <div key={i} className="item" style={{ '--i': i }}>
    {item}
  </div>
))}
```

---

## Component-Specific Patterns

### Typing Indicator (3-dot chat)
```css
@keyframes typing-bounce {
  0%, 60%, 100% { transform: translateY(0); opacity: 0.7; }
  30%           { transform: translateY(-5px); opacity: 1; }
}

.dot { animation: typing-bounce 1.2s ease infinite; }
.dot:nth-child(2) { animation-delay: 0.2s; }
.dot:nth-child(3) { animation-delay: 0.4s; }
```

### Skeleton Loading Shimmer
```css
@keyframes shimmer {
  0%   { background-position: -600px 0; }
  100% { background-position: 600px 0; }
}

.skeleton {
  background: linear-gradient(
    90deg,
    var(--bg-surface) 25%,
    var(--bg-sunken) 50%,
    var(--bg-surface) 75%
  );
  background-size: 1200px 100%;
  animation: shimmer 1.6s linear infinite;
  border-radius: var(--radius-sm);
}
```

### Notification Slide In
```css
@keyframes notif-arrive {
  from {
    opacity: 0;
    transform: translateX(-10px) scale(0.97);
    max-height: 0;
  }
  to {
    opacity: 1;
    transform: translateX(0) scale(1);
    max-height: 200px;
  }
}

.notification { animation: notif-arrive 0.35s cubic-bezier(0.34,1.56,0.64,1) both; }
```

### Modal / Overlay Open
```css
@keyframes modal-backdrop {
  from { opacity: 0; }
  to   { opacity: 1; }
}

@keyframes modal-panel {
  from { opacity: 0; transform: scale(0.95) translateY(12px); }
  to   { opacity: 1; transform: scale(1) translateY(0); }
}

.backdrop { animation: modal-backdrop 0.2s ease both; }
.modal    { animation: modal-panel 0.25s cubic-bezier(0.34,1.56,0.64,1) both; }
```

### CRT / Scanline Flicker (retro aesthetic only)
```css
@keyframes flicker {
  0%, 95%, 100% { opacity: 1; }
  96%           { opacity: 0.7; }
  97%           { opacity: 1; }
  98%           { opacity: 0.6; }
  99%           { opacity: 0.9; }
}

.crt-text { animation: flicker 6s infinite; }
```

### Cursor Blink (terminal aesthetic)
```css
@keyframes cursor-blink {
  0%, 49% { opacity: 1; }
  50%, 100% { opacity: 0; }
}

.cursor { animation: cursor-blink 0.8s step-end infinite; }
```

---

## Performance Rules

**Always use transform and opacity for animation.**
These are GPU-accelerated and will never cause layout reflow.

```css
/* ✓ Correct — GPU accelerated */
transform: translateY(8px);
transform: scale(0.97);
opacity: 0;

/* ✗ Avoid for animation — causes layout reflow */
top: 8px;
height: 100px;
width: 200px;
margin-top: 8px;
padding: 12px;
```

**Use `will-change` sparingly, only when truly needed:**
```css
/* Only on elements that will definitely animate */
.animated-card { will-change: transform; }
```

**Prefer CSS animations over JavaScript for simple effects.**
JavaScript is appropriate for scroll-triggered animations and complex sequences.

---

## Accessibility — Required

Always wrap all animations in the reduced motion media query.
Some users experience motion sickness from animation. Respect this.

```css
/* Wrap all @keyframes usage */
@media (prefers-reduced-motion: no-preference) {
  .element { animation: fade-up 0.25s ease both; }
}

/* Global fallback — add to base styles */
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
    scroll-behavior: auto !important;
  }
}
```

---

## What Not to Animate

- Text content changing (causes jarring visual disruption)
- Large background color areas (expensive, rarely meaningful)
- Anything on every scroll event — use `IntersectionObserver` instead
- Layout properties: `width`, `height`, `top`, `left`, `margin`, `padding`
- Multiple elements simultaneously with the same attention animation
- Anything the user didn't trigger (exceptions: notifications, live indicators)

---

## Duration Quick Reference

| Interaction Type | Duration | Easing |
|---|---|---|
| Hover state change | 100–150ms | ease |
| Button press | 100–150ms | ease |
| Focus ring appear | 150ms | ease-out |
| New message appear | 200–250ms | cubic-bezier(0,0,0.2,1) |
| Modal open | 250–300ms | cubic-bezier(0.34,1.56,0.64,1) |
| Notification arrive | 300–400ms | cubic-bezier(0.34,1.56,0.64,1) |
| Page load stagger | 250ms per item, 50ms delay steps | cubic-bezier(0,0,0.2,1) |
| Skeleton shimmer | 1.5–1.8s | linear, infinite |
| Pulse/glow | 1.8–2.5s | ease-in-out, infinite |
| Alert blink | 0.8–1.2s | ease-in-out, infinite |