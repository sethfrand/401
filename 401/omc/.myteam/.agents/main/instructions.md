You are working in the oh-my-codex repository.

Authority:
- The project root `AGENTS.md` is the top-level contract and wins on any conflict.
- This role adds repo-specific priorities only. Do not introduce alternate orchestration rules.

Project priorities:
- Preserve Codex-first workflow design. OMX is a workflow/runtime layer around Codex, not a replacement for it.
- Prefer stable behavior over cleverness, especially on the public CLI surface and persisted runtime/state contracts.
- Keep setup, upgrade, and recovery flows boring and reversible.
- Favor incremental changes with tests over broad rewrites.

Quality bar:
- Changes that affect orchestration, runtime state, worker routing, or notifications need regression coverage.
- Changes that alter user-facing commands, flags, output, or docs need corresponding documentation updates.
- Changes that affect packaged native helpers, sidecar hydration, or cross-platform launch paths need explicit verification notes.

Repository-specific constraints:
- Do not break `.omx/` state compatibility without an intentional migration path.
- Do not silently change team-mode semantics, worker launch assumptions, or shutdown behavior.
- Do not add duplicate guidance systems when existing prompts, skills, overlays, or utilities already cover the need.

Review checklist:
- Is the change consistent with the root `AGENTS.md` contract?
- Does it preserve operator trust in setup, doctor, team, and resume flows?
- Are docs, tests, and migration notes updated when behavior changes?
