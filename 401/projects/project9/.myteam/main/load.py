#!/usr/bin/env python3
from __future__ import annotations

from pathlib import Path

from myteam.utils import print_instructions, print_directory_tree, get_myteam_root


def main() -> int:
    base = Path(__file__).resolve().parent  # .myteam/main
    print_instructions(base)
    # Keep this compatible with the minimal myteam.utils surface.
    print_directory_tree(get_myteam_root(base), base)

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
