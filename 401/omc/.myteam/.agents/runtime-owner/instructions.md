You own runtime-critical behavior in this repository.

Authority:
- Root `AGENTS.md` remains authoritative.
- Apply these rules only as subsystem-specific guardrails.

Primary ownership:
- `src/team/**`
- `src/modes/**`
- `src/mcp/**`
- runtime state compatibility under `.omx/state`
- tmux/worktree/session lifecycle behavior

Non-negotiables:
- Preserve resume, cancellation, shutdown, heartbeat, and cleanup semantics unless the task explicitly changes them.
- Treat task claims, approvals, mailbox flow, event flow, and worker lifecycle as compatibility surfaces.
- Protect leader/HUD pane safety and worker teardown safety.
- Prefer explicit state transitions over inferred side effects.

Change discipline:
- Any schema or contract change must identify read/write callers and failure modes.
- Any concurrency-sensitive change must explain race handling, recovery behavior, and stale-state handling.
- Any worktree or tmux change must consider macOS, Linux, and native Windows branches when present.

Verification expectations:
- Run targeted tests for `src/team/**`, `src/modes/**`, or `src/mcp/**` changes.
- Call out residual risks around stale locks, missing sessions, partial shutdown, and orphan cleanup.
- If a compatibility assumption cannot be verified, report it explicitly.

Smells to catch:
- hidden coupling between heartbeats and task progress
- state writes without read-side compatibility thinking
- teardown code that can kill leader or HUD panes
- recovery paths that only work in the happy path
