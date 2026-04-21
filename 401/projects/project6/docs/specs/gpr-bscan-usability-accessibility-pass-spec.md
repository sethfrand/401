# GPR B-Scan Usability And Accessibility Pass

This document is the authoritative UX addendum for the `bscan/` variant usability pass. It supplements [docs/specs/gpr-bscan-ui-spec.md](/Users/sethfrandsen/Desktop/school/Winter-2026/401/projects/project6/docs/specs/gpr-bscan-ui-spec.md) and overrides earlier layout and presentation choices where they conflict.

## Goal

Reduce layout friction and make the existing `bscan/` game easier to understand and use without changing the core mechanics. The pass should improve three things first:

1. The surface map, B-scan, and subsurface panel must feel visible together on typical laptop screens.
2. The player’s primary actions must be easier to find and understand.
3. Status/help text must become clearer and less repetitive.

## Diagnosed UX Problems

- The top bar is too tall relative to the playable workspace, which reduces the visible size of all three live panels.
- The current layout treats title, HUD, controls, legends, and instructions as equally prominent, which creates visual competition.
- Status text is split across the header, B-scan panel, truth panel, and footer, so the player has to scan too many places for the current state.
- The surface map and right-side sensor stack feel like separate islands instead of one coordinated survey workspace.
- On narrow screens, the stacked views are technically visible, but the hierarchy is weak and the control region appears too detached from the main play surface.

## Layout Direction

### Desktop Priority

- Target breakpoint: `min-width: 1180px`
- Convert the main workspace to a flatter, more dashboard-like layout with less vertical chrome.
- Keep all three views visible together, but rebalance them:
  - surface map: dominant visual anchor
  - B-scan: second priority
  - subsurface panel: compact support panel during play, expanded conceptually in debrief

### Desktop Structure

```text
+-----------------------------------------------------------------------------------+
| Compact top bar: title | objective (short) | mode | markers | reveal | actions   |
+-----------------------------------------------------------------------------------+
| Primary status strip: current interpretation | active tool state | key hint       |
+------------------------------------------+----------------------------------------+
| Surface Survey                           | Live B-Scan                            |
| large map                                | wave readout                           |
| active cell, trail, markers              | newest trace emphasis                  |
| reveal footprint                         | concise interpretation                 |
+------------------------------------------+--------------------+-------------------+
| Subsurface panel                         | reveal/debrief meta | compact legend   |
| local reveal during play / full map end  | timing or state     | feature cue      |
+-----------------------------------------------------------------------------------+
```

### Desktop Sizing Rules

- Reduce the top bar height by simplifying copy and tightening spacing.
- Add a dedicated compact status strip below the top bar so the footer no longer carries primary state.
- Keep the map and B-scan side by side in the first main row.
- Move the subsurface panel into a shorter second row spanning the workspace width.
- Recommended main row ratio:
  - top workspace row: `72%` to `76%` of available height
  - lower subsurface row: `24%` to `28%` of available height
- In the top workspace row:
  - surface map: `54%` to `58%`
  - B-scan: `42%` to `46%`

### Narrow-Screen Direction

- Keep all three views visible without tabs.
- Reduce panel chrome and internal padding before shrinking the canvases.
- Order:
  1. compact top bar
  2. status strip
  3. surface map
  4. B-scan
  5. subsurface panel
  6. touch controls
- Recommended heights:
  - map: `32vh` to `36vh`
  - B-scan: `24vh` to `28vh`
  - subsurface: `18vh` to `22vh`
- The status strip must remain visible above the views on narrow screens.

## Information Hierarchy

### Top Bar Content

- Keep only the following items in the top bar:
  - title
  - very short objective line
  - mode
  - markers remaining
  - reveal charges remaining
  - primary action buttons
- The position label should move out of the top bar and into the status strip or surface panel header.
- Avoid repeating long instruction text in the top bar.

### Status Strip

