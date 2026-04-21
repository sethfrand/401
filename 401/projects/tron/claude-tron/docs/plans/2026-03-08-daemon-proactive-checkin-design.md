# Daemon-Driven Proactive Worker Check-In Design

> **Created:** 2026-03-08
> **Status:** Design Complete

## Summary

The brain ignores polling cadence instructions. It goes hours without checking on workers, lets workers rot on interactive prompts, and only discovers problems when Robert asks "how's it going?" Text-based instructions don't work — the brain has been told to stay engaged and doesn't.

Fix: Make the daemon (main.py) proactively send structured check-in notifications to the brain when the cadence interval elapses without brain contact. The daemon reads the worker's actual workflow stage from robertpowers.db, determines the appropriate cadence, tracks when the brain last interacted with each worker, and pushes a notification with log tail and prompt-detection hints when the cadence expires. The brain can't ignore a notification that's pushed into its context.

## Architecture

Extend the daemon's `check_workers()` loop to add proactive check-in logic alongside the existing `.done` marker detection. The daemon reads each worker's workflow stage from `~/.claude/robertpowers.db` (same pattern as `_activate_pm_via_sqlite`), determines the check-in cadence, and sends a structured notification to the brain when the interval elapses.

Brain check-in tracking uses a shared dict on `OrchestratorTools` (`last_worker_contact: dict[str, float]`). MCP methods that interact with workers (`get_worker_log`, `get_worker_status`, `send_to_worker`) update this dict. The daemon reads it to determine if the cadence has elapsed since the last brain contact.

## Components

### 1. `OrchestratorTools.last_worker_contact` (shared tracking dict)

Add `self.last_worker_contact: dict[str, float] = {}` to `OrchestratorTools.__init__()`.

Update in these methods:
- `get_worker_log(worker_id)` → `self.last_worker_contact[worker_id] = time.time()`
- `get_worker_status(worker_id)` → `self.last_worker_contact[worker_id] = time.time()`
- `send_to_worker(worker_id, message)` → `self.last_worker_contact[worker_id] = time.time()`

### 2. `TronDaemon._get_worker_workflow_stage(session_name) -> str | None`

New helper method on `TronDaemon`. Reads the worker's actual workflow stage from robertpowers.db:

1. Get pane PID: `tmux list-panes -t {session_name} -F "#{pane_pid}"`
2. Find session ID file: `~/.claude/robertpowers-session-{pane_pid}.id`
3. Read session ID from file
4. Query: `SELECT workflow_stage FROM sessions WHERE terminal_session = '{session_id}'`
5. Return workflow_stage string, or None if any step fails

This follows the exact same pattern as `OrchestratorTools._activate_pm_via_sqlite()` (lines 422-500 of orchestrator_mcp.py).

### 3. Cadence Table

```python
CHECKIN_CADENCE = {
    "idle": 60,
    "undecided": 60,
    "brainstorming": 120,
    "debugging": 120,
    "design_ready": 120,
    "design_marked_for_use": 120,
    "writing_plans": 300,
    "plan_ready": 300,
    "final_plan_prep": 300,
    "executing": 600,
    "reviewing": 600,
    "execution_complete": 0,  # immediate notification
}
DEFAULT_CADENCE = 300  # 5 min fallback for unknown stages
```

### 4. `TronDaemon._detect_prompt_waiting(log_tail: str) -> bool`

New helper method. Scans log tail for patterns indicating the worker is waiting for input:

```python
PROMPT_PATTERNS = [
    "AskUserQuestion",
    "Submit answers",
    "options:",
    "Which approach",
    "How would you like",
    "question:",
    r"^\s*[1-4]\.",  # numbered menu options
]
```

Returns True if any pattern matches. This is a heuristic — false positives are harmless (brain checks and sees nothing to do), false negatives mean the next cadence tick catches it.

### 5. Proactive check-in logic in `check_workers()`

After the existing `.done` marker check and dead session check, add:

