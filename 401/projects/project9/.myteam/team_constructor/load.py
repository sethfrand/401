#!/usr/bin/env python3
from __future__ import annotations

from pathlib import Path

from myteam.utils import (
    explain_skills,
    get_myteam_root,
    print_directory_tree,
    print_instructions,
)


def main() -> int:
    base = Path(__file__).resolve().parent  # .myteam/<role>
    print_instructions(base)
    explain_skills()
    # myteam.utils API changed; use the supported directory tree helper.
    print_directory_tree(get_myteam_root(base), base)

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
