# Worker Lifecycle Redesign — Brain-Controlled

> **Created:** 2026-03-01
> **Status:** Design Complete
> **Supersedes:** 2026-03-01-worker-completion-stop-hook (auto-kill behavior only; env var + marker writing are kept)

## Summary

Workers are dying 4-15 seconds after spawn because the daemon auto-kills them when a `.done` marker appears. The race condition: PM activation completes → GBTW approves the idle → `.done` written → daemon kills worker — before the orchestrator sends the objective.

This redesign changes the `.done` marker from a **kill signal** to an **idle notification**. The daemon notifies the brain when a worker goes idle; the brain reviews the worker's log and decides whether to kill or send more work. The daemon's spawn pipeline (PM activation + objective delivery) is preserved as belt-and-suspenders alongside the brain's lifecycle control.

## Architecture

### Signal Flow (Current — Broken)
```
GBTW approves → .done marker → daemon kills worker → brain notified post-mortem
```

### Signal Flow (Redesigned)
```
GBTW approves → .done marker → daemon notifies brain "worker idle" → brain decides:
  ├─ Worker completed objective → brain calls kill_worker
  └─ Worker idle prematurely   → brain sends more work or waits
```

### Key Invariant
The daemon NEVER kills a worker on `.done`. Only two things kill workers:
1. Brain explicitly calls `kill_worker` MCP tool
2. Daemon detects a dead tmux session (crash/OOM fallback — unchanged)

## Components

### 1. `check_workers()` in `main.py` (lines 327-355)

**Current behavior (broken):** On `.done` marker → remove marker, kill session, update registry to "completed", notify brain.

**New behavior:** On `.done` marker → remove marker, notify brain "worker went idle", do NOT kill, do NOT update registry. The worker stays "running" in the registry until the brain explicitly kills it.

```python
# .done marker path — REVISED
if os.path.exists(marker_path):
    os.remove(marker_path)
    # Do NOT kill session, do NOT update registry
    self.slack.post_message(format_worker_idle(worker_id))
    self.brain.send_message(
        f"Worker {worker_id} went idle (stop hook fired). "
        f"Use get_worker_log to review its output, then either "
        f"kill_worker to release it or send_to_worker to give it more work."
    )
    continue
```

The dead-session fallback path (lines 347-355) stays as-is — if the tmux session crashed, there's nothing for the brain to decide.

### 2. `kill_worker` MCP tool (NEW)

New MCP tool in `orchestrator_mcp.py` that the brain calls when it decides a worker is done:

```python
def kill_worker(self, worker_id: str) -> str:
    """Kill a worker's tmux session and mark it completed."""
    session_name = f"tron-{worker_id}"
    self.tmux.kill_session(session_name)
    self.registry.update_worker_status(worker_id, "completed")
    self.registry.log_event("worker_finished", worker_id=worker_id)
    return f"Worker {worker_id} killed and marked completed."
```

Exposed as MCP tool via FastMCP wrapper.

### 3. Brain System Prompt — Section 7 Rewrite

Replace "Worker Monitoring" (lines 209-234) with "Worker Lifecycle Management":

**Key additions:**
- Worker readiness: a worker is only "ready" when its professional mode is "ON". Before PM is on, the ONLY action is to send `/activate-professional-mode` and wait.
- Idle notification: daemon sends "Worker {id} went idle" — brain must review log and decide.
- Decision framework: if log shows objective completed → `kill_worker`. If log shows PM activation or other pre-work idle → wait for daemon's spawn pipeline to deliver the objective.
- Belt-and-suspenders: the daemon's spawn pipeline already sends PM activation + objective. The brain's lifecycle control is the safety net for edge cases.

### 4. ANSI Code Stripping — `get_worker_log()` Fix

**Bug:** `OrchestratorTools.get_worker_log()` (orchestrator_mcp.py:297-306) reads log files directly and returns raw ANSI escape sequences. This is the path the brain uses to review worker output — and it's garbled.

