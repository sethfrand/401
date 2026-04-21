# Daemon-Driven Proactive Worker Check-In Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use robertpowers:executing-plans to implement this plan task-by-task.

**Goal:** Make the daemon proactively send structured check-in notifications to the brain when the cadence interval elapses without brain contact, so the brain can't ignore workers.

**Architecture:** Extend `TronDaemon.check_workers()` with proactive check-in logic. The daemon reads each worker's workflow stage from `~/.claude/robertpowers.db` (pane_pid → session_id file → DB query), determines cadence, reads brain contact timestamps from `.brain_contact` marker files (written by MCP server), and pushes check-in notifications to the brain when the cadence expires. Cross-process tracking uses file-based signaling since daemon and MCP server are separate processes.

**Tech Stack:** Python (daemon + MCP server), SQLite (robertpowers.db), tmux (pane PID lookup), file I/O (marker files).

---

## Task 1: Add `_get_worker_workflow_stage` helper with tests

**Files:**
- Modify: `tests/test_daemon.py`
- Modify: `src/tron/main.py`

**Step 1: Write tests for `_get_worker_workflow_stage`**

In `tests/test_daemon.py`, add a new test class `TestGetWorkerWorkflowStage` after the existing test classes:

```python
import sqlite3
from pathlib import Path
from unittest.mock import patch


class TestGetWorkerWorkflowStage:
    def test_returns_stage_from_db(self, daemon, tmp_path):
        """Returns workflow_stage when pane PID, session file, and DB all exist."""
        claude_dir = tmp_path / ".claude"
        claude_dir.mkdir()

        # Create session ID file
        session_id = "abcdef01-2345-6789-abcd-ef0123456789"
        (claude_dir / "robertpowers-session-12345.id").write_text(session_id)

        # Create robertpowers.db with session
        db_path = claude_dir / "robertpowers.db"
        conn = sqlite3.connect(str(db_path))
        conn.execute(
            "CREATE TABLE sessions (terminal_session TEXT PRIMARY KEY, "
            "workflow_stage TEXT, professional_mode TEXT, updated_at TEXT)"
        )
        conn.execute(
            "INSERT INTO sessions (terminal_session, workflow_stage) VALUES (?, ?)",
            (session_id, "executing"),
        )
        conn.commit()
        conn.close()

        # Mock tmux list-panes to return pane PID
        daemon.tmux.list_pane_pid.return_value = "12345"

        result = daemon._get_worker_workflow_stage("tron-w1", _claude_dir=claude_dir)
        assert result == "executing"

    def test_returns_none_when_no_pane_pid(self, daemon, tmp_path):
        """Returns None when tmux pane PID cannot be retrieved."""
        claude_dir = tmp_path / ".claude"
        claude_dir.mkdir()
        daemon.tmux.list_pane_pid.return_value = None

        result = daemon._get_worker_workflow_stage("tron-w1", _claude_dir=claude_dir)
        assert result is None

    def test_returns_none_when_no_session_file(self, daemon, tmp_path):
        """Returns None when session ID file does not exist."""
        claude_dir = tmp_path / ".claude"
        claude_dir.mkdir()
        daemon.tmux.list_pane_pid.return_value = "12345"
        # No session file created

        result = daemon._get_worker_workflow_stage("tron-w1", _claude_dir=claude_dir)
        assert result is None

    def test_returns_none_when_db_missing(self, daemon, tmp_path):
        """Returns None when robertpowers.db does not exist."""
        claude_dir = tmp_path / ".claude"
        claude_dir.mkdir()
        session_id = "abcdef01-2345-6789-abcd-ef0123456789"
        (claude_dir / "robertpowers-session-12345.id").write_text(session_id)
        daemon.tmux.list_pane_pid.return_value = "12345"

        result = daemon._get_worker_workflow_stage("tron-w1", _claude_dir=claude_dir)
        assert result is None

    def test_returns_none_when_session_not_in_db(self, daemon, tmp_path):
        """Returns None when session ID exists in file but not in DB."""
        claude_dir = tmp_path / ".claude"
        claude_dir.mkdir()
        session_id = "abcdef01-2345-6789-abcd-ef0123456789"
        (claude_dir / "robertpowers-session-12345.id").write_text(session_id)

        db_path = claude_dir / "robertpowers.db"
        conn = sqlite3.connect(str(db_path))
        conn.execute(
            "CREATE TABLE sessions (terminal_session TEXT PRIMARY KEY, "
            "workflow_stage TEXT, professional_mode TEXT, updated_at TEXT)"
        )
        conn.commit()
        conn.close()

        daemon.tmux.list_pane_pid.return_value = "12345"

        result = daemon._get_worker_workflow_stage("tron-w1", _claude_dir=claude_dir)
        assert result is None
```

