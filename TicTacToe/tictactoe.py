#!/usr/bin/env python3
"""Simple CLI Tic-Tac-Toe for two players."""

from __future__ import annotations

from typing import List, Optional
import os
import sys


RESET = "\033[0m"
RED = "\033[31m"
BLUE = "\033[34m"
USE_COLOR = sys.stdout.isatty() and "NO_COLOR" not in os.environ


WINNING_LINES = (
    (0, 1, 2),
    (3, 4, 5),
    (6, 7, 8),
    (0, 3, 6),
    (1, 4, 7),
    (2, 5, 8),
    (0, 4, 8),
    (2, 4, 6),
)


def colorize(cell: str) -> str:
    if not USE_COLOR:
        return cell
    if cell == "X":
        return f"{RED}{cell}{RESET}"
    if cell == "O":
        return f"{BLUE}{cell}{RESET}"
    return cell


def render_board(board: List[str]) -> str:
    rows = []
    for r in range(3):
        row = []
        for c in range(3):
            idx = r * 3 + c
            cell = board[idx]
            display = cell if cell != " " else str(idx + 1)
            row.append(colorize(display))
        rows.append(" " + " | ".join(row) + " ")
    return "\n---+---+---\n".join(rows)


def check_winner(board: List[str]) -> Optional[str]:
    for a, b, c in WINNING_LINES:
        if board[a] != " " and board[a] == board[b] == board[c]:
            return board[a]
    return None


def is_draw(board: List[str]) -> bool:
    return all(cell != " " for cell in board)


def prompt_move(player: str, board: List[str]) -> int:
    while True:
        raw = input(f"Player {player}, choose a square (1-9): ").strip()
        if not raw.isdigit():
            print("Please enter a number from 1 to 9.")
            continue
        choice = int(raw)
        if choice < 1 or choice > 9:
            print("Please choose a number from 1 to 9.")
            continue
        idx = choice - 1
        if board[idx] != " ":
            print("That square is already taken. Try again.")
            continue
        return idx


def play_game() -> None:
    board = [" "] * 9
    current = "X"

    print("Welcome to Tic-Tac-Toe!\n")
    while True:
        print(render_board(board))
        print()
        move = prompt_move(current, board)
        board[move] = current

        winner = check_winner(board)
        if winner:
            print(render_board(board))
            print(f"\nPlayer {winner} wins!")
            break
        if is_draw(board):
            print(render_board(board))
            print("\nIt's a draw!")
            break

        current = "O" if current == "X" else "X"


def main() -> None:
    while True:
        play_game()
        again = input("Play again? (y/n): ").strip().lower()
        if again not in {"y", "yes"}:
            print("Goodbye!")
            break


if __name__ == "__main__":
    main()