**Fix:** Import and apply `_strip_ansi` from `tmux_manager.py` to the return value of `get_worker_log()`.

```python
from tron.tmux_manager import _strip_ansi

def get_worker_log(self, worker_id: str, lines: int = 50) -> str:
    session_name = f"tron-{worker_id}"
    log_path = self.tmux.get_log_path(session_name)
    try:
        with open(log_path) as f:
            all_lines = f.readlines()
        return _strip_ansi("".join(all_lines[-lines:]))
    except FileNotFoundError:
        raise ValueError(f"No log file found for worker '{worker_id}'")
```

`_strip_ansi` already exists as a module-level function in `tmux_manager.py` (line 18). No new code needed — just import and call.

### 5. `format_worker_idle()` Helper (NEW)

New Slack formatting function alongside existing `format_worker_completed()`:

```python
def format_worker_idle(worker_id: str) -> str:
    return f"Worker `{worker_id}` went idle (stop hook fired). Brain notified."
```

### 6. Test Updates

- **`test_daemon.py`:** Revise `test_done_marker_triggers_completion` — assert brain notified with "went idle", assert `kill_session` NOT called, assert registry NOT updated.
- **`test_daemon.py`:** Delete `test_done_marker_kills_tmux_session` — no longer applicable.
- **`test_daemon.py`:** Add `test_done_marker_notifies_brain_idle` — verify exact message sent.
- **`test_orchestrator_mcp.py`:** Add tests for `kill_worker` MCP tool.
- **`test_orchestrator_mcp.py`:** Add test for `get_worker_log` ANSI stripping.

## Data Flow

```
Worker spawned
  │
  ├─ Daemon spawn pipeline: PM activation → send objective (belt-and-suspenders)
  │
  ▼
Worker runs objective
  │
  ├─ Completes → goes idle → GBTW approves → .done marker
  │                                             │
  │     ┌───────────────────────────────────────┘
  │     ▼
  │   Daemon detects .done → removes marker → notifies brain "idle"
  │     │
  │     ▼
  │   Brain calls get_worker_log → reviews output
  │     │
  │     ├─ Objective done → brain calls kill_worker → session killed, registry updated
  │     └─ Needs more work → brain calls send_to_worker → worker continues
  │
  └─ Crashes/OOM → tmux session dies
                      │
                      ▼
                    Daemon fallback: detects dead session → marks completed → notifies brain
```

## Error Handling

- **Brain unreachable:** Daemon still removes the `.done` marker and posts to Slack. The marker won't re-fire, but the worker stays alive. Next daemon poll will hit the dead-session fallback if the worker eventually exits on its own.
- **Multiple `.done` markers for same worker:** Marker is removed on first detection. Subsequent GBTW approvals write a new marker, triggering another idle notification. Brain sees "went idle again" and re-evaluates — correct behavior.
- **Brain calls `kill_worker` on already-dead session:** `tmux.kill_session()` is idempotent (no-op if session doesn't exist). Registry update is also safe to repeat.

## Testing Strategy

- **Unit tests:** Mock-based tests for `check_workers()` idle path, `kill_worker` tool, ANSI stripping in `get_worker_log`.
- **No integration tests:** Full integration requires live tmux + Claude Code + GBTW hook — tested manually in production.
- **TDD cycle:** RED (failing tests for new behavior) → GREEN (implement) → verify → stage.

## Implementation Notes

- `_strip_ansi` is already a public-enough function (module-level, not underscore-prefixed class method). Importing it in `orchestrator_mcp.py` is clean.
- The `format_worker_idle` helper follows the existing pattern of `format_worker_spawned` and `format_worker_completed` in `main.py`.
- The brain system prompt change is pure text — no code, just documentation for the LLM orchestrator.
- The daemon spawn pipeline is NOT modified — it continues to do PM activation + objective delivery as before.
