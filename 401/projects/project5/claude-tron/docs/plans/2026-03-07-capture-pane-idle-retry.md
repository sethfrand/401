# Capture-Pane Log Reader + Idle Notification Retry Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use robertpowers:executing-plans to implement this plan task-by-task.

**Goal:** Fix unreadable worker logs (use tmux capture-pane instead of raw pipe-pane logs) and prevent silent loss of idle notifications when brain is unreachable.

**Architecture:** Add `TmuxManager.capture_pane()` for rendered terminal output. Update `get_worker_log`, `/detail`, and `/log` to prefer capture-pane with raw-log fallback. Fix `check_workers()` to retain `.done` marker on brain delivery failure.

**Tech Stack:** Python, tmux, subprocess, pytest

---

## Task 1: Add capture_pane method to TmuxManager

**Files:**
- Modify: `tests/test_tmux_manager.py`
- Modify: `src/tron/tmux_manager.py:27-106`

**Step 1: Add tests for capture_pane**

In `tests/test_tmux_manager.py`, add a new test class `TestCapturePane` after the existing `TestTmuxManager` class (after line 54):

```python
class TestCapturePane:
    @patch("tron.tmux_manager.subprocess.run")
    def test_capture_pane_returns_stdout(self, mock_run):
        """capture_pane returns rendered terminal output."""
        mock_run.return_value = MagicMock(returncode=0, stdout="Clean rendered output\n")
        mgr = TmuxManager(log_dir="/tmp/tron-logs")
        result = mgr.capture_pane("test-session", lines=50)
        assert result == "Clean rendered output\n"
        mock_run.assert_called_once_with(
            ["tmux", "capture-pane", "-p", "-t", "test-session", "-S", "-50"],
            capture_output=True, text=True, check=True,
        )

    @patch("tron.tmux_manager.subprocess.run")
    def test_capture_pane_raises_on_dead_session(self, mock_run):
        """capture_pane raises CalledProcessError when session doesn't exist."""
        mock_run.side_effect = subprocess.CalledProcessError(1, "tmux")
        mgr = TmuxManager(log_dir="/tmp/tron-logs")
        with pytest.raises(subprocess.CalledProcessError):
            mgr.capture_pane("dead-session")
```

Also add `import subprocess` at the top of the test file (after `import os`).

**Step 2: Run tests to verify RED**

```bash
python -m pytest tests/test_tmux_manager.py::TestCapturePane -v 2>&1 | tail -10
```

Expected: FAIL — `capture_pane` method does not exist.

**Step 3: Implement capture_pane**

In `src/tron/tmux_manager.py`, add the `capture_pane` method to `TmuxManager` after `get_log_path` (after line 87):

```python
    def capture_pane(self, name: str, lines: int = 50) -> str:
        """Capture rendered terminal output via tmux capture-pane."""
        result = subprocess.run(
            ["tmux", "capture-pane", "-p", "-t", name, "-S", f"-{lines}"],
            capture_output=True, text=True, check=True,
        )
        return result.stdout
```

**Step 4: Run tests to verify GREEN**

```bash
python -m pytest tests/test_tmux_manager.py -v
```

Expected: All tests pass.

**Step 5: Stage changes**

```bash
git add src/tron/tmux_manager.py tests/test_tmux_manager.py
```

---

## Task 2: Update get_worker_log to use capture_pane

**Files:**
- Modify: `tests/test_orchestrator_mcp.py`
- Modify: `src/tron/orchestrator_mcp.py:773-782`

**Step 1: Add tests for capture_pane preference and fallback**

In `tests/test_orchestrator_mcp.py`, add a new test class `TestGetWorkerLogCapture` at the end of the file:

```python
class TestGetWorkerLogCapture:
    """Tests for get_worker_log capture-pane preference with fallback."""

    def test_prefers_capture_pane(self, registry, mock_tmux, tmp_path, db_conn):
        """get_worker_log uses capture_pane when session is alive."""
        mock_tmux.capture_pane.return_value = "Clean rendered output\n"
        ledger_path = str(tmp_path / "task-ledger.json")
        tools = OrchestratorTools(registry, mock_tmux, ledger_path, db_conn=db_conn)
        result = tools.get_worker_log("w1", lines=50)
        assert result == "Clean rendered output\n"
        mock_tmux.capture_pane.assert_called_once_with("tron-w1", lines=50)

    def test_falls_back_to_raw_log(self, registry, mock_tmux, tmp_path, db_conn):
        """get_worker_log falls back to raw log when session is dead."""
        mock_tmux.capture_pane.side_effect = subprocess.CalledProcessError(1, "tmux")
        log_path = str(tmp_path / "tron-w1.log")
        mock_tmux.get_log_path.return_value = log_path
        with open(log_path, "w") as f:
            f.write("raw log line 1\nraw log line 2\n")
        ledger_path = str(tmp_path / "task-ledger.json")
        tools = OrchestratorTools(registry, mock_tmux, ledger_path, db_conn=db_conn)
        result = tools.get_worker_log("w1", lines=50)
        assert "raw log line 1" in result

    def test_raises_when_both_fail(self, registry, mock_tmux, tmp_path, db_conn):
        """get_worker_log raises ValueError when capture-pane and raw log both fail."""
        mock_tmux.capture_pane.side_effect = subprocess.CalledProcessError(1, "tmux")
        mock_tmux.get_log_path.return_value = str(tmp_path / "nonexistent.log")
        ledger_path = str(tmp_path / "task-ledger.json")
        tools = OrchestratorTools(registry, mock_tmux, ledger_path, db_conn=db_conn)
        with pytest.raises(ValueError, match="No log file found"):
            tools.get_worker_log("w1")
```

