---
name: "demo-backed-direction-and-tokens"
description: "Produce C2/C3 design direction and a tokenized UI system grounded in the downloaded demo UI/UX department guidance."
tags: ["ux", "ui", "design-tokens", "a11y", "review"]
use_when: ["starting a checkpoint UI pass", "frontend needs design tokens + component specs", "design review is required before/after a UI change"]
---

# Demo-Backed Direction And Tokens

Use this skill to set design direction and produce implementation-ready tokens/specs, using the demo UI/UX department under `.myteam/demo/Lead_UI_UX_Designer/` as the authority.

Do not use this skill to rubber-stamp a UI. The output must include concrete direction and state coverage requirements.

## Resources

- `.myteam/demo/Lead_UI_UX_Designer/` (authority docs)
- `styles.css` (CSS variables and typography)
- `app.js` (UI copy, states, and key flows)
- Provider limitations from `integrations/provider-policy.json`

## Workflow

1. Choose a direction and name it (for example: “Warm & Organic”) with an emotional target.
2. Define semantic tokens and their mapping:
   - background/surfaces, borders, text levels, accent, status colors
   - typography: deliberate display + body pairing (avoid default-only stacks)
3. Specify component states that must exist:
   - provider cards (direct/business/page/bridge), connect modals, status pills
   - inbox rows (actionability vs status), blocked-action callouts
4. Provide an accessibility checklist for the specific UI patterns used:
   - focus-visible, keyboard navigation, modal behavior, live regions, reduced motion
5. Provide a short “acceptance checklist” for `web-frontend`:
   - what to change in code (files) and what must not regress.

## Handoff

- If complete: deliver `Direction`, `Design Tokens`, `Components`, and `A11y Checklist`, plus 3-5 copy snippets for provider limitations.
- If blocked: state what is missing (screens, states, constraints) and what you need to review.
