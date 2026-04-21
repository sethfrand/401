---
name: accessibility
description: >
  Accessibility requirements, patterns, and checklists for all web interfaces.
  Use as a final audit before delivering any interface, and as a reference
  when implementing interactive components. Covers contrast, keyboard navigation,
  ARIA, semantic HTML, touch targets, and reduced motion.
version: 1.0
---

# Accessibility Skill

Accessibility is not optional. An interface that excludes users has failed —
regardless of how beautiful it looks. These requirements apply to every
interface produced, without exception.

Run through this file as a final check before marking any UI work as complete.

---

## 1. Color Contrast (WCAG AA)

| Element | Minimum Ratio | Notes |
|---|---|---|
| Body text on background | 4.5 : 1 | All text under 18px (or 14px bold) |
| Large text on background | 3.0 : 1 | 18px+ normal, or 14px+ bold |
| UI components on background | 3.0 : 1 | Borders, icons, input outlines |
| Focus indicators | 3.0 : 1 | Against adjacent colors |
| Placeholder text | 4.5 : 1 | Against input background |
| White text on accent | 4.5 : 1 | Check every accent color |

**Hard rule:** Never use color as the only means of conveying information.
Always pair color with an icon, label, pattern, or text.

```
Contrast checking tools:
- https://webaim.org/resources/contrastchecker/
- https://whocanuse.com/
- Browser DevTools → Accessibility panel
```

### Common Failures to Watch

```css
/* ✗ Typical failure — muted text too light */
.hint { color: #BBBBBB; } /* 2.3:1 on white — fails */

/* ✓ Fixed */
.hint { color: #767676; } /* 4.54:1 on white — passes */

/* ✗ White text on light accent */
.badge { background: #A8D8F0; color: white; } /* fails */

/* ✓ Fixed — darken the background or darken the text */
.badge { background: #1E6B9E; color: white; } /* passes */
```

---

## 2. Focus Management

Every interactive element must be reachable and operable by keyboard.
Focus must always be visually obvious — the default browser outline is not enough.

### Focus Style Pattern

```css
/* Global focus style — add to base styles */
:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
  border-radius: 3px;
}

/* Remove default only when replacing with custom */
:focus:not(:focus-visible) {
  outline: none;
}

/* For elements with box-shadow focus (inputs, cards) */
.input:focus-visible {
  outline: none; /* replaced by box-shadow below */
  border-color: var(--accent);
  box-shadow: 0 0 0 3px var(--accent-bg);
}
```

### Tab Order

- Tab order must follow the visual reading order (top-left → bottom-right)
- Never remove an element from tab order unless it is genuinely hidden or disabled
- Use `tabindex="0"` to add non-interactive elements to tab order when needed
- Use `tabindex="-1"` to manage focus programmatically (e.g., modals)
- Never use `tabindex` values above 0 — they break natural flow

### Keyboard Interactions

| Element | Expected Keyboard Behavior |
|---|---|
| Button | `Enter` or `Space` to activate |
| Link | `Enter` to follow |
| Checkbox | `Space` to toggle |
| Radio group | `Arrow keys` to navigate between options |
| Select | `Arrow keys` to navigate options, `Enter` to select |
| Modal | `Escape` to close; focus trapped inside while open |
| Dropdown menu | `Arrow keys` to navigate, `Escape` to close |
| Tab list | `Arrow keys` to navigate between tabs |
| Combobox / Autocomplete | `Arrow keys` for suggestions, `Escape` to dismiss |

### Focus Trapping (Modals)

```jsx
// When a modal opens, move focus inside it
useEffect(() => {
  if (isOpen) {
    const firstFocusable = modalRef.current?.querySelector(
      'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
    );
    firstFocusable?.focus();
  }
}, [isOpen]);

// When modal closes, return focus to the trigger element
useEffect(() => {
  if (!isOpen && triggerRef.current) {
    triggerRef.current.focus();
  }
}, [isOpen]);
```

---

## 3. Semantic HTML

Use HTML elements for their intended purpose. Never use a `<div>` where a
semantic element exists.

### Element Reference