Also add `import subprocess` at the top of the test file (after the existing `import json` line).

**Step 2: Run tests to verify RED**

```bash
python -m pytest tests/test_orchestrator_mcp.py::TestGetWorkerLogCapture -v 2>&1 | tail -10
```

Expected: FAIL — `get_worker_log` doesn't call `capture_pane`.

**Step 3: Update get_worker_log implementation**

In `src/tron/orchestrator_mcp.py`, replace `get_worker_log` (lines 773-782):

```python
    def get_worker_log(self, worker_id: str, lines: int = 50) -> str:
        """Read the last N lines of a worker's log."""
        session_name = f"tron-{worker_id}"
        try:
            return self.tmux.capture_pane(session_name, lines=lines)
        except subprocess.CalledProcessError:
            pass
        log_path = self.tmux.get_log_path(session_name)
        try:
            with open(log_path) as f:
                all_lines = f.readlines()
            return _strip_ansi("".join(all_lines[-lines:]))
        except FileNotFoundError:
            raise ValueError(f"No log file found for worker '{worker_id}'")
```

**Step 4: Run tests to verify GREEN**

```bash
python -m pytest tests/test_orchestrator_mcp.py::TestGetWorkerLogCapture tests/test_orchestrator_mcp.py -v
```

Expected: All tests pass.

**Step 5: Stage changes**

```bash
git add src/tron/orchestrator_mcp.py tests/test_orchestrator_mcp.py
```

---

## Task 3: Update /detail and /log handlers to use capture_pane

**Files:**
- Modify: `src/tron/main.py:139-155`
- Modify: `tests/test_daemon.py`

**Step 1: Add tests for /detail and /log using capture_pane**

In `tests/test_daemon.py`, add `import subprocess` after the existing `import os` and add a new test class at the end:

```python
class TestDetailLogCapturePane:
    def test_detail_uses_capture_pane(self, daemon):
        """Detail command uses capture_pane when session is alive."""
        worker = {"id": "w1", "tmux_session": "tron-w1", "status": "running"}
        daemon.registry.get_worker.return_value = worker
        daemon.tmux.capture_pane.return_value = "Clean output\n"
        daemon.poll_slack_commands = MagicMock()
        daemon._handle_detail({"target": "w1"})
        daemon.tmux.capture_pane.assert_called_once_with("tron-w1", lines=20)
        daemon.slack.post_message.assert_called_once()
        assert "Clean output" in daemon.slack.post_message.call_args[0][0]

    def test_detail_falls_back_on_dead_session(self, daemon):
        """Detail command falls back to read_log_tail when session is dead."""
        worker = {"id": "w1", "tmux_session": "tron-w1", "status": "running"}
        daemon.registry.get_worker.return_value = worker
        daemon.tmux.capture_pane.side_effect = subprocess.CalledProcessError(1, "tmux")
        daemon.tmux.read_log_tail.return_value = "Raw fallback\n"
        daemon._handle_detail({"target": "w1"})
        daemon.tmux.read_log_tail.assert_called_once_with("tron-w1", lines=20)

    def test_log_uses_capture_pane(self, daemon):
        """Log command uses capture_pane when session is alive."""
        worker = {"id": "w1", "tmux_session": "tron-w1", "status": "running"}
        daemon.registry.get_worker.return_value = worker
        daemon.tmux.capture_pane.return_value = "Clean log output\n"
        daemon._handle_log({"target": "w1", "lines": 30})
        daemon.tmux.capture_pane.assert_called_once_with("tron-w1", lines=30)
```

**Step 2: Run tests to verify RED**

```bash
python -m pytest tests/test_daemon.py::TestDetailLogCapturePane -v 2>&1 | tail -10
```

Expected: FAIL — `_handle_detail` and `_handle_log` methods don't exist (logic is inline in `poll_slack_commands`).

**Step 3: Extract handlers and update to use capture_pane**

In `src/tron/main.py`, first add `import subprocess` at the top (after existing imports). Then replace the `/detail` handler (lines 139-146):

