# SQLite-Direct PM Activation Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use robertpowers:executing-plans to implement this plan task-by-task.

**Goal:** Replace the tmux-send-keys PM activation retry loop in `spawn_worker` with a direct SQLite write to `~/.claude/robertpowers.db`, eliminating the slow polling mechanism.

**Architecture:** New `_activate_pm_via_sqlite` method reads the worker session UUID from `~/.claude/robertpowers-session-{pane_pid}.id` and writes `professional_mode='on'` directly to the `sessions` table using `INSERT OR IGNORE` + `UPDATE`. `spawn_worker` replaces the 3×300s retry loop with a single call. `pm_timeout` and `pm_max_retries` params removed from both `spawn_worker` and the MCP wrapper.

**Tech Stack:** Python `sqlite3`, `subprocess`, `pathlib.Path`, `unittest.mock.patch`

---

## Task 1: Update Existing Tests and Add TestActivatePmViaSqlite (RED)

**Files:**
- Modify: `tests/test_orchestrator_mcp.py`

**Step 1: Add `patch` to unittest.mock import**

In `tests/test_orchestrator_mcp.py` line 11, change:
```python
from unittest.mock import MagicMock
```
to:
```python
from unittest.mock import MagicMock, patch
```

**Step 2: Update `test_spawn_worker_valid` (lines 58-85)**

Replace the entire `test_spawn_worker_valid` method with:
```python
def test_spawn_worker_valid(self, tools, registry, mock_tmux):
    """Valid spawn creates worker in registry and sends objective."""
    tools._activate_pm_via_sqlite = MagicMock(return_value=True)
    _mock_grader_approve(tools)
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
    # Only objective is sent via send_keys (no PM command)
    send_keys_calls = mock_tmux.send_keys.call_args_list
    keys_sent = [call[0][1] for call in send_keys_calls]
    assert "/activate-professional-mode" not in keys_sent
    assert "Implement feature X" in keys_sent
    worker = registry.get_worker("w1")
    assert worker is not None
    assert worker["type"] == "claude-sonnet"
```

**Step 3: Update `test_spawn_worker_ollama_singleton` (lines 98-116)**

Replace `tools._wait_for_pm_activation = MagicMock(return_value=True)` with `tools._activate_pm_via_sqlite = MagicMock(return_value=True)` in both spawn_worker calls inside this test.

**Step 4: Update `test_spawn_calls_ensure_claude_md_before_tmux` (lines 118-133)**

Replace `tools._wait_for_pm_activation = MagicMock(return_value=True)` with `tools._activate_pm_via_sqlite = MagicMock(return_value=True)`.

**Step 5: Update `test_ollama_uses_dynamic_command` (line 203)**

Replace `tools._wait_for_pm_activation = MagicMock(return_value=True)` with `tools._activate_pm_via_sqlite = MagicMock(return_value=True)`.

**Step 6: Replace `TestSpawnWorkerPmRetry` class (lines 295-333)**

Replace the entire `TestSpawnWorkerPmRetry` class with:
```python
class TestSpawnWorkerPmRetry:
    def test_activate_pm_called_once(self, tools, mock_tmux, registry):
        """spawn_worker calls _activate_pm_via_sqlite exactly once (no retry loop)."""
        tools._activate_pm_via_sqlite = MagicMock(return_value=True)
        _mock_grader_approve(tools)
        result = tools.spawn_worker(
            worker_id="w1",
            worker_type="claude-sonnet",
            repo="/tmp/repo",
            objective="Do something",
        )
        assert "w1" in result
        tools._activate_pm_via_sqlite.assert_called_once_with("tron-w1", timeout=30)

    def test_fails_when_sqlite_activation_fails(self, tools, mock_tmux, registry):
        """spawn_worker returns error dict when _activate_pm_via_sqlite returns False."""
        tools._activate_pm_via_sqlite = MagicMock(return_value=False)
        _mock_grader_approve(tools)
        result = tools.spawn_worker(
            worker_id="w1",
            worker_type="claude-sonnet",
            repo="/tmp/repo",
            objective="Do something",
        )
        assert isinstance(result, dict)
        assert "error" in result
        assert "Professional mode activation failed" in result["error"]
        assert registry.get_worker("w1") is None
```

**Step 7: Update `TestSpawnWorkerEnvVar` (lines 336-362)**

Replace both `tools._wait_for_pm_activation = MagicMock(return_value=True)` occurrences with `tools._activate_pm_via_sqlite = MagicMock(return_value=True)`.

**Step 8: Add `TestActivatePmViaSqlite` class at the end of the file**

