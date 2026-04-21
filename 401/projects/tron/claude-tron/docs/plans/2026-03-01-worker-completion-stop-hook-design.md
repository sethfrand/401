# Worker Completion Detection via Stop Hook

## Problem

Workers are Claude Code sessions spawned in tmux by the TRON daemon. After a worker finishes its task, Claude Code returns to its input prompt and waits — it does NOT exit. The daemon's `check_workers()` relies exclusively on `tmux has_session()`, which returns True indefinitely because the tmux session (and Claude Code process) stays alive. Result: the brain never learns that workers finished.

## Root Cause

`check_workers()` (main.py:324-335) only checks `self.tmux.has_session(session_name)`. Claude Code is an interactive REPL that doesn't exit after completing a task. The session persists, so `has_session()` never returns False.

## Solution: Stop Hook Integration (Approach A)

Claude Code's stop hook fires when the agent goes idle (finishes processing). The robertpowers plugin's GBTW (Get Back To Work) hook evaluates whether the agent legitimately finished. When GBTW approves the stop, it's a reliable signal that the worker completed its task.

### Already Implemented (code/robertpowers)

Added 5 lines to GBTW's approve path in `get-back-to-work-claude.sh`:

```bash
if [ -n "${TRON_WORKER_ID:-}" ]; then
    mkdir -p /tmp/tron-logs
    echo "$(date -u +%Y-%m-%dT%H:%M:%SZ)" > "/tmp/tron-logs/tron-${TRON_WORKER_ID}.done"
fi
```

This writes a `.done` marker file ONLY when GBTW genuinely approves the stop for a worker session. Non-worker sessions don't have the env var, so it's a no-op.

### Remaining Changes (claude-tron)

Two changes needed:

#### 1. Orchestrator: Set TRON_WORKER_ID env var on spawn

`main.py` `_handle_spawn_worker()`: Prefix the worker command with the env var so it propagates to Claude Code and its hooks.

Current (line 292):
```python
cmd = WORKER_COMMANDS[worker_type]
```

Target:
```python
cmd = f"TRON_WORKER_ID={worker_id} {WORKER_COMMANDS[worker_type]}"
```

Same for the ollama path (line 290).

#### 2. Daemon: Check for .done marker files in check_workers()

`main.py` `check_workers()`: Check for `/tmp/tron-logs/tron-{worker_id}.done` in addition to `has_session()`. When a marker exists, the worker is done — clean up the marker file, update status, notify brain.

Current (lines 324-335): Only checks `has_session()`.

Target: Check for `.done` marker file first. If found, the worker completed via stop hook signal. Remove the marker, kill the tmux session, update status, notify brain.

## Signal Flow

```
Worker finishes task → Claude goes idle → Stop event fires
  → GBTW evaluates response quality
    → If GBTW blocks: worker continues (no marker written)
    → If GBTW approves: marker written to /tmp/tron-logs/tron-{id}.done
      → Daemon poll loop detects marker in check_workers()
        → Updates registry, kills tmux session, notifies brain
```

## Key Design Decisions

1. **Marker file over IPC**: Simple, robust, survives daemon restarts. The daemon already polls check_workers() every loop iteration.
2. **Env var guard over session name matching**: Env vars propagate naturally through the process tree. No parsing or pattern matching needed.
3. **Kill tmux session on completion**: After detecting the .done marker, the daemon kills the tmux session to free resources. The session is no longer needed.
4. **Preserve has_session() fallback**: Keep the existing check for sessions that die unexpectedly (crashes, OOM). The .done marker handles the normal completion path; has_session() handles the abnormal path.