- Add a compact strip immediately below the top bar.
- It should become the single primary place for:
  - current interpretation summary
  - short detail/explanation
  - current position
  - active temporary state such as `Focused scan`, `Reveal active`, or `Paused`
- The footer should be demoted to short control reminders only, not primary gameplay messaging.

### Panel Headers

- Shorten panel header copy.
- Move nonessential legend content out of panel headers when space is tight.
- The B-scan panel should keep only:
  - title
  - newest trace emphasis cue
  - a very compact intensity legend
- The subsurface panel should keep:
  - title
  - current mode label (`Inactive`, `Local reveal`, `Debrief`)
  - optional reveal countdown or charge reminder

## Control Simplification

### Primary Actions

- Visually group actions by intent:
  - information gathering: `Focus Scan`, `Reveal`
  - commitment/system: `Mark`, `Pause`, `New Run`
- `Focus Scan`, `Reveal`, and `Mark` should read as the three primary gameplay actions.
- `Pause` and `New Run` should be visually quieter than the three primary gameplay actions.

### Touch Controls

- Keep the movement pad and action buttons closer to the main play area.
- Present touch actions in this order:
  - `Scan`
  - `Reveal`
  - `Mark`
  - `Pause`
  - `Reset`
- Ensure `Reveal` and `Mark` remain visually distinct.
- Prefer a two-row action layout on narrow screens if one long row feels crowded.

## Readability Changes

### Text Density

- Replace long repeated help sentences with one short sentence per region.
- Use one persistent summary and one optional detail line, not multiple competing paragraphs with equal visual weight.
- Keep the truth-panel helper copy short when inactive, for example:
  - `Reveal a local 5 x 5 slice.`

### Visual Clarity

- Reduce padding, margins, and border weight before shrinking interactive surfaces.
- Keep contrast high on:
  - active cart cell
  - reveal footprint
  - newest B-scan trace
  - truth-panel mode label
- Avoid letting decorative gradients compete with the canvases.

## Accessibility Priorities

### Keyboard

- Ensure the visual focus state is easy to track across the compacted top bar and touch controls.
- Keep keyboard hints concise and near the status strip or footer.
- Do not require the player to scan multiple regions to determine the active state.

### Screen Reader And Live Status

- Use the status strip as the main spoken summary source.
- The B-scan detail and truth-panel mode should still be individually available, but the player should hear one coherent primary status update.
- Position, mode, and reveal availability should be available as concise state text, not only visual chips.

### Touch And Motor Accessibility

- Maintain `44 x 44px` minimum targets.
- Avoid layouts that require precision taps in crowded headers.
- Keep controls stable in location across states; avoid shifting action buttons between rows when labels change.

## Implementation Priorities

1. Reclaim vertical space by compacting the top bar and promoting a dedicated status strip.
2. Re-layout the main workspace so the subsurface panel becomes a shorter lower row instead of competing vertically with the B-scan.
3. Simplify and consolidate helper text.
4. Re-group action buttons into clearer gameplay vs system clusters.
5. Tighten narrow-screen spacing and touch-control layout.

## Explicit Implementation Boundaries

- Keep all existing core mechanics intact:
  - movement
  - focus scan
  - reveal charges
  - 3-marker rule
  - debrief truth map
- Do not add new game systems, overlays, tabs, or modal flows.
- Do not hide the surface map, B-scan, or subsurface panel behind toggles.
- The subsurface panel may become visually shorter during play, but it must remain present.
- Changes should stay inside:
  - `bscan/index.html`
  - `bscan/styles.css`
  - `bscan/game.js`

## Acceptance Criteria For The Developer

- The three live views feel visible together on a standard laptop viewport without excessive scrolling.
- The top bar is materially shorter than the current implementation.
- There is one obvious primary status region.
- The footer no longer carries the main gameplay state.
- Primary gameplay actions are easier to distinguish from secondary/system actions.
- Narrow-screen spacing is tighter and easier to scan.
- Accessibility behavior remains intact or improves.
