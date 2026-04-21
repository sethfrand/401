# Terminal Subway Runner UX Spec

## Design Goals

- Keep the playfield readable at speed with ASCII-first symbols.
- Make each obstacle type visually distinct without relying on color alone.
- Keep controls simple and centered on letter keys that work in most terminals.
- Preserve a clear separation between HUD, lane space, and state prompts.

## Minimum Terminal Size

- Minimum supported terminal size: 80 columns x 24 rows
- Preferred size: 100 columns x 30 rows or larger
- If the terminal is smaller than the minimum, the game should pause before a run starts and show a resize message rather than clipping the playfield

## Screen Layout

### Start Screen

Purpose:
- Explain the fantasy quickly
- Teach controls once
- Let the player start immediately

Layout from top to bottom:
- Title line centered: `TERMINAL SUBWAY RUNNER`
- Short subtitle centered: `Three lanes. One life. Stay moving.`
- Controls block centered
- Obstacle legend centered
- Start prompt centered near the lower third

Suggested content:

```text
                    TERMINAL SUBWAY RUNNER
                 Three lanes. One life. Stay moving.

                     Move: A / D or Left / Right
                     Jump: W or Space
                     Slide: S
                     Quit: Q

                     _  hurdle, jump over it
                     ^  gate, slide under it
                     #  train, avoid entirely
                     *  coin, collect it

                 Press ENTER to start
```

### In-Run Screen

Layout from top to bottom:
- Row 1: HUD line
- Row 2: thin divider line
- Rows 3 through bottom-2: scrolling playfield
- Bottom row: short status hint

HUD content:
- `Score`
- `Coins`
- `Distance`
- `Speed`
- Optional transient state on the far right: `JUMP`, `SLIDE`, or blank

Suggested HUD format:

```text
Score 0180   Coins 03   Distance 124m   Speed 1.4x            JUMP
-------------------------------------------------------------------
```

Playfield structure:
- Three lanes of equal width
- One visible divider between lanes using vertical bars
- The player occupies the bottom playable row
- World objects spawn near the top and move downward one row at a time

Suggested lane framing:

```text
            |          |          
     *      |    _     |          
            |          |     #    
            |          |          
            |    ^     |          
            |          |          
            |          |          
            |    A     |          
```

Playfield rules:
- Keep at least one blank row between the HUD divider and the first active obstacle row when possible
- The player should remain fixed on the last playable row to reduce visual tracking load
- Lane dividers should remain static to anchor motion perception

Bottom status hint:
- Normal play: `A/D move  W/Space jump  S slide  Q quit`
- If the terminal is too small: replace the playfield with a resize message

### Game-Over Screen

Purpose:
- Confirm why the run ended
- Show the run summary
- Support immediate restart

Layout:
- Centered `RUN OVER`
- One-line collision reason if available
- Summary block with score, distance, coins, and top speed reached
- Restart prompt

Suggested content:

```text
                           RUN OVER
                   Crashed into a train

                     Score: 0480
                     Coins: 11
                     Distance: 362m
                     Top Speed: 1.9x

                Press R to run again or Q to quit
```

## Symbol System

### Player

- Running: `A`
- Jumping: `^A^`
- Sliding: `_A_`

Implementation note:
- The renderer may collapse jumping and sliding to a single-cell player marker if width is tight, but the preferred presentation is a 3-character state marker centered in the lane.
- If a single-cell fallback is needed, use `A` for running, `"` for jumping, and `_` for sliding, while the HUD state label confirms the current action.

### Obstacles And Collectibles

- Low barrier, requires jump: `_`
- High gate, requires slide: `^`
- Train or wall blocker, requires lane change: `#`
- Coin: `*`

Symbol rules:
- Do not reuse `_`, `^`, `#`, or `*` for decorative UI
- Keep obstacle symbols one cell wide in the game grid so hit detection remains legible

## Color Guidance

Preferred color mapping when color is available:
- Player: cyan or bright white
- Coin: yellow
- Low barrier: green
- High gate: magenta
- Train or wall blocker: red
- HUD labels: white
- Divider line and lane separators: dim white or blue
- Critical prompts such as game over: red or bright white

No-color fallback:
- The game must remain fully understandable in monochrome
- Symbols, spacing, and labels must communicate meaning without color
- Any state-only color cue must also appear as text in the HUD or prompt line

## Controls And Feedback

Primary keys:
- Move left: `a`
- Move right: `d`
- Jump: `w`
- Slide: `s`
- Start: `Enter`
- Restart after loss: `r`
- Quit: `q`

Secondary keys if terminal input handling is reliable:
- Left arrow
- Right arrow
- Space for jump

Feedback expectations:
- Lane changes should register on the next frame with no animation dependency
- Jump and slide should trigger an immediate HUD state label for their active duration
- Invalid movement at the lane edge should do nothing visually except keep the player in place
- Restart should return directly to a fresh run without reprinting setup instructions elsewhere

## Readability And Accessibility

- Use a stable three-lane grid every frame; avoid shaking the screen or shifting the HUD
- Keep text prompts outside the active obstacle rows
- Use short words in the HUD to reduce scan time
- Do not depend on blinking text for state changes
- Keep the game playable with letter keys only
- Maintain one clear blank-space margin on the left and right of the playfield when the terminal width permits
- If color initialization fails, continue in monochrome instead of exiting

## Motion And Density Guidance

- Treat downward row movement as the primary motion cue
- Start with sparse obstacle density so new players can read the symbol system in the first few seconds
- Increase difficulty by speeding row updates and slightly increasing obstacle frequency, not by filling every row
- Avoid spawning impossible patterns:
  - no full-width wall across all three lanes in a single row
  - no jump and slide obstacle stacked in the same lane on consecutive unavoidable rows
  - coins may share rows with safe lanes, but should not hide obstacle readability

## Developer Implementation Boundaries

- Approved implementation files remain:
  - `subway_runner.py`
  - `README.md`
  - `tests/test_subway_runner.py`
- Keep rendering ASCII-first even if the terminal supports richer glyphs
- Preserve the three-lane framing and the symbol meanings in this spec
- The developer may simplify the player marker to single-cell fallback behavior when terminal width is constrained
- The developer may omit arrow-key support if terminal compatibility is inconsistent, but `a`, `d`, `w`, `s`, `q`, `r`, and `Enter` must work
- The developer should keep state labels and summary wording close to this spec, but exact spacing may adapt to terminal size

## Handoff Contract

Summary:
- Defined an implementation-ready terminal UX for a three-lane ASCII-first endless runner, including all screen layouts, symbol meanings, controls, color fallback rules, and developer guardrails.

Changed files:
- `docs/specs/terminal-subway-runner-ux-spec.md`

Open risks/blockers:
- Arrow-key and space-bar handling may vary by terminal, so the implementation should treat letter keys as the required path.
- The preferred three-character player marker may need to collapse to a narrower fallback on small terminals.
- Color pair availability differs across terminals, so the implementation must tolerate monochrome mode cleanly.

Ready for: developer
