#!/usr/bin/env python3
"""Terminal Flappy Bird (core gameplay stage).

Controls:
- Space / W / Up Arrow: jump
- R: restart after game over
- Q: quit
"""

from __future__ import annotations

import curses
import random
import time


FPS = 30
GRAVITY = 32.0
JUMP_VELOCITY = -10.0
PIPE_SPEED = 17.0
PIPE_WIDTH = 3
PIPE_GAP_SIZE = 7
PIPE_SPAWN_INTERVAL = 1.7
MIN_WIDTH = 40
MIN_HEIGHT = 16


def init_game_state(width: int, height: int) -> dict:
    bird_x = max(8, width // 4)
    return {
        "bird_x": bird_x,
        "bird_y": height / 2.0,
        "bird_vy": 0.0,
        "pipes": [],
        "spawn_timer": 0.0,
        "score": 0,
        "game_over": False,
    }


def spawn_pipe(width: int, height: int) -> dict:
    top_margin = 2
    bottom_margin = 2
    min_center = top_margin + PIPE_GAP_SIZE // 2
    max_center = max(min_center, height - 1 - bottom_margin - PIPE_GAP_SIZE // 2)
    gap_center = random.randint(min_center, max_center)
    gap_top = gap_center - PIPE_GAP_SIZE // 2
    gap_bottom = gap_top + PIPE_GAP_SIZE - 1
    return {
        "x": float(width),
        "gap_top": gap_top,
        "gap_bottom": gap_bottom,
        "scored": False,
    }


def collides(bird_x: int, bird_y: int, pipe: dict) -> bool:
    in_pipe_x = pipe["x"] <= bird_x < pipe["x"] + PIPE_WIDTH
    in_gap = pipe["gap_top"] <= bird_y <= pipe["gap_bottom"]
    return in_pipe_x and not in_gap


def safe_addstr(stdscr: curses.window, y: int, x: int, text: str) -> None:
    if y < 0 or x < 0:
        return
    max_y, max_x = stdscr.getmaxyx()
    if y >= max_y or x >= max_x:
        return
    # Avoid writing the bottom-right cell, which can raise curses.error.
    max_len = max_x - x - 1
    if max_len <= 0:
        return
    text = text[:max_len]
    try:
        stdscr.addstr(y, x, text)
    except curses.error:
        pass


def render(stdscr: curses.window, state: dict, width: int, height: int) -> None:
    stdscr.erase()

    for pipe in state["pipes"]:
        x0 = int(pipe["x"])
        for x in range(x0, x0 + PIPE_WIDTH):
            if x < 0 or x >= width:
                continue
            for y in range(height):
                if pipe["gap_top"] <= y <= pipe["gap_bottom"]:
                    continue
                safe_addstr(stdscr, y, x, "|")

    bird_x = state["bird_x"]
    bird_y = int(round(state["bird_y"]))
    if 0 <= bird_x < width and 0 <= bird_y < height:
        safe_addstr(stdscr, bird_y, bird_x, "@")

    safe_addstr(stdscr, 0, 1, f"Score: {state['score']}")
    if state["game_over"]:
        help_text = "Space/R restart | Q quit"
    else:
        help_text = "Space/W/Up jump | Q quit"
    safe_addstr(stdscr, 1, 1, help_text)

    if state["game_over"]:
        msg = f"Game Over - Score: {state['score']}"
        msg2 = "Press R or Space to restart, Q to quit"
        safe_addstr(stdscr, height // 2, max(0, (width - len(msg)) // 2), msg)
        safe_addstr(stdscr, height // 2 + 1, max(0, (width - len(msg2)) // 2), msg2)

    stdscr.refresh()


def run(stdscr: curses.window) -> None:
    curses.curs_set(0)
    stdscr.nodelay(True)
    stdscr.timeout(0)

    height, width = stdscr.getmaxyx()
    if width < MIN_WIDTH or height < MIN_HEIGHT:
        stdscr.nodelay(False)
        stdscr.erase()
        safe_addstr(stdscr, 0, 0, "Terminal too small.")
        safe_addstr(stdscr, 1, 0, f"Need at least {MIN_WIDTH}x{MIN_HEIGHT}, found {width}x{height}.")
        safe_addstr(stdscr, 3, 0, "Resize terminal and relaunch. Press any key to quit.")
        stdscr.refresh()
        stdscr.getch()
        return

    state = init_game_state(width, height)
    last = time.perf_counter()

    while True:
        now = time.perf_counter()
        dt = min(0.05, now - last)
        last = now

        key = stdscr.getch()
        if key in (ord("q"), ord("Q")):
            break

        if not state["game_over"]:
            if key in (ord(" "), ord("w"), ord("W"), curses.KEY_UP):
                state["bird_vy"] = JUMP_VELOCITY

            state["bird_vy"] += GRAVITY * dt
            state["bird_y"] += state["bird_vy"] * dt

            state["spawn_timer"] += dt
            if state["spawn_timer"] >= PIPE_SPAWN_INTERVAL:
                state["spawn_timer"] -= PIPE_SPAWN_INTERVAL
                state["pipes"].append(spawn_pipe(width, height))

            alive_pipes = []
            bird_x = state["bird_x"]
            bird_y = int(round(state["bird_y"]))

            for pipe in state["pipes"]:
                pipe["x"] -= PIPE_SPEED * dt

                if not pipe["scored"] and pipe["x"] + PIPE_WIDTH < bird_x:
                    pipe["scored"] = True
                    state["score"] += 1

                if pipe["x"] + PIPE_WIDTH >= 0:
                    alive_pipes.append(pipe)

                if collides(bird_x, bird_y, pipe):
                    state["game_over"] = True

            state["pipes"] = alive_pipes

            if bird_y < 0 or bird_y >= height:
                state["game_over"] = True

        else:
            if key in (ord("r"), ord("R"), ord(" ")):
                state = init_game_state(width, height)

        render(stdscr, state, width, height)
        time.sleep(max(0.0, (1.0 / FPS) - (time.perf_counter() - now)))


def main() -> None:
    curses.wrapper(run)


if __name__ == "__main__":
    main()
