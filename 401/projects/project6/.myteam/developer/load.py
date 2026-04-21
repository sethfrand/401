#!/usr/bin/env python3
from __future__ import annotations

from pathlib import Path

from myteam.utils import print_instructions


def main() -> int:
    base = Path(__file__).resolve().parent
    print_instructions(base)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
