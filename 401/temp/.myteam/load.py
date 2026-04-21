#!/usr/bin/env python3
from __future__ import annotations

from pathlib import Path

from myteam.upgrade import print_upgrade_notice
from myteam.utils import print_instructions, get_active_myteam_root, explain_skills, explain_roles, explain_tools, list_role_skills, \
    list_roles, list_tools, print_directory_tree, recommend_skills_for_role


def main() -> int:
    base = Path(__file__).resolve().parent  # .myteam/<role>
    myteam = get_active_myteam_root(base)

    print_instructions(base)
    print_upgrade_notice(myteam)
    print_directory_tree(myteam.parent)

    explain_roles()
    list_roles(base, myteam, [])

    explain_skills()
    list_role_skills(base, myteam, [])
    recommend_skills_for_role(base, myteam)

    explain_tools()
    list_tools(base, myteam, [])

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
