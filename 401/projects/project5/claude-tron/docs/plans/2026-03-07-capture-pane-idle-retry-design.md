# Capture-Pane Log Reader + Idle Notification Retry Design

> **Created:** 2026-03-07
> **Status:** Design Complete

## Summary

Two independent fixes for worker observability:

1. **Worker logs are unreadable.** Claude Code's TUI renders character-by-character animation using cursor movement sequences. Each spinner character change generates ~9 lines in the raw pipe-pane log. A 10,000+ line log may contain only ~50 lines of useful output. The brain reports "mostly animation noise — can't tell what it did." Fix: use `tmux capture-pane` to read the rendered terminal state instead of parsing raw logs.

2. **Idle notifications silently dropped.** `check_workers()` unconditionally deletes the `.done` marker before checking if `brain.send_message()` succeeded. If the brain is down (e.g., during startup after reboot), the notification is lost forever with zero logging. Fix: only delete the marker on successful delivery, add logging.

## Architecture

### Capture-Pane Log Reader

Add `TmuxManager.capture_pane(name, lines)` that runs `tmux capture-pane -p -t {name} -S -{lines}` to get the **rendered terminal state** — what a human would see. This eliminates all animation noise by design (no regex arms race).

Three callers switch to `capture_pane` with raw-log fallback:
- `OrchestratorTools.get_worker_log()` — brain reads worker output
- `/detail` command handler — Robert views worker in Slack
- `/log` command handler — Robert views worker log in Slack

Callers that stay on raw `read_log_tail` (they pattern-match startup text where animation is minimal):
- `_wait_for_ready()` — checks for "robertpowers v" during boot
- Grader session monitoring — startup detection

### Idle Notification Retry

In `check_workers()`, check the return value of `brain.send_message()`. If `False`, skip `os.remove(marker_path)` so the notification is retried on the next poll cycle. Add `logger.info()` for marker detection and delivery status.

## Components

### 1. `TmuxManager.capture_pane()` (`tmux_manager.py`)

New method:
```python
def capture_pane(self, name: str, lines: int = 50) -> str:
    """Capture rendered terminal output via tmux capture-pane."""
    result = subprocess.run(
        ["tmux", "capture-pane", "-p", "-t", name, "-S", f"-{lines}"],
        capture_output=True, text=True, check=True,
    )
    return result.stdout
```

Raises `subprocess.CalledProcessError` if session doesn't exist.

### 2. `OrchestratorTools.get_worker_log()` (`orchestrator_mcp.py`)

Updated to try `capture_pane` first, fall back to raw log:
```python
def get_worker_log(self, worker_id: str, lines: int = 50) -> str:
    session_name = f"tron-{worker_id}"
    # Try rendered view first (clean, no animation noise)
    try:
        return self.tmux.capture_pane(session_name, lines=lines)
    except subprocess.CalledProcessError:
        pass
    # Fallback: raw log with ANSI stripping (session may be dead)
    log_path = self.tmux.get_log_path(session_name)
    try:
        with open(log_path) as f:
            all_lines = f.readlines()
        return _strip_ansi("".join(all_lines[-lines:]))
    except FileNotFoundError:
        raise ValueError(f"No log file found for worker '{worker_id}'")
```

### 3. `/detail` and `/log` handlers (`main.py`)

Updated to use `capture_pane` with fallback:
```python
# In _handle_detail and _handle_log:
try:
    log_tail = self.tmux.capture_pane(w["tmux_session"], lines=lines)
except subprocess.CalledProcessError:
    log_tail = self.tmux.read_log_tail(w["tmux_session"], lines=lines)
```

### 4. `check_workers()` retry logic (`main.py`)

```python
# Only remove marker if brain notification succeeded
if os.path.exists(marker_path):
    logger.info(f"Idle marker detected for {worker_id}")
    self.slack.post_message(format_worker_idle(worker_id))
    delivered = self.brain.send_message(
        f"Worker {worker_id} went idle (stop hook fired). ..."
    )
    if delivered:
        os.remove(marker_path)
        logger.info(f"Idle notification delivered for {worker_id}, marker removed")
    else:
        logger.warning(f"Brain unreachable, keeping marker for {worker_id} (will retry)")
    continue
```

## Data Flow

**Capture-pane path (live session):**
```
get_worker_log(id) → tmux capture-pane -p -t tron-{id} -S -50 → rendered text → brain
```

**Fallback path (dead session):**
```
get_worker_log(id) → capture_pane raises → read raw log file → _strip_ansi → brain
```

**Idle notification path (fixed):**
```
GBTW writes .done → daemon polls → detects marker → brain.send_message()
  → True:  remove marker, log success
  → False: keep marker, log warning, retry next poll
```

## Error Handling

- `capture_pane()` raises `subprocess.CalledProcessError` if session doesn't exist — callers catch and fall back to raw log
- `get_worker_log()` raises `ValueError` if both capture-pane and raw log fail (existing behavior preserved)
- Marker retry has no max limit — marker stays until brain is reachable, or until the session dies (dead-session fallback handles it)
- `brain.send_message()` already returns `bool` — just need to check it

## Testing Strategy

- Test `capture_pane()` with mocked subprocess: returns clean text on success, raises on dead session
- Test `get_worker_log()` prefers capture-pane when session alive, falls back to raw log when dead
- Test `/detail` and `/log` handlers use capture-pane with fallback
- Test `check_workers()` keeps marker when `brain.send_message()` returns `False`
- Test `check_workers()` removes marker when `brain.send_message()` returns `True`
- Test logging output for marker detection and delivery status

## Implementation Notes

- `tmux capture-pane -p` outputs to stdout (no file needed). `-S -{lines}` sets the start line relative to the visible pane bottom.
- The raw pipe-pane log file is NOT removed — it stays for forensics. Only the reading strategy changes.
- `_strip_ansi` is not modified in this change. It remains as-is for the fallback path. Future improvements to it are a separate concern.
- The Slack notification in `check_workers()` fires unconditionally (even if brain is down) — Robert should always see idle events in Slack regardless of brain state.
