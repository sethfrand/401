---
name: "ui-polish-and-copy"
description: "Run a focused UI polish pass: hierarchy, typography, provider state language, and trust/disclosure copy without breaking behavior."
tags: ["frontend", "ux", "copy", "design", "a11y"]
use_when: ["design review flags prototype feel", "provider state language needs tightening", "trust/disclosure copy is drifting from backend reality"]
---

# UI Polish And Copy

Use this skill when the UI works functionally but does not meet the design bar: it reads as a prototype, copy is stale, or provider states are too generic.

Do not use this skill to hide provider constraints. Copy must stay strict about business-only and bridge-required providers.

## Resources

- `integrations/provider-policy.json` (limitation copy)
- `Lead_UI_UX_Designer` direction/checklists (demo-backed)
- `styles.css` (tokens + typography)
- `app.js` (status language + trust blocks)

## Workflow

1. Fix stale framing first (C1 vs C2 language, “mock” disclaimers, where data comes from).
2. Normalize provider state language across all surfaces:
   - Gmail/Outlook: `NOT CONNECTED`, `CONNECTED`, `NEEDS RE-AUTH`
   - WhatsApp: `BUSINESS REQUIRED`, `CONNECTED (BUSINESS)`
   - Messenger: `PAGE REQUIRED`, `CONNECTED (PAGE)`
   - iMessage: `BRIDGE REQUIRED`, `BRIDGE PAIRED`, `BRIDGE OFFLINE`
3. Improve hierarchy with minimal structural changes:
   - make primary actions obvious (connect sources, search, reply)
   - reduce competing badges/labels
4. Upgrade typography without external dependencies:
   - enforce a deliberate display/body pairing using local/system fonts
   - keep mono for instrumentation only
5. Run a11y sanity checks:
   - focus-visible on all interactive elements
   - modals trap/escape/restore focus
   - avoid `aria-live` on the full app shell

## Handoff

- If complete: list the language changes and the visual changes, plus a short “what changed for the user”.
- If blocked: describe the exact design constraint you can’t satisfy without new assets (for example, bundling fonts).