Run:
```bash
python -m pytest tests/test_daemon.py::TestGetWorkerWorkflowStage -v
```

Expected: FAIL — `_get_worker_workflow_stage` does not exist yet.

**Step 2: Add `list_pane_pid` to TmuxManager**

In `src/tron/tmux_manager.py`, add a new method to `TmuxManager`:

```python
def list_pane_pid(self, session_name: str) -> str | None:
    """Get the pane PID for a tmux session. Returns None on failure."""
    try:
        result = subprocess.run(
            ["tmux", "list-panes", "-t", session_name, "-F", "#{pane_pid}"],
            capture_output=True, text=True,
        )
        if result.returncode != 0:
            return None
        pid = result.stdout.strip()
        return pid if pid.isdigit() else None
    except Exception:
        return None
```

**Step 3: Implement `_get_worker_workflow_stage` on TronDaemon**

In `src/tron/main.py`, add `import sqlite3` and `from pathlib import Path` to imports, then add this method to `TronDaemon`:

```python
def _get_worker_workflow_stage(
    self, session_name: str, _claude_dir: Path | None = None
) -> str | None:
    """Read worker's workflow stage from robertpowers.db.

    Follows the pane_pid → session_id file → DB query pattern.
    Returns the workflow_stage string, or None if any step fails.
    """
    claude_dir = _claude_dir if _claude_dir is not None else Path("~/.claude").expanduser()

    # Step 1: Get pane PID
    pane_pid = self.tmux.list_pane_pid(session_name)
    if not pane_pid:
        return None

    # Step 2: Read session ID file
    session_id_file = claude_dir / f"robertpowers-session-{pane_pid}.id"
    if not session_id_file.exists():
        return None
    session_id = session_id_file.read_text().strip()
    if len(session_id) != 36:
        return None

    # Step 3: Query DB for workflow_stage
    db_path = claude_dir / "robertpowers.db"
    if not db_path.exists():
        return None
    try:
        conn = sqlite3.connect(str(db_path), timeout=2)
        row = conn.execute(
            "SELECT workflow_stage FROM sessions WHERE terminal_session = ?",
            (session_id,),
        ).fetchone()
        conn.close()
        return row[0] if row else None
    except sqlite3.Error:
        return None
```

Run:
```bash
python -m pytest tests/test_daemon.py::TestGetWorkerWorkflowStage -v
```

Expected: All 5 tests pass.

**Step 4: Stage changes**

```bash
git add tests/test_daemon.py src/tron/main.py src/tron/tmux_manager.py
```

---

## Task 2: Add `_detect_prompt_waiting` helper with tests

**Files:**
- Modify: `tests/test_daemon.py`
- Modify: `src/tron/main.py`

**Step 1: Write tests for `_detect_prompt_waiting`**

In `tests/test_daemon.py`, add a new test class `TestDetectPromptWaiting`:

```python
class TestDetectPromptWaiting:
    def test_detects_ask_user_question(self, daemon):
        assert daemon._detect_prompt_waiting("Tool use: AskUserQuestion\nWhat do you want?") is True

    def test_detects_submit_answers(self, daemon):
        assert daemon._detect_prompt_waiting("Submit answers to continue") is True

    def test_detects_options_menu(self, daemon):
        assert daemon._detect_prompt_waiting("options:\n1. Fix now\n2. Skip") is True

    def test_detects_which_approach(self, daemon):
        assert daemon._detect_prompt_waiting("Which approach would you prefer?") is True

    def test_detects_how_would_you_like(self, daemon):
        assert daemon._detect_prompt_waiting("How would you like to proceed?") is True

    def test_detects_numbered_menu(self, daemon):
        assert daemon._detect_prompt_waiting("  1. Option A\n  2. Option B") is True

    def test_no_false_positive_normal_output(self, daemon):
        assert daemon._detect_prompt_waiting("Running tests...\nAll 5 passed") is False

    def test_no_false_positive_empty(self, daemon):
        assert daemon._detect_prompt_waiting("") is False
```

Run:
```bash
python -m pytest tests/test_daemon.py::TestDetectPromptWaiting -v
```

Expected: FAIL — `_detect_prompt_waiting` does not exist yet.

**Step 2: Implement `_detect_prompt_waiting` on TronDaemon**

In `src/tron/main.py`, add `import re` to imports, then add to `TronDaemon`:

```python
PROMPT_PATTERNS = [
    "AskUserQuestion",
    "Submit answers",
    "options:",
    "Which approach",
    "How would you like",
    "question:",
    re.compile(r"^\s*[1-4]\.", re.MULTILINE),
]

def _detect_prompt_waiting(self, log_tail: str) -> bool:
    """Heuristic: scan log tail for patterns indicating worker awaits input."""
    for pattern in PROMPT_PATTERNS:
        if isinstance(pattern, re.Pattern):
            if pattern.search(log_tail):
                return True
        elif pattern in log_tail:
            return True
    return False
```

Note: `PROMPT_PATTERNS` should be a module-level constant, not inside the class.

Run:
```bash
python -m pytest tests/test_daemon.py::TestDetectPromptWaiting -v
```

Expected: All 8 tests pass.

**Step 3: Stage changes**

```bash
git add tests/test_daemon.py src/tron/main.py
```

---

## Task 3: Add `format_worker_checkin` with tests

**Files:**
- Modify: `tests/test_notifications.py`
- Modify: `src/tron/notifications.py`

**Step 1: Write tests for `format_worker_checkin`**

In `tests/test_notifications.py`, add import for `format_worker_checkin` and a new test class:

```python
from tron.notifications import format_worker_checkin


class TestWorkerCheckinNotification:
    def test_basic_checkin(self):
        msg = format_worker_checkin("w1", 15, "executing", "Running tests...", False)
        assert "w1" in msg
        assert "15 min" in msg
        assert "executing" in msg
        assert "Running tests..." in msg
        assert "waiting for your input" not in msg

    def test_prompt_waiting_adds_warning(self):
        msg = format_worker_checkin("w1", 5, "brainstorming", "Which approach?", True)
        assert "waiting for your input" in msg

    def test_action_required_always_present(self):
        msg = format_worker_checkin("w1", 30, "executing", "output", False)
        assert "Action required" in msg

    def test_checkin_prefix(self):
        msg = format_worker_checkin("w1", 10, "design_ready", "Ready", False)
        assert "[CHECK-IN]" in msg
```

Run:
```bash
python -m pytest tests/test_notifications.py::TestWorkerCheckinNotification -v
```

Expected: FAIL — `format_worker_checkin` does not exist.

**Step 2: Implement `format_worker_checkin`**

In `src/tron/notifications.py`, add at the bottom:

```python
def format_worker_checkin(
    worker_id: str, elapsed_minutes: int, stage: str,
    log_tail: str, prompt_waiting: bool,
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

Run:
```bash
python -m pytest tests/test_notifications.py::TestWorkerCheckinNotification -v
```

Expected: All 4 tests pass.

**Step 3: Stage changes**

```bash
git add tests/test_notifications.py src/tron/notifications.py
```

---

## Task 4: Add brain contact file tracking in OrchestratorTools with tests

**Files:**
- Modify: `tests/test_orchestrator_mcp.py`
- Modify: `src/tron/orchestrator_mcp.py`

The MCP server (separate process from daemon) writes `.brain_contact` timestamp files to the tmux log directory when the brain interacts with a worker via `get_worker_log`, `get_worker_status`, or `send_to_worker`. The daemon reads these files to determine if the cadence has elapsed.

**Step 1: Write tests for brain contact file writing**

In `tests/test_orchestrator_mcp.py`, add a new test class `TestBrainContactTracking`:

```python
class TestBrainContactTracking:
    def test_get_worker_log_writes_contact_file(self, tools, tmp_path):
        """get_worker_log writes a .brain_contact file."""
        worker = {"id": "w1", "tmux_session": "tron-w1", "status": "running"}
        tools.registry.get_worker.return_value = worker
        tools.tmux.log_dir = str(tmp_path)
        tools.tmux.capture_pane.return_value = "some output"
        tools.get_worker_log("w1")
        contact_file = tmp_path / "tron-w1.brain_contact"
        assert contact_file.exists()
        ts = float(contact_file.read_text().strip())
        assert ts > 0

    def test_get_worker_status_writes_contact_file(self, tools, tmp_path):
        """get_worker_status writes a .brain_contact file for specific worker."""
        worker = {"id": "w1", "tmux_session": "tron-w1", "status": "running"}
        tools.registry.get_worker.return_value = worker
        tools.tmux.log_dir = str(tmp_path)
        tools.tmux.has_session.return_value = True
        tools.get_worker_status("w1")
        contact_file = tmp_path / "tron-w1.brain_contact"
        assert contact_file.exists()

    def test_send_to_worker_writes_contact_file(self, tools, tmp_path):
        """send_to_worker writes a .brain_contact file."""
        worker = {"id": "w1", "tmux_session": "tron-w1", "status": "running"}
        tools.registry.get_worker.return_value = worker
        tools.tmux.log_dir = str(tmp_path)
        tools.tmux.has_session.return_value = True
        # Mock grader to approve
        tools._call_grader = MagicMock(return_value={"grade": "A", "approved": True, "feedback": "ok"})
        tools.send_to_worker("w1", "proceed with execution")
        contact_file = tmp_path / "tron-w1.brain_contact"
        assert contact_file.exists()
```

Run:
```bash
python -m pytest tests/test_orchestrator_mcp.py::TestBrainContactTracking -v
```

Expected: FAIL — no contact file writing logic yet.

**Step 2: Add `_write_brain_contact` helper to OrchestratorTools**

In `src/tron/orchestrator_mcp.py`, add method to `OrchestratorTools`:

```python
def _write_brain_contact(self, worker_id: str) -> None:
    """Write brain contact timestamp for daemon to read."""
    worker = self.registry.get_worker(worker_id)
    if not worker:
        return
    contact_path = os.path.join(self.tmux.log_dir, f"{worker['tmux_session']}.brain_contact")
    try:
        with open(contact_path, "w") as f:
            f.write(str(time.time()))
    except OSError:
        logger.warning(f"Could not write brain contact file for {worker_id}")