```python
# Proactive check-in: notify brain when cadence elapses
stage = self._get_worker_workflow_stage(session_name)
if stage == "execution_complete":
    # Worker finished but no .done marker — flag to Robert
    self.slack.post_message(
        f"⚠️ Worker {worker_id} reached execution_complete "
        f"but no idle notification received. Investigating."
    )
    continue

cadence = CHECKIN_CADENCE.get(stage, DEFAULT_CADENCE) if stage else DEFAULT_CADENCE
last_contact = self.tools.last_worker_contact.get(worker_id, 0)
if time.time() - last_contact < cadence:
    continue  # Brain checked in recently, skip

# Cadence expired — send proactive notification
try:
    log_tail = self.tmux.capture_pane(session_name, lines=5)
except Exception:
    log_tail = "(could not capture output)"

prompt_waiting = self._detect_prompt_waiting(log_tail)
elapsed = int((time.time() - parse_spawned_at(worker)) / 60)

message = format_worker_checkin(
    worker_id, elapsed, stage or "unknown", log_tail, prompt_waiting
)
self.brain.send_message(message)
# Update last contact to prevent re-sending until next cadence
self.tools.last_worker_contact[worker_id] = time.time()
```

### 6. `format_worker_checkin()` in notifications.py

```python
def format_worker_checkin(
    worker_id: str, elapsed_minutes: int, stage: str,
    log_tail: str, prompt_waiting: bool
) -> str:
    msg = (
        f"[CHECK-IN] Worker {worker_id} — running {elapsed_minutes} min, "
        f"stage: {stage}.\n"
        f"Current output:\n{log_tail}"
    )
    if prompt_waiting:
        msg += (
            "\n⚠️ Worker appears to be waiting for your input. "
            "Use get_worker_log to see the full prompt, then send_to_worker to respond."
        )
    msg += "\nAction required: Review and respond if needed."
    return msg
```

## Data Flow

```
Every 15 seconds (daemon tick):
  for each running worker:
    1. Check .done marker → idle notification (existing)
    2. Check session alive → dead notification (existing)
    3. NEW: Read workflow_stage from robertpowers.db
    4. NEW: Check last_worker_contact dict for brain's last interaction
    5. NEW: If cadence expired → capture_pane(5 lines) → detect prompts → send check-in to brain
    6. NEW: Update last_worker_contact to prevent re-send
```

## Error Handling

- If `_get_worker_workflow_stage` fails (no pane PID, no session file, DB error): use DEFAULT_CADENCE (5 min). Don't block the check_workers loop.
- If `capture_pane` fails: send notification with "(could not capture output)" instead of log tail.
- If `brain.send_message` returns False: log warning, retry on next cadence tick (same pattern as idle notification retry).

## Testing Strategy

- **test_get_worker_workflow_stage**: Mock tmux list-panes, session ID file read, and sqlite query. Verify correct stage returned. Test failure cases (no pane PID, no file, DB error).
- **test_detect_prompt_waiting**: Test each pattern against sample log tails. Test false cases (normal execution output).
- **test_checkin_sent_when_cadence_expires**: Mock tools.last_worker_contact with old timestamp, verify brain.send_message called with check-in format.
- **test_checkin_not_sent_when_recent_contact**: Set recent last_worker_contact, verify brain.send_message NOT called.
- **test_checkin_resets_contact_timestamp**: Verify last_worker_contact updated after sending notification.
- **test_execution_complete_without_idle_flags_to_slack**: Worker stage is execution_complete but no .done marker → verify Slack warning posted.
- **test_last_worker_contact_updated_by_mcp_methods**: Call get_worker_log, get_worker_status, send_to_worker → verify dict updated.

## Implementation Notes

- The daemon and MCP server share the same `OrchestratorTools` instance, so the shared dict works without IPC.
- The cadence check runs on every 15-second daemon tick, so actual notification timing is cadence ± 15 seconds. This is acceptable.
- `_get_worker_workflow_stage` makes subprocess calls (tmux) and file I/O on every tick for every worker. This is lightweight (one tmux command + one file read + one sqlite query per worker per tick). With 1-3 workers this is negligible.
- The check-in notification includes log tail to reduce round-trips. The brain can see the worker's state without needing to call `get_worker_log` separately.
- Prompt detection is heuristic-based. False positives cause the brain to check (harmless). False negatives are caught on the next cadence tick.