Append after the last test class:
```python
class TestActivatePmViaSqlite:
    SESSIONS_SCHEMA = """
        CREATE TABLE sessions (
            terminal_session TEXT PRIMARY KEY,
            professional_mode TEXT NOT NULL DEFAULT 'undecided',
            workflow_stage TEXT NOT NULL DEFAULT 'idle',
            active_skill TEXT,
            brainstorming_active INTEGER NOT NULL DEFAULT 0,
            plan_name TEXT,
            plan_json TEXT,
            current_wave INTEGER NOT NULL DEFAULT 0,
            review_pending INTEGER NOT NULL DEFAULT 0,
            circuit_breaker INTEGER NOT NULL DEFAULT 0,
            project_hash TEXT,
            updated_at TEXT NOT NULL DEFAULT (datetime('now')),
            subagent_circuit_breaker INTEGER NOT NULL DEFAULT 0,
            memory_search_required INTEGER NOT NULL DEFAULT 0,
            testing_theatre_checked INTEGER NOT NULL DEFAULT 0
        )
    """

    def _setup_claude_dir(self, tmp_path, pid, session_uuid, create_db=True, prefill_row=None):
        """Create a temp ~/.claude dir with session file and optional DB."""
        claude_dir = tmp_path / ".claude"
        claude_dir.mkdir(exist_ok=True)
        (claude_dir / f"robertpowers-session-{pid}.id").write_text(session_uuid)
        if create_db:
            db_path = claude_dir / "robertpowers.db"
            conn = sqlite3.connect(str(db_path))
            conn.execute(self.SESSIONS_SCHEMA)
            if prefill_row:
                conn.execute(
                    "INSERT INTO sessions (terminal_session, professional_mode) VALUES (?, ?)",
                    (session_uuid, prefill_row),
                )
            conn.commit()
            conn.close()
        return claude_dir

    def _mock_tmux_run(self, pid):
        return MagicMock(returncode=0, stdout=f"{pid}\n")

    def test_gets_pane_pid_via_tmux(self, tools, tmp_path):
        """subprocess called with tmux list-panes to get pane PID."""
        pid, uuid = "12345", "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee"
        claude_dir = self._setup_claude_dir(tmp_path, pid, uuid)
        with patch("subprocess.run") as mock_run:
            mock_run.return_value = self._mock_tmux_run(pid)
            tools._activate_pm_via_sqlite("tron-w1", timeout=2, _claude_dir=claude_dir)
        mock_run.assert_called_once_with(
            ["tmux", "list-panes", "-t", "tron-w1", "-F", "#{pane_pid}"],
            capture_output=True,
            text=True,
        )

    def test_writes_professional_mode_on(self, tools, tmp_path):
        """DB has professional_mode='on' after successful call."""
        pid, uuid = "12345", "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee"
        claude_dir = self._setup_claude_dir(tmp_path, pid, uuid)
        with patch("subprocess.run") as mock_run:
            mock_run.return_value = self._mock_tmux_run(pid)
            result = tools._activate_pm_via_sqlite("tron-w1", timeout=2, _claude_dir=claude_dir)
        assert result is True
        conn = sqlite3.connect(str(claude_dir / "robertpowers.db"))
        row = conn.execute(
            "SELECT professional_mode FROM sessions WHERE terminal_session=?", (uuid,)
        ).fetchone()
        conn.close()
        assert row[0] == "on"

    def test_update_overwrites_existing_row(self, tools, tmp_path):
        """Updates existing 'undecided' row to 'on'."""
        pid, uuid = "12345", "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee"
        claude_dir = self._setup_claude_dir(tmp_path, pid, uuid, prefill_row="undecided")
        with patch("subprocess.run") as mock_run:
            mock_run.return_value = self._mock_tmux_run(pid)
            result = tools._activate_pm_via_sqlite("tron-w1", timeout=2, _claude_dir=claude_dir)
        assert result is True
        conn = sqlite3.connect(str(claude_dir / "robertpowers.db"))
        row = conn.execute(
            "SELECT professional_mode FROM sessions WHERE terminal_session=?", (uuid,)
        ).fetchone()
        conn.close()
        assert row[0] == "on"

    def test_returns_false_when_file_not_found(self, tools, tmp_path):
        """Returns False when session ID file never appears within timeout."""
        pid = "12345"
        claude_dir = tmp_path / ".claude"
        claude_dir.mkdir()
        # No session ID file created
        with patch("subprocess.run") as mock_run:
            mock_run.return_value = self._mock_tmux_run(pid)
            result = tools._activate_pm_via_sqlite("tron-w1", timeout=1, _claude_dir=claude_dir)
        assert result is False

    def test_handles_corrupt_db_gracefully(self, tools, tmp_path):
        """Returns False (not exception) when DB file is corrupt."""
        pid, uuid = "12345", "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee"
        claude_dir = self._setup_claude_dir(tmp_path, pid, uuid, create_db=False)
        (claude_dir / "robertpowers.db").write_text("not a valid sqlite database")
        with patch("subprocess.run") as mock_run:
            mock_run.return_value = self._mock_tmux_run(pid)
            result = tools._activate_pm_via_sqlite("tron-w1", timeout=2, _claude_dir=claude_dir)
        assert result is False

    def test_returns_false_on_tmux_failure(self, tools, tmp_path):
        """Returns False when tmux list-panes returns non-zero exit code."""
        claude_dir = tmp_path / ".claude"
        claude_dir.mkdir()
        with patch("subprocess.run") as mock_run:
            mock_run.return_value = MagicMock(returncode=1, stdout="", stderr="no session")
            result = tools._activate_pm_via_sqlite("tron-w1", timeout=2, _claude_dir=claude_dir)
        assert result is False
```

