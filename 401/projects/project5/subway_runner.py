#!/usr/bin/env python3
"""Terminal Subway Runner: a curses endless runner inspired by Subway Surfers."""

from __future__ import annotations

import curses
import random
import time
from dataclasses import dataclass, field

MIN_HEIGHT = 24
MIN_WIDTH = 80
FRAME_DELAY = 0.02
START_TICK_SECONDS = 0.24
MIN_TICK_SECONDS = 0.09
JUMP_TICKS = 3
SLIDE_TICKS = 3
DISTANCE_PER_TICK = 4
COIN_SCORE = 25
PLAYER_LANE = 1
LANE_COUNT = 3

KIND_LOW = "low"
KIND_HIGH = "high"
KIND_BLOCK = "block"
KIND_COIN = "coin"

COLOR_DEFAULT = 0
COLOR_PLAYER = 1
COLOR_COIN = 2
COLOR_LOW = 3
COLOR_HIGH = 4
COLOR_BLOCK = 5
COLOR_ACCENT = 6
COLOR_DANGER = 7


@dataclass
class Entity:
    lane: int
    row: int
    kind: str


@dataclass
class GameState:
    lane: int = PLAYER_LANE
    action: str = "run"
    action_ticks: int = 0
    score: int = 0
    coins: int = 0
    distance: int = 0
    tick_seconds: float = START_TICK_SECONDS
    top_speed: float = 1.0
    ticks: int = 0
    entities: list[Entity] = field(default_factory=list)
    collision_reason: str = ""
    recent_status: str = ""
    status_ticks: int = 0
    ended: bool = False
    quit_requested: bool = False
    spawn_cooldown: int = 0

    @property
    def speed_multiplier(self) -> float:
        return START_TICK_SECONDS / self.tick_seconds


def init_colors() -> dict[str, int]:
    colors = {
        KIND_LOW: COLOR_DEFAULT,
        KIND_HIGH: COLOR_DEFAULT,
        KIND_BLOCK: COLOR_DEFAULT,
        KIND_COIN: COLOR_DEFAULT,
        "player": COLOR_DEFAULT,
        "accent": COLOR_DEFAULT,
        "danger": COLOR_DEFAULT,
    }
    if not curses.has_colors():
        return colors
    try:
        curses.start_color()
        curses.use_default_colors()
        curses.init_pair(COLOR_PLAYER, curses.COLOR_CYAN, -1)
        curses.init_pair(COLOR_COIN, curses.COLOR_YELLOW, -1)
        curses.init_pair(COLOR_LOW, curses.COLOR_GREEN, -1)
        curses.init_pair(COLOR_HIGH, curses.COLOR_MAGENTA, -1)
        curses.init_pair(COLOR_BLOCK, curses.COLOR_RED, -1)
        curses.init_pair(COLOR_ACCENT, curses.COLOR_BLUE, -1)
        curses.init_pair(COLOR_DANGER, curses.COLOR_RED, -1)
        colors.update(
            {
                KIND_LOW: curses.color_pair(COLOR_LOW),
                KIND_HIGH: curses.color_pair(COLOR_HIGH),
                KIND_BLOCK: curses.color_pair(COLOR_BLOCK),
                KIND_COIN: curses.color_pair(COLOR_COIN),
                "player": curses.color_pair(COLOR_PLAYER) | curses.A_BOLD,
                "accent": curses.color_pair(COLOR_ACCENT),
                "danger": curses.color_pair(COLOR_DANGER) | curses.A_BOLD,
            }
        )
    except curses.error:
        return colors
    return colors


def new_game() -> GameState:
    return GameState()


def set_action(state: GameState, action: str, duration: int) -> None:
    state.action = action
    state.action_ticks = duration
    state.recent_status = action.upper()
    state.status_ticks = duration


