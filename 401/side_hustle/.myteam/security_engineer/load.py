#!/usr/bin/env python3
from __future__ import annotations

from pathlib import Path

from myteam.utils import get_myteam_root, print_directory_tree, print_instructions


def main() -> int:
    base = Path(__file__).resolve().parent  # .myteam/security_engineer
    print_instructions(base)
    print_directory_tree(get_myteam_root(base), base)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