```python
            elif cmd_type == "detail":
                self._handle_detail(parsed)
            elif cmd_type == "log":
                self._handle_log(parsed)
```

Then add the extracted methods to the `TronDaemon` class (after `check_workers`, around line 401):

```python
    def _handle_detail(self, parsed: dict):
        """Handle /detail command — show worker status and log."""
        worker_id = parsed.get("target", "")
        w = self.registry.get_worker(worker_id)
        if not w:
            self.slack.post_message(f"Worker `{worker_id}` not found.")
            return
        try:
            log_tail = self.tmux.capture_pane(w["tmux_session"], lines=20)
        except subprocess.CalledProcessError:
            log_tail = self.tmux.read_log_tail(w["tmux_session"], lines=20)
        self.slack.post_message(f"*Worker {worker_id}:* status={w['status']}\n```{log_tail}```")

    def _handle_log(self, parsed: dict):
        """Handle /log command — show worker log."""
        worker_id = parsed.get("target", "")
        lines = parsed.get("lines", 20)
        w = self.registry.get_worker(worker_id)
        if not w:
            self.slack.post_message(f"Worker `{worker_id}` not found.")
            return
        try:
            log_tail = self.tmux.capture_pane(w["tmux_session"], lines=lines)
        except subprocess.CalledProcessError:
            log_tail = self.tmux.read_log_tail(w["tmux_session"], lines=lines)
        self.slack.post_message(f"```{log_tail}```")
```

**Step 4: Run tests to verify GREEN**

```bash
python -m pytest tests/test_daemon.py -v
```

Expected: All tests pass.

**Step 5: Stage changes**

```bash
git add src/tron/main.py tests/test_daemon.py
```

---

## Task 4: Add idle notification retry logic

**Files:**
- Modify: `tests/test_daemon.py`
- Modify: `src/tron/main.py:373-401`

**Step 1: Add tests for marker retry behavior**

In `tests/test_daemon.py`, add a new test class at the end:

```python
class TestCheckWorkersMarkerRetry:
    def test_marker_kept_when_brain_unreachable(self, daemon):
        """Marker is NOT removed when brain.send_message returns False."""
        worker = {"id": "w1", "tmux_session": "tron-w1"}
        daemon.registry.get_running_workers.return_value = [worker]
        daemon.brain.send_message.return_value = False
        marker = os.path.join(daemon.tmux.log_dir, "tron-w1.done")
        with open(marker, "w") as f:
            f.write("2026-03-07T00:00:00Z")
        daemon.check_workers()
        # Marker should still exist for retry
        assert os.path.exists(marker)
        # Slack notification should still fire
        daemon.slack.post_message.assert_called_once()

    def test_marker_removed_when_brain_reachable(self, daemon):
        """Marker IS removed when brain.send_message returns True."""
        worker = {"id": "w1", "tmux_session": "tron-w1"}
        daemon.registry.get_running_workers.return_value = [worker]
        daemon.brain.send_message.return_value = True
        marker = os.path.join(daemon.tmux.log_dir, "tron-w1.done")
        with open(marker, "w") as f:
            f.write("2026-03-07T00:00:00Z")
        daemon.check_workers()
        assert not os.path.exists(marker)
```

**Step 2: Run tests to verify RED**

```bash
python -m pytest tests/test_daemon.py::TestCheckWorkersMarkerRetry -v 2>&1 | tail -10
```

Expected: `test_marker_kept_when_brain_unreachable` FAILS — marker is unconditionally removed.

**Step 3: Update check_workers to check send_message return value**

In `src/tron/main.py`, replace `check_workers` (lines 373-401):

```python
    def check_workers(self):
        """Check running workers for completion signals."""
        for worker in self.registry.get_running_workers():
            worker_id = worker["id"]
            session_name = worker["tmux_session"]

            # Primary: check for .done marker from stop hook
            marker_path = os.path.join(self.tmux.log_dir, f"{session_name}.done")
            if os.path.exists(marker_path):
                # Do NOT kill session or update registry — brain controls lifecycle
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
```

**Step 4: Run tests to verify GREEN**

```bash
python -m pytest tests/test_daemon.py -v
```

Expected: All tests pass.

**Step 5: Update existing test assertion**

The existing `test_done_marker_notifies_brain_idle` (line 27) asserts the marker is removed. With the new logic, the mock brain's `send_message` returns a `MagicMock` (truthy), so the marker will still be removed. Verify this:

```bash
python -m pytest tests/test_daemon.py::TestCheckWorkersDoneMarker -v
```

Expected: All existing tests pass unchanged.

**Step 6: Run full test suite**

```bash
python -m pytest tests/test_daemon.py tests/test_tmux_manager.py tests/test_orchestrator_mcp.py -v
```

Expected: All tests pass.

**Step 7: Stage changes**

```bash
git add src/tron/main.py tests/test_daemon.py
```