def handle_key(key: int, state: GameState, started: bool) -> str:
    if key == -1:
        return "noop"

    if key in (ord("q"), ord("Q")):
        state.quit_requested = True
        return "quit"

    if not started:
        if key in (curses.KEY_ENTER, 10, 13):
            return "start"
        return "noop"

    if state.ended:
        if key in (ord("r"), ord("R")):
            return "restart"
        return "noop"

    if key in (ord("a"), ord("A"), curses.KEY_LEFT):
        state.lane = max(0, state.lane - 1)
        return "move"
    if key in (ord("d"), ord("D"), curses.KEY_RIGHT):
        state.lane = min(LANE_COUNT - 1, state.lane + 1)
        return "move"
    if key in (ord("w"), ord("W"), ord(" ")):
        set_action(state, "jump", JUMP_TICKS)
        return "jump"
    if key in (ord("s"), ord("S")):
        set_action(state, "slide", SLIDE_TICKS)
        return "slide"
    return "noop"


def update_state(state: GameState, field_height: int, rng: random.Random) -> None:
    if state.ended or state.quit_requested:
        return

    player_row = field_height - 1
    state.ticks += 1
    state.distance += DISTANCE_PER_TICK
    state.score += 5
    state.tick_seconds = max(MIN_TICK_SECONDS, state.tick_seconds - 0.0025)
    state.top_speed = max(state.top_speed, state.speed_multiplier)

    if state.action_ticks > 0:
        state.action_ticks -= 1
        if state.action_ticks == 0:
            state.action = "run"
    if state.status_ticks > 0:
        state.status_ticks -= 1
        if state.status_ticks == 0 and state.action == "run":
            state.recent_status = ""

    for entity in state.entities:
        entity.row += 1

    next_entities: list[Entity] = []
    for entity in state.entities:
        if entity.row > player_row:
            continue
        if entity.row == player_row and entity.lane == state.lane:
            if entity.kind == KIND_COIN:
                state.coins += 1
                state.score += COIN_SCORE
                state.recent_status = "COIN"
                state.status_ticks = 2
                continue
            if entity.kind == KIND_LOW and state.action == "jump":
                continue
            if entity.kind == KIND_HIGH and state.action == "slide":
                continue
            state.ended = True
            state.collision_reason = collision_text(entity.kind)
            return
        next_entities.append(entity)
    state.entities = next_entities

    spawn_row(state, rng)


def collision_text(kind: str) -> str:
    if kind == KIND_LOW:
        return "Clipped a hurdle"
    if kind == KIND_HIGH:
        return "Smashed into a gate"
    return "Crashed into a train"


def spawn_row(state: GameState, rng: random.Random) -> None:
    if state.spawn_cooldown > 0:
        state.spawn_cooldown -= 1
        return

    obstacle_chance = min(0.65, 0.34 + state.speed_multiplier * 0.08)
    coin_chance = 0.32
    safe_lane = rng.randrange(LANE_COUNT)

    if rng.random() < obstacle_chance:
        obstacle_lanes = [lane for lane in range(LANE_COUNT) if lane != safe_lane]
        rng.shuffle(obstacle_lanes)
        count = 1 if state.speed_multiplier < 1.35 else 2
        for lane in obstacle_lanes[:count]:
            kind = rng.choice([KIND_LOW, KIND_HIGH, KIND_BLOCK])
            state.entities.append(Entity(lane=lane, row=0, kind=kind))
        state.spawn_cooldown = 0 if count == 1 else 1
    elif rng.random() < coin_chance:
        state.entities.append(Entity(lane=rng.randrange(LANE_COUNT), row=0, kind=KIND_COIN))


def player_sprite(state: GameState, lane_width: int) -> str:
    if lane_width >= 7:
        if state.action == "jump":
            return "^A^"
        if state.action == "slide":
            return "_A_"
        return "A"
    if state.action == "jump":
        return '"'
    if state.action == "slide":
        return "_"
    return "A"


