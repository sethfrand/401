# Grader Startup Fix Design

> **Created:** 2026-03-06
> **Status:** Design Complete

## Summary

The grader gate was re-enabled in `spawn_worker()` but the grader's Claude session fails to start reliably, blocking the brain from spawning workers. Three root causes: stale log files cause false readiness matches, no zombie detection for dead-but-existing tmux sessions, and cached `_grader_ready` flag prevents re-spawn after failure. This design fixes all three with focused changes to `_ensure_grader()`.

## Architecture

Clean-slate grader lifecycle in `_ensure_grader()`:

```
Fast path:
  _grader_ready=True AND _is_grader_alive()=True → return True

Zombie detection:
  has_session()=True AND _is_grader_alive()=False → kill session

Re-spawn:
  _grader_ready = False
  truncate log file
  spawn_session()
  poll for readiness (60s)
```

No retries. No silent passes. Each attempt either succeeds or fails visibly.

## Components

### 1. Zombie Detection (`_is_grader_alive`)

New method on `OrchestratorTools` that checks whether the Claude process inside the grader tmux pane is still running:

```python
def _is_grader_alive(self) -> bool:
    """Check if grader tmux session has a live Claude process."""
    if not self.tmux.has_session(self._grader_session):
        return False
    result = subprocess.run(
        ["tmux", "list-panes", "-t", self._grader_session, "-F", "#{pane_pid}"],
        capture_output=True, text=True,
    )
    if result.returncode != 0:
        return False
    pane_pid = result.stdout.strip()
    if not pane_pid:
        return False
    # Check if pane_pid or any child is still running
    result = subprocess.run(
        ["pgrep", "-P", pane_pid],
        capture_output=True,
    )
    return result.returncode == 0
```

### 2. Updated `_ensure_grader()` Flow

Replace current implementation:

```python
def _ensure_grader(self) -> bool:
    # Fast path: grader known-ready and process alive
    if self._grader_ready and self._is_grader_alive():
        return True

    # Kill zombie session if it exists but process is dead
    if self.tmux.has_session(self._grader_session):
        logger.warning("Grader session exists but process is dead — killing zombie")
        self.tmux.kill_session(self._grader_session)
    self._grader_ready = False

    # Truncate stale log before spawning fresh grader
    log_path = self.tmux.get_log_path(self._grader_session)
    open(log_path, "w").close()

    # Spawn fresh session
    success = self.tmux.spawn_session(
        self._grader_session,
        "claude --model opus --dangerously-skip-permissions --no-plugins",
    )
    if not success:
        logger.warning("Failed to spawn grader tmux session")
        return False

    # Wait for Claude CLI to be ready (look for prompt indicator)
    deadline = time.time() + 60
    while time.time() < deadline:
        output = self.tmux.read_log_tail(self._grader_session, lines=50)
        if output and ("❱" in output or ">" in output or "❯" in output or "waiting for your" in output.lower()):
            self._grader_ready = True
            return True
        time.sleep(2)

    logger.warning("Grader session timed out waiting for ready")
    return False
```

Key changes from current code:
- Fast path uses `_is_grader_alive()` instead of just `has_session()`
- Zombie sessions are killed before re-spawn
- `_grader_ready` is reset on any failure path
- Log file is truncated before spawning to eliminate stale matches

### 3. Fix Stale Test

Update `test_ensure_grader_spawns_session` to expect `--no-plugins`:

```python
mock_tmux.spawn_session.assert_called_once_with(
    "tron-grader",
    "claude --model opus --dangerously-skip-permissions --no-plugins",
)
```

## Error Handling

- `spawn_session()` fails → log error, return False → `_call_grader()` returns grade F → `spawn_worker()` returns blocking error to brain
- Zombie detected → kill + re-spawn (single attempt, no retry)
- Readiness timeout → log warning, `_grader_ready = False`, return False → blocking error
- Log truncation fails → exception propagates (filesystem problem)

No retries anywhere. Each failure is visible, blocking, and must be fixed at root cause.

## Testing Strategy

### Fix existing test
- `test_ensure_grader_spawns_session`: Update expected command to include `--no-plugins`

### New tests
1. **Zombie detection test**: Mock `has_session()` → True, mock `list-panes` subprocess to return PID, mock `pgrep` to return non-zero (dead). Verify `kill_session()` called, then `spawn_session()` called.
2. **Log truncation test**: Verify log file is truncated before `spawn_session()` is called when spawning fresh grader.
3. **`_grader_ready` reset test**: Set `_grader_ready = True`, mock `_is_grader_alive()` → False. Verify `_grader_ready` reset and re-spawn attempted.

## Files Changed

| File | Change |
|------|--------|
| `src/tron/orchestrator_mcp.py` | ADD `_is_grader_alive()` method, REWRITE `_ensure_grader()` with zombie detection + log truncation |
| `tests/test_orchestrator_mcp.py` | FIX `test_ensure_grader_spawns_session` expected command, ADD 3 new grader lifecycle tests |

## Not Changed

- `src/tron/tmux_manager.py` — no changes needed, existing methods are sufficient
- `src/tron/main.py` — grader is managed by orchestrator, not daemon startup
- `_call_grader()` — response polling logic is unaffected; only the session lifecycle changes