```

**Step 3: Add `_write_brain_contact` calls to `get_worker_log`, `get_worker_status`, and `send_to_worker`**

In `get_worker_log`, after the log is captured, add:
```python
self._write_brain_contact(worker_id)
```

In `get_worker_status`, when a specific worker_id is provided, add:
```python
self._write_brain_contact(worker_id)
```

In `send_to_worker`, after the message is sent successfully (after `self.tmux.send_keys`), add:
```python
self._write_brain_contact(worker_id)
```

Run:
```bash
python -m pytest tests/test_orchestrator_mcp.py::TestBrainContactTracking -v
```

Expected: All 3 tests pass.

**Step 4: Stage changes**

```bash
git add tests/test_orchestrator_mcp.py src/tron/orchestrator_mcp.py
```

---

## Task 5: Add proactive check-in logic to `check_workers()` with tests

**Files:**
- Modify: `tests/test_daemon.py`
- Modify: `src/tron/main.py`

Depends on Tasks 1, 2, 3, 4.

**Step 1: Write tests for proactive check-in logic**

In `tests/test_daemon.py`, add a new test class `TestProactiveCheckin`:

```python
class TestProactiveCheckin:
    def test_checkin_sent_when_cadence_expires(self, daemon, tmp_path):
        """Check-in notification sent when cadence elapses and no brain contact."""
        worker = {
            "id": "w1", "tmux_session": "tron-w1",
            "spawned_at": "2026-03-08 00:00:00",
        }
        daemon.registry.get_running_workers.return_value = [worker]
        daemon.tmux.has_session.return_value = True
        daemon.tmux.capture_pane.return_value = "Running tests..."
        daemon.tmux.list_pane_pid.return_value = "12345"

        # Set up workflow stage as "executing" (cadence=600s)
        claude_dir = tmp_path / ".claude"
        claude_dir.mkdir()
        session_id = "abcdef01-2345-6789-abcd-ef0123456789"
        (claude_dir / "robertpowers-session-12345.id").write_text(session_id)
        db_path = claude_dir / "robertpowers.db"
        conn = sqlite3.connect(str(db_path))
        conn.execute(
            "CREATE TABLE sessions (terminal_session TEXT PRIMARY KEY, "
            "workflow_stage TEXT, professional_mode TEXT, updated_at TEXT)"
        )
        conn.execute(
            "INSERT INTO sessions (terminal_session, workflow_stage) VALUES (?, ?)",
            (session_id, "executing"),
        )
        conn.commit()
        conn.close()

        daemon._claude_dir = claude_dir
        # No brain_contact file exists → cadence expired
        daemon.brain.send_message.return_value = True
        daemon.check_workers()

        daemon.brain.send_message.assert_called_once()
        msg = daemon.brain.send_message.call_args[0][0]
        assert "[CHECK-IN]" in msg
        assert "w1" in msg

    def test_checkin_not_sent_when_recent_contact(self, daemon, tmp_path):
        """No check-in when brain recently contacted worker."""
        worker = {
            "id": "w1", "tmux_session": "tron-w1",
            "spawned_at": "2026-03-08 00:00:00",
        }
        daemon.registry.get_running_workers.return_value = [worker]
        daemon.tmux.has_session.return_value = True
        daemon.tmux.list_pane_pid.return_value = "12345"

        claude_dir = tmp_path / ".claude"
        claude_dir.mkdir()
        session_id = "abcdef01-2345-6789-abcd-ef0123456789"
        (claude_dir / "robertpowers-session-12345.id").write_text(session_id)
        db_path = claude_dir / "robertpowers.db"
        conn = sqlite3.connect(str(db_path))
        conn.execute(
            "CREATE TABLE sessions (terminal_session TEXT PRIMARY KEY, "
            "workflow_stage TEXT, professional_mode TEXT, updated_at TEXT)"
        )
        conn.execute(
            "INSERT INTO sessions (terminal_session, workflow_stage) VALUES (?, ?)",
            (session_id, "executing"),
        )
        conn.commit()
        conn.close()

        daemon._claude_dir = claude_dir
        # Write recent brain_contact file
        contact_file = os.path.join(daemon.tmux.log_dir, "tron-w1.brain_contact")
        with open(contact_file, "w") as f:
            f.write(str(time.time()))

        daemon.check_workers()
        daemon.brain.send_message.assert_not_called()

    def test_checkin_updates_last_sent_timestamp(self, daemon, tmp_path):
        """After sending check-in, daemon tracks when it was sent to prevent re-send."""
        worker = {
            "id": "w1", "tmux_session": "tron-w1",
            "spawned_at": "2026-03-08 00:00:00",
        }
        daemon.registry.get_running_workers.return_value = [worker]
        daemon.tmux.has_session.return_value = True
        daemon.tmux.capture_pane.return_value = "output"
        daemon.tmux.list_pane_pid.return_value = "12345"

        claude_dir = tmp_path / ".claude"
        claude_dir.mkdir()
        session_id = "abcdef01-2345-6789-abcd-ef0123456789"
        (claude_dir / "robertpowers-session-12345.id").write_text(session_id)
        db_path = claude_dir / "robertpowers.db"
        conn = sqlite3.connect(str(db_path))
        conn.execute(
            "CREATE TABLE sessions (terminal_session TEXT PRIMARY KEY, "
            "workflow_stage TEXT, professional_mode TEXT, updated_at TEXT)"
        )
        conn.execute(
            "INSERT INTO sessions (terminal_session, workflow_stage) VALUES (?, ?)",
            (session_id, "brainstorming"),
        )
        conn.commit()
        conn.close()

        daemon._claude_dir = claude_dir
        daemon.brain.send_message.return_value = True
        daemon.check_workers()

        # First call sends check-in
        assert daemon.brain.send_message.call_count == 1

        # Second call should NOT send because _last_checkin_sent was updated
        daemon.brain.send_message.reset_mock()
        daemon.check_workers()
        daemon.brain.send_message.assert_not_called()

    def test_execution_complete_without_done_flags_slack(self, daemon, tmp_path):
        """Worker at execution_complete without .done marker flags to Slack."""
        worker = {
            "id": "w1", "tmux_session": "tron-w1",
            "spawned_at": "2026-03-08 00:00:00",
        }
        daemon.registry.get_running_workers.return_value = [worker]
        daemon.tmux.has_session.return_value = True
        daemon.tmux.list_pane_pid.return_value = "12345"

        claude_dir = tmp_path / ".claude"
        claude_dir.mkdir()
        session_id = "abcdef01-2345-6789-abcd-ef0123456789"
        (claude_dir / "robertpowers-session-12345.id").write_text(session_id)
        db_path = claude_dir / "robertpowers.db"
        conn = sqlite3.connect(str(db_path))
        conn.execute(
            "CREATE TABLE sessions (terminal_session TEXT PRIMARY KEY, "
            "workflow_stage TEXT, professional_mode TEXT, updated_at TEXT)"
        )
        conn.execute(
            "INSERT INTO sessions (terminal_session, workflow_stage) VALUES (?, ?)",
            (session_id, "execution_complete"),
        )
        conn.commit()
        conn.close()

        daemon._claude_dir = claude_dir
        daemon.check_workers()
        daemon.slack.post_message.assert_called_once()
        msg = daemon.slack.post_message.call_args[0][0]
        assert "execution_complete" in msg

    def test_done_marker_takes_priority(self, daemon, tmp_path):
        """When .done marker exists, idle notification fires instead of check-in."""
        worker = {
            "id": "w1", "tmux_session": "tron-w1",
            "spawned_at": "2026-03-08 00:00:00",
        }
        daemon.registry.get_running_workers.return_value = [worker]
        daemon.brain.send_message.return_value = True
        marker = os.path.join(daemon.tmux.log_dir, "tron-w1.done")
        with open(marker, "w") as f:
            f.write("2026-03-08T00:00:00Z")

        daemon.check_workers()
        msg = daemon.brain.send_message.call_args[0][0]
        assert "went idle" in msg
        assert "[CHECK-IN]" not in msg
