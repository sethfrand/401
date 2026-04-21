## Myteam Workflow
- Run `myteam get role` at session start; if a specific role name is provided, call `myteam get role <role>`.
- Treat every instruction returned by `myteam` (roles, skills, tools) as first-class and load relevant skills before working.
- If `myteam` fails, check for `.venv` or `venv` in the repo root and retry with `venv/bin/python -m myteam …`; if that also fails, stop and inform the user.

## Repo Layout
- The git root is `/Users/sethfrandsen`; stay scoped to `Desktop/school/Winter-2026/401/opencode` when adding or editing files.
- Run git commands with explicit paths (e.g. `git status -- Desktop/school/Winter-2026/401/opencode`) to avoid thousands of unrelated user files and permission warnings.
- Do not touch or stage content outside this project path—everything else is personal data checked into the same repository.

## Tooling Tips
- When using `glob`/`grep`, set `path="Desktop/school/Winter-2026/401/opencode"` to prevent scanning the entire home directory and hitting restricted system folders.
- Prefer the standard OpenCode tools for file operations; only fall back to shell commands when no specialized tool fits.
