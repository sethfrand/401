# Terminal Subway Runner

ASCII-first endless runner for the terminal, inspired by Subway Surfers.

## Requirements

- Python 3
- macOS or Linux terminal with standard-library `curses`
- Terminal size of at least `80x24`

## Run

```bash
python3 subway_runner.py
```

## Controls

- `Enter`: start
- `a` / `d`: move lanes
- `w`: jump
- `s`: slide
- `q`: quit
- `r`: restart after a crash

Arrow keys for left/right and `Space` for jump may also work, but the letter keys are the supported path.

## Gameplay

- Avoid `_` hurdles by jumping.
- Avoid `^` gates by sliding.
- Avoid `#` trains by switching lanes.
- Collect `*` coins for bonus score.
- Speed ramps up during the run.

The HUD shows score, coins, distance, and speed while you play. If the terminal is too small, the game will pause and ask you to resize the window.