**Step 9: Run tests to confirm RED state**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && python -m pytest tests/test_orchestrator_mcp.py::TestActivatePmViaSqlite -v 2>&1 | head -30
```

Expected: All `TestActivatePmViaSqlite` tests FAIL with `AttributeError: 'OrchestratorTools' object has no attribute '_activate_pm_via_sqlite'`.

Run existing tests to confirm they still work with the updated mocks:
```bash
cd /Users/roberthyatt/Code/claude-tron && python -m pytest tests/test_orchestrator_mcp.py -v --ignore-glob="*TestActivatePmViaSqlite*" 2>&1 | tail -20
```

Expected: All non-`TestActivatePmViaSqlite` tests pass (the mock swap is backward-compatible since the mock target changes but spawn_worker still calls something named `_activate_pm_via_sqlite`... actually they will fail too since spawn_worker still calls `_wait_for_pm_activation`). BOTH groups will fail — that is expected RED state.

**Step 10: Stage changes**

Run:
```bash
git add tests/test_orchestrator_mcp.py
```

---

## Task 2: Implement `_activate_pm_via_sqlite` in OrchestratorTools

**Files:**
- Modify: `src/tron/orchestrator_mcp.py`

**Step 1: Add `subprocess` and `sqlite3` imports**

In `src/tron/orchestrator_mcp.py`, after the existing imports block (after line `import time`), add two imports. The full imports block at the top of the file becomes:

```python
from __future__ import annotations

import fcntl
import json
import logging
import os
import sqlite3
import subprocess
import sys
import time
from pathlib import Path
```

(Add `import sqlite3` and `import subprocess` in alphabetical order between `import os` and `import sys`.)

**Step 2: Add `_activate_pm_via_sqlite` method to `OrchestratorTools`**

Insert this method after `_wait_for_pm_activation` (after line 259) and before `spawn_worker` (line 261):

```python
def _activate_pm_via_sqlite(
    self, session_name: str, timeout: int = 30, _claude_dir: Path | None = None
) -> bool:
    """Activate professional mode by writing directly to robertpowers.db.

    Gets the tmux pane PID, reads the session ID file written by the Claude
    CLI during init, and writes professional_mode='on' to the sessions table.

    Args:
        session_name: tmux session name (e.g. 'tron-w1')
        timeout: seconds to wait for session ID file to appear
        _claude_dir: override ~/.claude path (for testing)

    Returns True on success, False on any failure (logs warning with reason).
    """
    claude_dir = _claude_dir if _claude_dir is not None else Path("~/.claude").expanduser()

    # Step 1: Get pane PID via tmux
    try:
        result = subprocess.run(
            ["tmux", "list-panes", "-t", session_name, "-F", "#{pane_pid}"],
            capture_output=True,
            text=True,
        )
        if result.returncode != 0:
            logger.warning(
                f"tmux list-panes failed for {session_name}: {result.stderr.strip()}"
            )
            return False
        pane_pid = result.stdout.strip()
        if not pane_pid.isdigit():
            logger.warning(
                f"Invalid pane PID '{pane_pid}' for {session_name}"
            )
            return False
    except Exception as e:
        logger.warning(f"Failed to get pane PID for {session_name}: {e}")
        return False

    # Step 2: Poll for session ID file
    session_id_file = claude_dir / f"robertpowers-session-{pane_pid}.id"
    deadline = time.time() + timeout
    session_uuid = None
    while time.time() < deadline:
        if session_id_file.exists():
            candidate = session_id_file.read_text().strip()
            if len(candidate) == 36:
                session_uuid = candidate
                break
        time.sleep(1)

    if session_uuid is None:
        logger.warning(
            f"Timed out waiting for session ID file {session_id_file} "
            f"for {session_name}"
        )
        return False

    # Step 3: Write professional_mode='on' to DB
    db_path = claude_dir / "robertpowers.db"
    try:
        conn = sqlite3.connect(str(db_path), timeout=5)
        conn.execute("PRAGMA journal_mode=WAL")
        conn.execute(
            "INSERT OR IGNORE INTO sessions (terminal_session, professional_mode)"
            " VALUES (?, 'on')",
            (session_uuid,),
        )
        conn.execute(
            "UPDATE sessions SET professional_mode='on', updated_at=datetime('now')"
            " WHERE terminal_session=?",
            (session_uuid,),
        )
        conn.commit()
        conn.close()
        logger.info(
            f"PM activated via SQLite for {session_name} "
            f"(session {session_uuid[:8]}...)"
        )
        return True
    except sqlite3.Error as e:
        logger.warning(f"SQLite error activating PM for {session_name}: {e}")
        return False
