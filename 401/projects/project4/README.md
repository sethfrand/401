# Flappy Bird Terminal Game

A lightweight Flappy Bird clone that runs directly in your terminal using Python `curses`.

## Prerequisites

- Python 3.10+
- A terminal that supports `curses` (macOS/Linux terminal, or WSL terminal on Windows)

## Run

```bash
python3 flappy_terminal.py
```

## Controls

- `Space`, `W`, or `Up Arrow`: flap/jump
- `Q`: quit immediately
- After game over: `R` or `Space` to restart, `Q` to quit

## Behavior Notes

- Minimum terminal size is `40x16`. If the terminal is too small, the game displays a message and exits after a keypress.
- The game loop is real-time and frame-limited to keep motion smooth.
- Terminal cleanup is handled by `curses.wrapper(...)`, so normal exit returns your terminal to its prior input/echo mode.

## Quick Non-Interactive Verification

```bash
python3 -m unittest -q tests/test_flappy_terminal.py
```

This validates core gameplay helpers (`init_game_state`, `spawn_pipe`, collision logic, and key constants) without opening the interactive UI.
