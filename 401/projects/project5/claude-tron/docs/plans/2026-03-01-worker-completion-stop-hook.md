# Worker Completion Stop Hook Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use robertpowers:executing-plans to implement this plan task-by-task.

**Goal:** Enable the daemon to detect worker completion via .done marker files written by the GBTW stop hook, replacing the broken has_session()-only detection.

**Architecture:** Workers get TRON_WORKER_ID env var at spawn time. When GBTW approves a stop, it writes /tmp/tron-logs/tron-{id}.done. The daemon's check_workers() detects these markers, cleans up, and notifies the brain. Existing has_session() fallback preserved for crash detection.

**Tech Stack:** Python, pytest, unittest.mock

---

## Task 1: Add TRON_WORKER_ID env var to worker spawn commands

**Files:**
- Modify: `src/tron/main.py:290-292` (command construction in _handle_spawn_worker)
- Modify: `src/tron/orchestrator_mcp.py:135-149` (command construction in spawn_worker)
- Modify: `tests/test_orchestrator_mcp.py:59-61` (update spawn assertion)

**Step 1: RED - Update existing test to expect env var prefix**

In `tests/test_orchestrator_mcp.py`, modify `test_spawn_worker_valid` to expect the prefixed command:

```python
    def test_spawn_worker_valid(self, tools, registry, mock_tmux):
        """Valid spawn creates worker in registry and sends objective."""
        tools._wait_for_pm_activation = MagicMock(return_value=True)
        result = tools.spawn_worker(
            worker_id="w1",
            worker_type="claude-sonnet",
            repo="/tmp/repo",
            objective="Implement feature X",
        )
        assert "w1" in result
        mock_tmux.spawn_session.assert_called_once_with(
            "tron-w1",
            f"TRON_WORKER_ID=w1 {WORKER_COMMANDS['claude-sonnet']}",
            cwd="/tmp/repo",
        )
```

Also add a new test for the ollama path:

```python
class TestSpawnWorkerEnvVar:
    def test_claude_worker_has_tron_worker_id(self, tools, mock_tmux):
        """Claude worker command includes TRON_WORKER_ID env var."""
        tools._wait_for_pm_activation = MagicMock(return_value=True)
        tools.spawn_worker(
            worker_id="test-1",
            worker_type="claude-sonnet",
            repo="/tmp/repo",
            objective="Do work",
        )
        cmd = mock_tmux.spawn_session.call_args[0][1]
        assert cmd.startswith("TRON_WORKER_ID=test-1 ")

    def test_ollama_worker_has_tron_worker_id(self, tools, mock_tmux):
        """Ollama worker command includes TRON_WORKER_ID env var."""
        tools._wait_for_pm_activation = MagicMock(return_value=True)
        tools.spawn_worker(
            worker_id="ollama-1",
            worker_type="ollama",
            repo="/tmp/repo",
            objective="Do work",
            model_name="qwen3:8b",
        )
        cmd = mock_tmux.spawn_session.call_args[0][1]
        assert cmd.startswith("TRON_WORKER_ID=ollama-1 ")
```

**Step 2: Run tests to verify RED**

```bash
cd /Users/roberthyatt/Code/claude-tron && python3 -u -m pytest tests/test_orchestrator_mcp.py -v -k "test_spawn_worker_valid or TestSpawnWorkerEnvVar" 2>&1 | tail -20
```