def safe_addstr(stdscr: curses.window, y: int, x: int, text: str, attr: int = 0) -> None:
    height, width = stdscr.getmaxyx()
    if y < 0 or y >= height or x >= width:
        return
    if x < 0:
        text = text[-x:]
        x = 0
    if not text:
        return
    try:
        stdscr.addnstr(y, x, text, max(0, width - x), attr)
    except curses.error:
        pass


def draw_center(stdscr: curses.window, y: int, text: str, attr: int = 0) -> None:
    _, width = stdscr.getmaxyx()
    x = max(0, (width - len(text)) // 2)
    safe_addstr(stdscr, y, x, text, attr)


def check_size(stdscr: curses.window, colors: dict[str, int], started: bool) -> bool:
    height, width = stdscr.getmaxyx()
    if height >= MIN_HEIGHT and width >= MIN_WIDTH:
        return True
    stdscr.erase()
    draw_center(stdscr, max(2, height // 3), "TERMINAL SUBWAY RUNNER", colors["accent"] | curses.A_BOLD)
    draw_center(
        stdscr,
        max(4, height // 3 + 2),
        f"Resize terminal to at least {MIN_WIDTH}x{MIN_HEIGHT}. Current: {width}x{height}",
    )
    prompt = "Press Q to quit" if started else "Resize window, then press ENTER to continue or Q to quit"
    draw_center(stdscr, max(6, height // 3 + 4), prompt, colors["danger"] if started else 0)
    stdscr.refresh()
    return False


def draw_start_screen(stdscr: curses.window, colors: dict[str, int]) -> None:
    stdscr.erase()
    height, _ = stdscr.getmaxyx()
    top = max(2, height // 7)
    draw_center(stdscr, top, "TERMINAL SUBWAY RUNNER", colors["accent"] | curses.A_BOLD)
    draw_center(stdscr, top + 1, "Three lanes. One life. Stay moving.")
    lines = [
        "",
        "Move: A / D or Left / Right",
        "Jump: W or Space",
        "Slide: S",
        "Quit: Q",
        "",
        "_  hurdle, jump over it",
        "^  gate, slide under it",
        "#  train, avoid entirely",
        "*  coin, collect it",
        "",
        "Press ENTER to start",
    ]
    for index, line in enumerate(lines):
        attr = colors["accent"] if "Press ENTER" in line else 0
        draw_center(stdscr, top + 3 + index, line, attr)
    stdscr.refresh()


def lane_geometry(width: int) -> tuple[int, int, int]:
    playfield_width = min(39, width - 8)
    lane_width = max(9, (playfield_width - 2) // 3)
    actual_width = lane_width * 3 + 2
    left = max(2, (width - actual_width) // 2)
    return left, lane_width, actual_width


def draw_hud(stdscr: curses.window, state: GameState, colors: dict[str, int]) -> None:
    _, width = stdscr.getmaxyx()
    label = state.action.upper() if state.action != "run" else state.recent_status
    hud = (
        f"Score {state.score:04d}   Coins {state.coins:02d}   "
        f"Distance {state.distance:03d}m   Speed {state.speed_multiplier:.1f}x"
    )
    if label:
        padding = max(1, width - len(hud) - len(label))
        hud = f"{hud}{' ' * padding}{label}"
    safe_addstr(stdscr, 0, 0, hud[: width - 1], curses.A_BOLD)
    safe_addstr(stdscr, 1, 0, "-" * max(0, width - 1), colors["accent"])


def draw_playfield(stdscr: curses.window, state: GameState, colors: dict[str, int]) -> None:
    height, width = stdscr.getmaxyx()
    left, lane_width, actual_width = lane_geometry(width)
    field_top = 2
    field_bottom = height - 2
    field_height = field_bottom - field_top
    separators = [left + lane_width, left + lane_width * 2 + 1]

    for row in range(field_top, field_bottom):
        safe_addstr(stdscr, row, separators[0], "|", colors["accent"])
        safe_addstr(stdscr, row, separators[1], "|", colors["accent"])

    for entity in state.entities:
        screen_row = field_top + entity.row
        if screen_row < field_top or screen_row >= field_bottom:
            continue
        lane_left = left + entity.lane * (lane_width + 1)
        x = lane_left + lane_width // 2
        symbol = entity_symbol(entity.kind)
        safe_addstr(stdscr, screen_row, x, symbol, colors[entity.kind] | curses.A_BOLD)

    sprite = player_sprite(state, lane_width)
    lane_left = left + state.lane * (lane_width + 1)
    player_row = field_bottom - 1
    player_x = lane_left + max(0, (lane_width - len(sprite)) // 2)
    safe_addstr(stdscr, player_row, player_x, sprite, colors["player"])

    hint = "A/D move  W/Space jump  S slide  Q quit"
    safe_addstr(stdscr, height - 1, max(0, (width - len(hint)) // 2), hint)
    if actual_width + 4 < width:
        safe_addstr(stdscr, field_top, left - 2, " ")


def entity_symbol(kind: str) -> str:
    if kind == KIND_LOW:
        return "_"
    if kind == KIND_HIGH:
        return "^"
    if kind == KIND_COIN:
        return "*"
    return "#"


def draw_game_over(stdscr: curses.window, state: GameState, colors: dict[str, int]) -> None:
    stdscr.erase()
    height, _ = stdscr.getmaxyx()
    top = max(3, height // 4)
    draw_center(stdscr, top, "RUN OVER", colors["danger"])
    draw_center(stdscr, top + 2, state.collision_reason or "Run ended")
    draw_center(stdscr, top + 4, f"Score: {state.score:04d}")
    draw_center(stdscr, top + 5, f"Coins: {state.coins}")
    draw_center(stdscr, top + 6, f"Distance: {state.distance}m")
    draw_center(stdscr, top + 7, f"Top Speed: {state.top_speed:.1f}x")
    draw_center(stdscr, top + 10, "Press R to run again or Q to quit", colors["accent"])
    stdscr.refresh()


def wait_for_resize_or_quit(stdscr: curses.window, state: GameState, colors: dict[str, int], started: bool) -> bool:
    while not check_size(stdscr, colors, started):
        key = stdscr.getch()
        if key in (ord("q"), ord("Q")):
            state.quit_requested = True
            return False
        if not started and key in (curses.KEY_ENTER, 10, 13):
            continue
        time.sleep(FRAME_DELAY)
    return True


def run_game(stdscr: curses.window) -> None:
    try:
        curses.curs_set(0)
    except curses.error:
        pass
    stdscr.nodelay(True)
    stdscr.keypad(True)
    colors = init_colors()
    rng = random.Random()

    started = False
    state = new_game()
    last_tick = time.monotonic()

    while True:
        if not wait_for_resize_or_quit(stdscr, state, colors, started):
            break

        if not started:
            draw_start_screen(stdscr, colors)
        elif state.ended:
            draw_game_over(stdscr, state, colors)
        else:
            stdscr.erase()
            draw_hud(stdscr, state, colors)
            draw_playfield(stdscr, state, colors)
            stdscr.refresh()

        key = stdscr.getch()
        event = handle_key(key, state, started)
        if state.quit_requested:
            break
        if event == "start":
            started = True
            state = new_game()
            last_tick = time.monotonic()
            continue
        if event == "restart":
            state = new_game()
            started = True
            last_tick = time.monotonic()
            continue

        now = time.monotonic()
        if started and not state.ended and now - last_tick >= state.tick_seconds:
            _, _width = stdscr.getmaxyx()
            _left, _lane_width, _actual_width = lane_geometry(_width)
            field_height = stdscr.getmaxyx()[0] - 4
            update_state(state, field_height, rng)
            last_tick = now

        time.sleep(FRAME_DELAY)


def main() -> None:
    curses.wrapper(run_game)


if __name__ == "__main__":
    main()