```

**Step 3: Run TestActivatePmViaSqlite to confirm GREEN**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && python -m pytest tests/test_orchestrator_mcp.py::TestActivatePmViaSqlite -v 2>&1
```

Expected: All 6 tests in `TestActivatePmViaSqlite` PASS.

**Step 4: Stage changes**

Run:
```bash
git add src/tron/orchestrator_mcp.py
```

---

## Task 3: Modify `spawn_worker` and `_create_mcp_server` — Remove Old PM Params

**Files:**
- Modify: `src/tron/orchestrator_mcp.py`

**Step 1: Remove `pm_timeout` and `pm_max_retries` from `spawn_worker` signature**

In `OrchestratorTools.spawn_worker` (lines 261-271), change the signature from:
```python
def spawn_worker(
    self,
    worker_id: str,
    worker_type: str,
    repo: str,
    objective: str,
    allowed_paths: list[str] | None = None,
    model_name: str = "",
    pm_timeout: int = 300,
    pm_max_retries: int = 3,
) -> str | dict:
```
to:
```python
def spawn_worker(
    self,
    worker_id: str,
    worker_type: str,
    repo: str,
    objective: str,
    allowed_paths: list[str] | None = None,
    model_name: str = "",
) -> str | dict:
```

**Step 2: Replace the PM retry loop (stages 4-5) with single call**

Replace lines 347-359 (the retry loop and failure check):
```python
        # Stages 4-5: activate professional mode with retry
        pm_confirmed = False
        for attempt in range(1, pm_max_retries + 1):
            logger.info(f"PM activation attempt {attempt}/{pm_max_retries} for {session_name}")
            self.tmux.send_keys(session_name, "/activate-professional-mode")
            if self._wait_for_pm_activation(session_name, timeout=pm_timeout):
                pm_confirmed = True
                logger.info(f"PM activation confirmed for {session_name} on attempt {attempt}")
                break
            logger.warning(f"PM activation not confirmed for {session_name} after attempt {attempt}")

        if not pm_confirmed:
            return {"error": f"Professional mode activation failed after {pm_max_retries} attempts for worker '{worker_id}'"}
```
with:
```python
        # Stages 4-5: activate professional mode via direct SQLite write
        if not self._activate_pm_via_sqlite(session_name, timeout=30):
            return {"error": f"Professional mode activation failed (SQLite write) for worker '{worker_id}'"}
```

**Step 3: Remove `pm_timeout` and `pm_max_retries` from `_create_mcp_server` wrapper**

In `_create_mcp_server` (around line 530), change the inner `spawn_worker` function from:
```python
    @mcp.tool()
    def spawn_worker(
        worker_id: str,
        worker_type: str,
        repo: str,
        objective: str,
        allowed_paths: list[str] | None = None,
        model_name: str = "",
        pm_timeout: int = 300,
        pm_max_retries: int = 3,
    ) -> str:
        """Spawn a new worker with the given objective."""
        result = tools.spawn_worker(
            worker_id, worker_type, repo, objective,
            allowed_paths, model_name, pm_timeout, pm_max_retries,
        )
        if isinstance(result, dict):
            return json.dumps(result)
        return result
```
to:
```python
    @mcp.tool()
    def spawn_worker(
        worker_id: str,
        worker_type: str,
        repo: str,
        objective: str,
        allowed_paths: list[str] | None = None,
        model_name: str = "",
    ) -> str:
        """Spawn a new worker with the given objective."""
        result = tools.spawn_worker(
            worker_id, worker_type, repo, objective,
            allowed_paths, model_name,
        )
        if isinstance(result, dict):
            return json.dumps(result)
        return result
```

**Step 4: Run full test suite**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && python -m pytest tests/test_orchestrator_mcp.py -v 2>&1
```

Expected: ALL tests pass. Output should end with something like:
```
============= N passed in X.XXs =============
```
with no failures.

**Step 5: Stage changes**

Run:
```bash
git add src/tron/orchestrator_mcp.py
```
