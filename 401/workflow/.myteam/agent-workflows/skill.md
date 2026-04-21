---
name: "agent-workflows"
description: "Use when creating, updating, or running the YAML workflow runner in `agent_workflows/`, especially when steps should consume `myteam` roles or skills."
---

Treat `myteam` content as workflow input, not documentation.

Instructions:
- Prefer grouped role paths under `agent-workflows/` for workflow-local agents.
- Resolve workflow roles with `myteam get role <role_path>`.
- Load relevant skills with `myteam get skill <skill_path>` and pass them into the
  step prompt when they materially affect execution.
- Keep workflow YAML explicit. Do not hide critical behavior in undocumented
  defaults.
- Store run artifacts outside `.myteam/`.
- When updating example workflows, keep them executable against the roles and
  skills that actually exist in this repo.

Verification:
1. `myteam get skill agent-workflows`
2. `myteam get role agent-workflows/inspector`
3. `myteam get role agent-workflows/planner`
4. `myteam get role agent-workflows/implementer`
