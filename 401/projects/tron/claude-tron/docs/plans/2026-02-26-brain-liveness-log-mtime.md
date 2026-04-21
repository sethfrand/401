# Brain Liveness via Log Mtime Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use robertpowers:executing-plans to implement this plan task-by-task.

**Goal:** Fix the brain restart loop by replacing the heartbeat file liveness check with tmux log modification time and adding a startup grace period.

**Architecture:** `is_alive()` switches from reading a heartbeat file to calling `self._tmux.get_log_mtime(BRAIN_SESSION_NAME)`. A grace period (30s after restart) prevents killing freshly spawned sessions before their log file has content. Change is contained to `brain_monitor.py` and its tests.

**Tech Stack:** Python, pytest, unittest.mock

---

## Task 1: Update BrainMonitor Tests (RED)

**Files:**
- Modify: `tests/test_brain_monitor.py`

**Step 1: Rewrite test file with updated tests**

Replace the entire test file. The fixture changes: remove `heartbeat_path` and `tmp_path`, mock `get_log_mtime` instead. Existing 6 tests are updated to use mocked log mtime instead of heartbeat file writes. One new test for the grace period is added.

```python
# tests/test_brain_monitor.py
import time
import pytest
from unittest.mock import MagicMock, patch
from tron.brain_monitor import BrainMonitor


@pytest.fixture
def monitor():
    tmux = MagicMock()
    tmux.get_log_mtime.return_value = None
    return BrainMonitor(
        tmux_manager=tmux,
        timeout_seconds=5,
        grace_period_seconds=30,
    )


class TestBrainMonitor:
    def test_is_alive_no_log_file(self, monitor):
        """No log file means brain is not alive."""
        monitor._tmux.get_log_mtime.return_value = None
        assert monitor.is_alive() is False

    def test_is_alive_fresh_log(self, monitor):
        """Recently modified log means brain is alive."""
        monitor._tmux.get_log_mtime.return_value = time.time()
        assert monitor.is_alive() is True

    def test_is_alive_stale_log(self, monitor):
        """Log modified long ago means brain is not alive."""
        monitor._tmux.get_log_mtime.return_value = time.time() - 60
        assert monitor.is_alive() is False

    def test_needs_restart_no_session(self, monitor):
        """No tmux session means restart needed."""
        monitor._tmux.has_session.return_value = False
        assert monitor.needs_restart() is True

    def test_no_restart_when_alive(self, monitor):
        """Session exists and log is fresh means no restart."""
        monitor._tmux.has_session.return_value = True
        monitor._tmux.get_log_mtime.return_value = time.time()
        assert monitor.needs_restart() is False

    def test_restart_increments_count(self, monitor):
        """Restart increments counter and records timestamp."""
        monitor._tmux.has_session.return_value = False
        monitor._tmux.spawn_session.return_value = True
        assert monitor.restart_count == 0
        monitor.restart("claude --dangerously-skip-permissions")
        assert monitor.restart_count == 1
        assert monitor._last_restart_time > 0
        monitor._tmux.spawn_session.assert_called_once()

    def test_grace_period_prevents_restart(self, monitor):
        """Within grace period after restart, stale log does not trigger restart."""
        monitor._tmux.has_session.return_value = True
        monitor._tmux.get_log_mtime.return_value = None  # no log yet
        # Simulate recent restart
        monitor._last_restart_time = time.time()
        assert monitor.needs_restart() is False
```

**Step 2: Run tests to verify RED state**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && python3 -m pytest tests/test_brain_monitor.py -v
```

Expected: FAIL — constructor rejects unknown `grace_period_seconds` kwarg, missing `heartbeat_path` required param, `_last_restart_time` attribute doesn't exist.

---

## Task 2: Update BrainMonitor Implementation (GREEN)

**Files:**
- Modify: `src/tron/brain_monitor.py`

**Step 1: Rewrite BrainMonitor class**

Replace the entire class implementation:

```python
# src/tron/brain_monitor.py
"""Brain session monitoring and restart logic."""

from __future__ import annotations

import logging
import time

from tron.tmux_manager import TmuxManager

logger = logging.getLogger("tron.brain")

BRAIN_SESSION_NAME = "tron-brain"


class BrainMonitor:
    def __init__(
        self,
        tmux_manager: TmuxManager,
        timeout_seconds: int = 60,
        grace_period_seconds: int = 30,
    ):
        self._tmux = tmux_manager
        self.timeout_seconds = timeout_seconds
        self.grace_period_seconds = grace_period_seconds
        self.restart_count = 0
        self._last_restart_time = 0.0

    def is_alive(self) -> bool:
        """Check if brain log was recently modified."""
        mtime = self._tmux.get_log_mtime(BRAIN_SESSION_NAME)
        if mtime is None:
            return False
        age = time.time() - mtime
        return age < self.timeout_seconds

    def needs_restart(self) -> bool:
        """Check if brain session is gone or log stale."""
        if not self._tmux.has_session(BRAIN_SESSION_NAME):
            return True
        if not self.is_alive():
            # Grace period: don't kill freshly spawned sessions
            if self._last_restart_time > 0:
                elapsed = time.time() - self._last_restart_time
                if elapsed < self.grace_period_seconds:
                    return False
            return True
        return False

    def restart(self, command: str, cwd: str | None = None) -> bool:
        """Kill existing brain session (if any) and start a new one."""
        if self._tmux.has_session(BRAIN_SESSION_NAME):
            self._tmux.kill_session(BRAIN_SESSION_NAME)

        success = self._tmux.spawn_session(BRAIN_SESSION_NAME, command, cwd=cwd)
        if success:
            self.restart_count += 1
            self._last_restart_time = time.time()
            logger.info(f"Brain restarted (count: {self.restart_count})")
        else:
            logger.error("Failed to restart brain session")
        return success

    def send_message(self, text: str) -> bool:
        """Send a message to the brain session."""
        return self._tmux.send_keys(BRAIN_SESSION_NAME, text)
```

**Step 2: Run tests to verify GREEN state**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && python3 -m pytest tests/test_brain_monitor.py -v
```

Expected: 7 passed (all green)

**Step 3: Run full test suite to check for regressions**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && python3 -m pytest tests/ -v
```

Expected: All tests pass (72 existing + 1 new = 73 total). `main.py` constructs `BrainMonitor(tmux_manager=tmux)` which uses defaults — no change needed.

**Step 4: Stage changes**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && git add src/tron/brain_monitor.py tests/test_brain_monitor.py
```

Expected: Changes staged.