```

Run:
```bash
python -m pytest tests/test_daemon.py::TestProactiveCheckin -v
```

Expected: FAIL — proactive check-in logic not implemented yet.

**Step 2: Add cadence constants and proactive check-in to `check_workers()`**

In `src/tron/main.py`, add the cadence table as a module-level constant:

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
    "execution_complete": 0,
}
DEFAULT_CADENCE = 300
```

Add `_last_checkin_sent: dict[str, float] = {}` and `_claude_dir: Path | None = None` to `TronDaemon.__init__()`.

Add `format_worker_checkin` to the notifications import.

Modify `check_workers()` to add proactive check-in logic after the existing dead session check:

```python
def check_workers(self):
    """Check running workers for completion signals and proactive check-ins."""
    for worker in self.registry.get_running_workers():
        worker_id = worker["id"]
        session_name = worker["tmux_session"]

        # Primary: check for .done marker from stop hook
        marker_path = os.path.join(self.tmux.log_dir, f"{session_name}.done")
        if os.path.exists(marker_path):
            self.slack.post_message(format_worker_idle(worker_id))
            delivered = self.brain.send_message(
                f"Worker {worker_id} went idle (stop hook fired). "
                f"Use get_worker_log to review its output, then either "
                f"kill_worker to release it or send_to_worker to give it more work."
            )
            if delivered:
                os.remove(marker_path)
                logger.info(f"Idle notification delivered for {worker_id}, marker removed")
            else:
                logger.warning(f"Brain unreachable, keeping marker for {worker_id} (will retry)")
            continue

        # Fallback: session died (crash, OOM, etc.)
        if not self.tmux.has_session(session_name):
            self.registry.update_worker_status(worker_id, "completed")
            self.registry.log_event("worker_finished", worker_id=worker_id)
            self.slack.post_message(format_worker_completed(worker_id, "Session ended"))
            self.brain.send_message(
                f"Worker {worker_id} has completed. "
                f"Use get_worker_log to review its output."
            )
            continue

        # Proactive check-in: notify brain when cadence elapses
        claude_dir = self._claude_dir if self._claude_dir is not None else Path("~/.claude").expanduser()
        stage = self._get_worker_workflow_stage(session_name, _claude_dir=claude_dir)

        if stage == "execution_complete":
            self.slack.post_message(
                f"⚠️ Worker {worker_id} reached execution_complete "
                f"but no idle notification received. Investigating."
            )
            continue

        cadence = CHECKIN_CADENCE.get(stage, DEFAULT_CADENCE) if stage else DEFAULT_CADENCE

        # Check brain contact file (written by MCP server)
        contact_path = os.path.join(self.tmux.log_dir, f"{session_name}.brain_contact")
        last_contact = 0.0
        if os.path.exists(contact_path):
            try:
                last_contact = float(open(contact_path).read().strip())
            except (ValueError, OSError):
                pass

        # Also check when we last sent a check-in
        last_sent = self._last_checkin_sent.get(worker_id, 0.0)
        most_recent = max(last_contact, last_sent)

        if time.time() - most_recent < cadence:
            continue  # Brain checked in recently or we sent recently

        # Cadence expired — send proactive notification
        try:
            log_tail = self.tmux.capture_pane(session_name, lines=5)
        except Exception:
            log_tail = "(could not capture output)"

        prompt_waiting = self._detect_prompt_waiting(log_tail)

        # Calculate elapsed minutes since spawn
        spawned_at = worker.get("spawned_at", "")
        try:
            from datetime import datetime
            spawn_time = datetime.fromisoformat(spawned_at.replace("Z", "+00:00"))
            elapsed = int((datetime.now(spawn_time.tzinfo or None) - spawn_time.replace(tzinfo=None)).total_seconds() / 60)
        except (ValueError, TypeError):
            elapsed = 0

        message = format_worker_checkin(worker_id, elapsed, stage or "unknown", log_tail, prompt_waiting)
        self.brain.send_message(message)
        self._last_checkin_sent[worker_id] = time.time()
```

Run:
```bash
python -m pytest tests/test_daemon.py::TestProactiveCheckin -v
```

Expected: All 5 tests pass.

**Step 3: Run full test suite**

```bash
python -m pytest tests/test_daemon.py -v
```

Expected: All tests pass (existing + new).

**Step 4: Stage changes**

```bash
git add tests/test_daemon.py src/tron/main.py
```