Expected: test_spawn_worker_valid FAILS (command doesn't have env var prefix). TestSpawnWorkerEnvVar tests FAIL.

**Step 3: GREEN - Add env var prefix to orchestrator_mcp.py**

In `src/tron/orchestrator_mcp.py`, add one line after the command selection block (after line 154, before `session_name = ...`):

```python
        # Inject worker ID for stop hook completion detection
        cmd = f"TRON_WORKER_ID={worker_id} {cmd}"
```

**Step 4: Run tests to verify GREEN**

```bash
cd /Users/roberthyatt/Code/claude-tron && python3 -u -m pytest tests/test_orchestrator_mcp.py -v 2>&1 | tail -20
```

Expected: ALL tests pass including the updated spawn assertion and new env var tests.

**Step 5: Apply same change to main.py**

In `src/tron/main.py`, add one line after the command selection block (after line 298, before `# Stage 1`):

```python
        # Inject worker ID for stop hook completion detection
        cmd = f"TRON_WORKER_ID={worker_id} {cmd}"
```

**Step 6: Stage changes**

```bash
cd /Users/roberthyatt/Code/claude-tron && git add src/tron/orchestrator_mcp.py src/tron/main.py tests/test_orchestrator_mcp.py
```

---

## Task 2: Add .done marker detection to check_workers()

**Files:**
- Modify: `src/tron/main.py:324-335` (check_workers method)
- Create: `tests/test_daemon.py` (new test file for TronDaemon methods)

**Step 1: RED - Write tests for .done marker detection**

Create `tests/test_daemon.py`:

```python
# tests/test_daemon.py
"""Tests for TronDaemon worker completion detection."""

import os
import pytest
from unittest.mock import MagicMock

from tron.main import TronDaemon


@pytest.fixture
def daemon(tmp_path):
    """Create a TronDaemon with mock dependencies and temp log dir."""
    config = {"tmp_dir": str(tmp_path)}
    slack = MagicMock()
    registry = MagicMock()
    tmux = MagicMock()
    tmux.log_dir = str(tmp_path / "logs")
    os.makedirs(tmux.log_dir, exist_ok=True)
    brain = MagicMock()
    d = TronDaemon(config, slack, None, registry, tmux, brain)
    return d


class TestCheckWorkersDoneMarker:
    def test_done_marker_triggers_completion(self, daemon):
        """Worker with .done marker is marked completed and brain notified."""
        worker = {"id": "w1", "tmux_session": "tron-w1"}
        daemon.registry.get_running_workers.return_value = [worker]
        # Write .done marker
        marker = os.path.join(daemon.tmux.log_dir, "tron-w1.done")
        with open(marker, "w") as f:
            f.write("2026-03-01T00:00:00Z")
        daemon.check_workers()
        daemon.registry.update_worker_status.assert_called_once_with("w1", "completed")
        daemon.brain.send_message.assert_called_once()
        assert "w1" in daemon.brain.send_message.call_args[0][0]
        # Marker should be cleaned up
        assert not os.path.exists(marker)

    def test_done_marker_kills_tmux_session(self, daemon):
        """Worker completion via .done marker also kills the tmux session."""
        worker = {"id": "w1", "tmux_session": "tron-w1"}
        daemon.registry.get_running_workers.return_value = [worker]
        marker = os.path.join(daemon.tmux.log_dir, "tron-w1.done")
        with open(marker, "w") as f:
            f.write("2026-03-01T00:00:00Z")
        daemon.check_workers()
        daemon.tmux.kill_session.assert_called_once_with("tron-w1")

    def test_dead_session_still_detected(self, daemon):
        """Worker whose tmux session died is still detected (fallback)."""
        worker = {"id": "w2", "tmux_session": "tron-w2"}
        daemon.registry.get_running_workers.return_value = [worker]
        daemon.tmux.has_session.return_value = False
        daemon.check_workers()
        daemon.registry.update_worker_status.assert_called_once_with("w2", "completed")

    def test_live_worker_not_touched(self, daemon):
        """Worker with live session and no .done marker is left alone."""
        worker = {"id": "w3", "tmux_session": "tron-w3"}
        daemon.registry.get_running_workers.return_value = [worker]
        daemon.tmux.has_session.return_value = True
        daemon.check_workers()
        daemon.registry.update_worker_status.assert_not_called()
```

**Step 2: Run tests to verify RED**

```bash
cd /Users/roberthyatt/Code/claude-tron && python3 -u -m pytest tests/test_daemon.py -v 2>&1 | tail -20
```

Expected: `test_done_marker_triggers_completion` and `test_done_marker_kills_tmux_session` FAIL (current check_workers doesn't look for markers). `test_dead_session_still_detected` and `test_live_worker_not_touched` should PASS (existing behavior).

**Step 3: GREEN - Implement marker detection in check_workers()**

Replace `check_workers()` in `src/tron/main.py`:

```python
    def check_workers(self):
        """Check running workers for completion signals."""
        for worker in self.registry.get_running_workers():
            worker_id = worker["id"]
            session_name = worker["tmux_session"]

            # Primary: check for .done marker from stop hook
            marker_path = os.path.join(self.tmux.log_dir, f"{session_name}.done")
            if os.path.exists(marker_path):
                os.remove(marker_path)
                self.tmux.kill_session(session_name)
                self.registry.update_worker_status(worker_id, "completed")
                self.registry.log_event("worker_finished", worker_id=worker_id)
                self.slack.post_message(format_worker_completed(worker_id, "Task completed (stop hook)"))
                self.brain.send_message(
                    f"Worker {worker_id} has completed. "
                    f"Use get_worker_log to review its output."
                )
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
cd /Users/roberthyatt/Code/claude-tron && python3 -u -m pytest tests/test_daemon.py -v 2>&1 | tail -20
```

Expected: ALL 4 tests pass.

**Step 5: Run full test suite**

```bash
cd /Users/roberthyatt/Code/claude-tron && python3 -u -m pytest tests/ -v 2>&1 | tail -30
```

Expected: All tests pass (existing + new).

**Step 6: Stage changes**

```bash
cd /Users/roberthyatt/Code/claude-tron && git add src/tron/main.py tests/test_daemon.py
```
