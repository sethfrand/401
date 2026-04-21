---
name: "agent-workflows"
description: "Build or update Codex/myteam agent workflows from the `/agent_workflows` template. Use when asked to scaffold a workflow, adapt the runner, or create workflow-specific agents that follow this repo's workflow contract."
---

Use this skill as the entry point for workflow work based on `/agent_workflows`.

Workflow:
1. Read `agent_workflows/README.md` and inspect the matching template files before making changes.
2. Route end-to-end workflow implementation to the `workflow-builder` role when the request is to create or adapt a concrete workflow package.
3. Preserve the template contract unless the user explicitly requests a different protocol:
   - workflow YAML uses `version: 1`
   - steps run sequentially
   - each step returns JSON with `status` and `handoff_summary`
   - role instructions are resolved through `myteam get role --role <name>`
4. Reuse the template structure when it fits:
   - `scripts/` for the runner and shims
   - `schemas/` for the shared output contract
   - `workflows/` for example or target YAML definitions
   - `README.md` for operator-facing usage
5. Keep `.myteam/` limited to roles, skills, and tool entrypoints. Store plans and run artifacts outside `.myteam/`.

Validation checklist:
1. Verify discovery with `myteam get skill agent-workflows`.
2. Verify the owning role with `myteam get role agent-workflows/workflow-builder`.
3. If workflow code changes, run the closest safe local verification path, preferably with mocks first.
