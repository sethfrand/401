# Brain Protocol Enforcement Design

> **Created:** 2026-02-27
> **Status:** Design Complete

## Summary

The brain (a Claude Agent SDK session) bypasses the worker decision protocol entirely — it uses its Bash and Write tools to do work directly instead of spawning workers via decision files. This causes the heartbeat to show "Workers: 0 active" even when the brain is clearly doing work. The fix enforces that the brain can ONLY orchestrate (read, search, write decisions) and MUST delegate all implementation work to workers.

Additionally, the worker spawn system uses `-p` (print-and-exit) mode, making workers non-interactive. Workers must be interactive so the orchestrator can answer questions and relay messages. The spawn system also needs proper worker type routing for claude-opus, claude-sonnet, and ollama (local LLM) workers.

## Architecture

Three-layer enforcement prevents the brain from doing direct work:

1. **Layer 1 — Remove Bash:** Remove `"Bash"` from `allowed_tools` in `BrainClient._brain_session()`. The brain cannot execute shell commands at all.

2. **Layer 2 — Restrict Write via `can_use_tool`:** Add a `can_use_tool` callback that only allows Write operations to paths under `/tmp/tron/`. The brain can write decision files and the task ledger but cannot write code, configs, or anything else.

3. **Layer 3 — System prompt reinforcement:** Update the brain's system prompt to explicitly list the three worker types available and emphasize that ALL implementation must go through workers.

Worker type routing maps decision `type` fields to launch commands:
- `"claude-opus"` → `claude --model opus --dangerously-skip-permissions`
- `"claude-sonnet"` → `claude --model sonnet --dangerously-skip-permissions`
- `"ollama"` → `ollama launch claude -- --dangerously-skip-permissions`

Workers are spawned as **interactive** tmux sessions. The objective is sent via `tmux send-keys` after the session starts, enabling bidirectional communication between the orchestrator and workers.

A singleton constraint limits local LLM workers: only one `ollama` worker can run at a time (GPU resource constraint). Multiple Claude API workers can run concurrently.

## Components

### brain_client.py

**Remove Bash from allowed_tools (line 75):**
Change `allowed_tools` from `["Read", "Grep", "Glob", "Write", "Bash"]` to `["Read", "Grep", "Glob", "Write"]`.

**Add `can_use_tool` callback:**
Define a callback function that checks Write operations:
- If tool is `"Write"` and the file path does not start with `/tmp/tron/`, return `PermissionResultDeny` with message: "Brain can only write to /tmp/tron/. Use spawn_worker decision to delegate work."
- All other allowed tools pass through with `PermissionResultAllow`.

Pass `can_use_tool=callback` to `ClaudeAgentOptions`.

### main.py — _handle_spawn_worker()

**Add WORKER_COMMANDS dict:**
```python
WORKER_COMMANDS = {
    "claude-opus": "claude --model opus --dangerously-skip-permissions",
    "claude-sonnet": "claude --model sonnet --dangerously-skip-permissions",
    "ollama": "ollama launch claude -- --dangerously-skip-permissions",
}
```

**Replace spawn logic:**
1. Look up worker type in `WORKER_COMMANDS`. Reject unknown types.
2. For `"ollama"` type: check `registry.get_running_workers_by_type("ollama")`. If any exist, reject with Slack message.
3. Spawn interactive session with the base command (no `-p`, no objective in command).
4. After successful spawn, send objective via `tmux.send_keys(session_name, objective)`.

### worker_registry.py

**Add `get_running_workers_by_type(worker_type: str)` method:**
Query: `SELECT * FROM workers WHERE status = 'running' AND type = ?`

### brain system_prompt.md

**Update worker type documentation:**
Add explicit list of available worker types (`claude-opus`, `claude-sonnet`, `ollama`) with descriptions of when to use each.

**Strengthen enforcement language:**
Emphasize that the brain has no Bash tool, Write is restricted to `/tmp/tron/`, and ALL implementation work MUST go through `spawn_worker` decisions.

## Data Flow

1. Brain receives objective (via user message or Slack)
2. Brain analyzes the objective using Read/Grep/Glob (allowed tools)
3. Brain writes `spawn_worker` decision to `/tmp/tron/brain-decisions/` (Write allowed for this path)
4. Daemon reads decision in `process_brain_decisions()`
5. Daemon looks up worker type in `WORKER_COMMANDS`
6. For ollama: daemon checks singleton constraint via `registry.get_running_workers_by_type("ollama")`
7. Daemon spawns interactive tmux session with base command
8. Daemon sends objective to worker via `tmux.send_keys()`
9. Worker works interactively; brain can send follow-up messages via `send_to_worker` decisions
10. Daemon detects worker session end via `check_workers()`, marks completed

## Error Handling

**Brain tries to use a blocked tool:**
- `can_use_tool` returns `PermissionResultDeny` with explanatory message
- SDK surfaces denial to brain; brain should course-correct by writing a `spawn_worker` decision
- No daemon-side handling needed

**Worker spawn failures:**
- `tmux.spawn_session()` returns `False` → post failure to Slack, log event, do NOT register worker
- Ollama singleton violation → reject decision, post to Slack: "Local LLM worker slot occupied by `{existing_id}`"
- Unknown worker type → reject, post to Slack with list of supported types

**Worker communication failures:**
- `tmux.send_keys()` to dead session → existing `check_workers()` detects and marks failed
- `send_to_worker` for non-existent worker → existing handler reports "not found"
- No new error handling needed for communication

**Key principle:** Fail loudly to Slack. Never silently swallow errors.

## Testing Strategy

**1. Unit tests for brain tool restrictions:**
- Verify `allowed_tools` does NOT contain `"Bash"`
- Verify `can_use_tool` callback denies Write to paths outside `/tmp/tron/`
- Verify `can_use_tool` callback allows Write to `/tmp/tron/` paths

**2. Unit tests for worker type routing:**
- Verify `WORKER_COMMANDS` maps each type to correct command string
- Verify unknown worker type is rejected gracefully

**3. Unit tests for ollama singleton:**
- Verify `get_running_workers_by_type("ollama")` returns correct workers
- Verify spawn rejection when ollama worker already running
- Verify spawn allowed when no ollama worker exists
- Verify claude types unaffected by ollama state

**4. Integration testing via `make run`:**
- Start daemon, send objective, verify brain writes decision files (not direct execution)
- Verify workers spawn as interactive tmux sessions
- Verify brain cannot execute Bash (denial message in brain response)
- Manual verification consistent with existing patterns

## Implementation Notes

- The `can_use_tool` callback signature from Claude Agent SDK: `async (tool_name: str, tool_params: dict, context) → PermissionResultAllow | PermissionResultDeny`
- Worker commands should NOT include `-p` flag — workers must be interactive
- The objective is sent separately via `tmux.send_keys()` after session spawn, not as part of the launch command
- Ollama singleton is enforced at spawn time in the daemon, not in the brain — the brain can request any worker type, the daemon validates
- The brain's system prompt update should list all three worker types with guidance on when to use each (opus for complex tasks, sonnet for simpler tasks, ollama for local/offline work)