```html
<!-- Buttons vs links -->
<button>Triggers an action</button>       <!-- saves, submits, opens modal -->
<a href="/page">Navigates to a page</a>  <!-- changes the URL -->

<!-- Never: -->
<div onClick={handler}>Click me</div>    <!-- not keyboard accessible, no semantics -->
<a href="#">Do a thing</a>               <!-- link semantics are wrong for actions -->

<!-- Headings — one h1 per page, in logical order -->
<h1>Page title</h1>
<h2>Major section</h2>
<h3>Subsection</h3>
<!-- Never skip levels (h1 → h3) -->

<!-- Landmark regions -->
<header>   Site header, primary nav                    </header>
<nav>      Navigation links                            </nav>
<main>     Primary page content (one per page)         </main>
<aside>    Secondary content, sidebar                  </aside>
<footer>   Footer content                              </footer>
<section>  Thematic grouping with a heading            </section>
<article>  Self-contained content (post, card, message)</article>

<!-- Forms -->
<label for="email">Email</label>
<input id="email" type="email" name="email" />
<!-- Never: placeholder-only label, unlabelled input -->

<!-- Lists -->
<ul> for unordered items
<ol> for ordered/numbered items
<dl> for term/definition pairs (settings, metadata)

<!-- Tables — only for tabular data, never for layout -->
<table>
  <thead><tr><th scope="col">Column</th></tr></thead>
  <tbody><tr><td>Data</td></tr></tbody>
</table>
```

---

## 4. ARIA Patterns

Use ARIA only when HTML semantics cannot express the meaning.
The first rule of ARIA: don't use ARIA if native HTML can do the job.

### Icon-Only Buttons (Required)

```html
<!-- Always label icon-only buttons -->
<button aria-label="Close chat">✕</button>
<button aria-label="Send message">↑</button>
<button aria-label="Open settings">⚙</button>

<!-- Or use visually-hidden text -->
<button>
  <span aria-hidden="true">✕</span>
  <span class="sr-only">Close chat</span>
</button>

<style>
.sr-only {
  position: absolute;
  width: 1px; height: 1px;
  padding: 0; margin: -1px;
  overflow: hidden;
  clip: rect(0,0,0,0);
  white-space: nowrap;
  border: 0;
}
</style>
```

### Live Regions (Dynamic Content)

```html
<!-- Chat messages — polite: announced when user is idle -->
<div aria-live="polite" aria-atomic="false" aria-label="Conversation">
  <!-- new messages appended here -->
</div>

<!-- Alerts and errors — assertive: announced immediately -->
<div role="alert" aria-live="assertive">
  <!-- error messages go here -->
</div>

<!-- Status updates — polite, whole region read together -->
<div aria-live="polite" aria-atomic="true">
  <!-- e.g. "3 of 10 items loaded" -->
</div>
```

### Expandable / Collapsible Sections

```html
<button
  aria-expanded="true"
  aria-controls="panel-id"
  id="trigger-id"
>
  Section Title
</button>

<div
  id="panel-id"
  role="region"
  aria-labelledby="trigger-id"
>
  <!-- panel content -->
</div>
```

### Tab Interface

```html
<div role="tablist" aria-label="Agent conversations">
  <button
    role="tab"
    id="tab-aria"
    aria-selected="true"
    aria-controls="panel-aria"
  >
    Aria
  </button>
  <button
    role="tab"
    id="tab-nova"
    aria-selected="false"
    aria-controls="panel-nova"
    tabindex="-1"
  >
    Nova
  </button>
</div>

<div role="tabpanel" id="panel-aria" aria-labelledby="tab-aria">
  <!-- Aria chat content -->
</div>
<div role="tabpanel" id="panel-nova" aria-labelledby="tab-nova" hidden>
  <!-- Nova chat content -->
</div>
```

### Modal / Dialog

```html
<div
  role="dialog"
  aria-modal="true"
  aria-labelledby="modal-title"
  aria-describedby="modal-desc"
>
  <h2 id="modal-title">Confirm Action</h2>
  <p id="modal-desc">This will delete the message permanently.</p>
  <button>Cancel</button>
  <button>Delete</button>
</div>
```

### Status and State

```html
<!-- Loading -->
<div aria-busy="true" aria-label="Loading messages...">
  <!-- skeleton content -->
</div>

<!-- Disabled -->
<button disabled aria-disabled="true">Cannot submit</button>

<!-- Required fields -->
<input aria-required="true" />

<!-- Invalid fields -->
<input aria-invalid="true" aria-describedby="email-error" />
<span id="email-error" role="alert">Please enter a valid email</span>

<!-- Progress -->
<div
  role="progressbar"
  aria-valuenow="65"
  aria-valuemin="0"
  aria-valuemax="100"
  aria-label="Upload progress: 65%"
/>
```

---

## 5. Touch Targets

On touch devices, interactive elements must be large enough to tap accurately.

```css
/* Minimum touch target size */
.touchable {
  min-width: 44px;
  min-height: 44px;
  display: flex; align-items: center; justify-content: center;
}

/* If the element itself is small, expand the hit area */
.small-icon-btn {
  position: relative;
}

.small-icon-btn::after {
  content: '';
  position: absolute;
  top: 50%; left: 50%;
  transform: translate(-50%, -50%);
  width: 44px; height: 44px;
  /* Minimum 8px spacing between adjacent touch targets */
}
```

**Rules:**
- Minimum 44×44px for all interactive elements on touch devices
- Minimum 8px gap between adjacent touch targets
- Close buttons, dismiss icons, and small action buttons are common failures

---

## 6. Reduced Motion

Some users experience nausea, vertigo, or seizures from animation.
Always respect their operating system preference.

```css
/* Wrap ALL animations and transitions */
@media (prefers-reduced-motion: no-preference) {
  .element { animation: fade-up 0.25s ease both; }
  .card    { transition: transform 0.2s ease, box-shadow 0.2s ease; }
}

/* Global override — always include in base styles */
@media (prefers-reduced-motion: reduce) {
  *,
  *::before,
  *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
    scroll-behavior: auto !important;
  }
}
```

For scroll-triggered animations, check the preference in JavaScript:
```js
const prefersReducedMotion = window.matchMedia(
  '(prefers-reduced-motion: reduce)'
).matches;

if (!prefersReducedMotion) {
  // apply scroll animation
}
```

---

## 7. Images and Media

```html
<!-- Informative images: describe what matters -->
<img src="chart.png" alt="Bar chart showing 34% growth in Q3 compared to Q2" />

<!-- Decorative images: empty alt, so screen readers skip them -->
<img src="pattern.png" alt="" role="presentation" />

<!-- Icon images: label with purpose, not appearance -->
<img src="search.svg" alt="Search" />          <!-- ✓ -->
<img src="magnifying-glass.svg" alt="A magnifying glass" /> <!-- ✗ -->

<!-- Complex images: link to description -->
<img src="complex-diagram.png" alt="System architecture diagram"
     aria-describedby="diagram-desc" />
<p id="diagram-desc">The system consists of three layers: ...</p>
```

---

## 8. Pre-Delivery Checklist

Run through every item before marking UI work as complete.

### Contrast & Color
- [ ] Body text passes 4.5:1 on all backgrounds
- [ ] Large text passes 3.0:1 on all backgrounds
- [ ] UI components (inputs, borders, icons) pass 3.0:1
- [ ] White text on accent color passes 4.5:1
- [ ] No information conveyed by color alone

### Keyboard & Focus
- [ ] All interactive elements reachable by Tab
- [ ] Focus style visible on every interactive element
- [ ] Tab order matches visual reading order
- [ ] Modals trap focus and return it on close
- [ ] Escape key closes modals and dropdowns

### Semantic HTML
- [ ] Buttons used for actions, links used for navigation
- [ ] Single `<h1>` per page, headings in logical order
- [ ] Form inputs have associated labels (not just placeholder)
- [ ] Lists use `<ul>` / `<ol>` / `<dl>` appropriately
- [ ] No divs used where semantic elements exist

### ARIA
- [ ] Icon-only buttons have `aria-label`
- [ ] Dynamic content regions have `aria-live`
- [ ] Error messages have `role="alert"`
- [ ] Expandable sections have `aria-expanded`
- [ ] Tabs use `role="tablist"`, `role="tab"`, `role="tabpanel"`

### Motion
- [ ] All animations wrapped in `prefers-reduced-motion` media query
- [ ] Global reduced motion override present in base styles

### Touch
- [ ] All interactive elements ≥ 44×44px on touch devices
- [ ] Minimum 8px spacing between adjacent touch targets

### Images
- [ ] All informative images have descriptive alt text
- [ ] Decorative images have `alt=""` or `role="presentation"`
- [ ] No images of text (use real text instead)