# tests/test_orchestrator_mcp.py
"""Tests for the orchestrator MCP server business logic."""

import json
import os
import sqlite3
import subprocess
import time
from pathlib import Path

import pytest
from unittest.mock import MagicMock, patch

from tron.db import init_db
from tron.worker_registry import WorkerRegistry
from tron.orchestrator_mcp import OrchestratorTools, WORKER_COMMANDS, _load_avatar_skill
from tron.slack_interface import SlackBot


def _mock_grader_approve(tools):
    """Mock _call_grader to always approve for unit testing."""
    tools._call_grader = MagicMock(return_value={
        "grade": "A", "approved": True, "feedback": "Test approval"
    })


@pytest.fixture
def db_conn(tmp_path):
    """Create a temp SQLite database with full schema."""
    db_path = str(tmp_path / "test.db")
    return init_db(db_path)


@pytest.fixture
def registry(db_conn):
    """Create a WorkerRegistry backed by the temp DB."""
    return WorkerRegistry(db_conn)


@pytest.fixture
def mock_tmux():
    """Create a mock TmuxManager with default success responses."""
    tmux = MagicMock()
    tmux.has_session.return_value = True
    tmux.spawn_session.return_value = True
    tmux.send_keys.return_value = True
    tmux.get_log_path.return_value = "/tmp/tron-logs/tron-test.log"
    tmux.read_log_tail.return_value = "robertpowers v1.0.33\n"
    return tmux


@pytest.fixture
def tools(registry, mock_tmux, tmp_path, db_conn):
    """Create OrchestratorTools with test dependencies."""
    ledger_path = str(tmp_path / "task-ledger.json")
    return OrchestratorTools(registry, mock_tmux, ledger_path, db_conn=db_conn)


class TestSpawnWorker:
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
        send_keys_calls = mock_tmux.send_keys.call_args_list
        keys_sent = [call[0][1] for call in send_keys_calls]
        assert "/activate-professional-mode" not in keys_sent
        assert "Implement feature X" in keys_sent
        worker = registry.get_worker("w1")
        assert worker is not None
        assert worker["type"] == "claude-sonnet"

    def test_spawn_worker_invalid_type(self, tools):
        """Invalid worker type raises ValueError."""
        _mock_grader_approve(tools)
        with pytest.raises(ValueError, match="Invalid worker type"):
            tools.spawn_worker(
                worker_id="w1",
                worker_type="invalid-type",
                repo="/tmp/repo",
                objective="Do something",
            )

    def test_spawn_worker_ollama_singleton(self, tools, mock_tmux):
        """Second ollama worker is rejected when slot occupied."""
        tools._activate_pm_via_sqlite = MagicMock(return_value=True)
        _mock_grader_approve(tools)
        tools.spawn_worker(
            worker_id="ollama1",
            worker_type="ollama",
            repo="/tmp/repo",
            objective="First task",
            model_name="qwen3:8b",
        )
        with pytest.raises(ValueError, match="Ollama worker slot occupied"):
            tools.spawn_worker(
                worker_id="ollama2",
                worker_type="ollama",
                repo="/tmp/repo",
                objective="Second task",
                model_name="qwen3:8b",
            )

    def test_spawn_calls_ensure_claude_md_before_tmux(self, tools, mock_tmux):
        """spawn_worker calls _ensure_claude_md with repo before spawning tmux session."""
        tools._activate_pm_via_sqlite = MagicMock(return_value=True)
        _mock_grader_approve(tools)
        call_order = []
        original_ensure = tools._ensure_claude_md
        tools._ensure_claude_md = lambda repo: (call_order.append(("ensure_claude_md", repo)), original_ensure(repo))
        mock_tmux.spawn_session.side_effect = lambda *a, **kw: (call_order.append(("spawn_session",)), True)
        tools.spawn_worker(
            worker_id="w-test",
            worker_type="claude-sonnet",
            repo="/tmp/test-repo",
            objective="Test objective",
        )
        assert call_order[0] == ("ensure_claude_md", "/tmp/test-repo")
        assert call_order[1] == ("spawn_session",)


class TestWorkerCommunication:
    def test_approve_plan_logs_rationale(self, tools, registry, mock_tmux):
        """Approve sends 'yes' to tmux and logs rationale."""
        registry.register_worker("w1", "claude-sonnet", "tron-w1", repo="/tmp")
        result = tools.approve_plan("w1", "Plan matches objective scope")
        mock_tmux.send_keys.assert_called_once_with("tron-w1", "yes")
        assert "approved" in result.lower()
        events = registry.get_recent_events(limit=1)
        assert events[0]["event_type"] == "plan_approved"
        details = json.loads(events[0]["details"])
        assert details["rationale"] == "Plan matches objective scope"

    def test_reject_plan_sends_reason(self, tools, registry, mock_tmux):
        """Reject sends reason to tmux and logs event."""
        registry.register_worker("w1", "claude-sonnet", "tron-w1", repo="/tmp")
        result = tools.reject_plan("w1", "Missing test coverage")
        mock_tmux.send_keys.assert_called_once_with("tron-w1", "no: Missing test coverage")
        assert "rejected" in result.lower()
        events = registry.get_recent_events(limit=1)
        assert events[0]["event_type"] == "plan_rejected"

    def test_get_worker_status_returns_info(self, tools, registry, mock_tmux):
        """get_worker_status returns worker info from registry."""
        registry.register_worker("w1", "claude-sonnet", "tron-w1", repo="/tmp/repo")
        result = tools.get_worker_status("w1")
        assert result["id"] == "w1"
        assert result["type"] == "claude-sonnet"
        assert result["status"] == "running"

    def test_get_worker_log_reads_file(self, tools, tmp_path):
        """get_worker_log falls back to raw log file when capture_pane fails."""
        tools.tmux.capture_pane.side_effect = subprocess.CalledProcessError(1, "tmux")
        log_path = tmp_path / "tron-w1.log"
        log_path.write_text("line1\nline2\nline3\nline4\nline5\n")
        tools.tmux.get_log_path.return_value = str(log_path)
        result = tools.get_worker_log("w1", lines=3)
        assert "line3" in result
        assert "line4" in result
        assert "line5" in result
        assert "line1" not in result

    def test_get_worker_log_strips_ansi(self, tools, tmp_path):
        """get_worker_log strips ANSI escape codes from raw log fallback."""
        tools.tmux.capture_pane.side_effect = subprocess.CalledProcessError(1, "tmux")
        log_path = tmp_path / "tron-w1.log"
        log_path.write_text("normal\n\x1b[32mgreen text\x1b[0m\n\x1b[1;31mbold red\x1b[0m\n")
        tools.tmux.get_log_path.return_value = str(log_path)
        result = tools.get_worker_log("w1", lines=10)
        assert "\x1b[" not in result
        assert "green text" in result
        assert "bold red" in result


class TestSpawnWorkerModelName:
    def test_ollama_requires_model_name(self, tools):
        """Ollama spawn without model_name returns error dict."""
        _mock_grader_approve(tools)
        result = tools.spawn_worker(
            worker_id="ollama1",
            worker_type="ollama",
            repo="/tmp/repo",
            objective="Do something",
        )
        assert isinstance(result, dict)
        assert "error" in result
        assert "model_name is required" in result["error"]

    def test_ollama_uses_dynamic_command(self, tools, mock_tmux):
        """Ollama spawn with model_name constructs dynamic command."""
        tools._activate_pm_via_sqlite = MagicMock(return_value=True)
        _mock_grader_approve(tools)
        tools.spawn_worker(
            worker_id="ollama1",
            worker_type="ollama",
            repo="/tmp/repo",
            objective="Do something",
            model_name="qwen3:8b",
        )
        # Verify the command includes --model qwen3:8b
        spawn_call = mock_tmux.spawn_session.call_args
        cmd = spawn_call[0][1]  # second positional arg is the command
        assert "--model qwen3:8b" in cmd
        assert "ollama" in cmd


class TestWaitForReady:
    def test_detects_ready_indicator(self, tools, mock_tmux):
        """_wait_for_ready returns True when ready indicator is found."""
        mock_tmux.read_log_tail.return_value = "some startup text\nrobertpowers v1.0.33\n"
        result = tools._wait_for_ready("tron-test", timeout=5)
        assert result is True

    def test_timeout_returns_false(self, tools, mock_tmux):
        """_wait_for_ready returns False when timeout exceeded."""
        mock_tmux.read_log_tail.return_value = "still loading..."
        result = tools._wait_for_ready("tron-test", timeout=2)
        assert result is False


class TestEnsureClaudeMd:
    def test_injects_template_when_missing(self, tools, tmp_path):
        """Writes boilerplate CLAUDE.md when repo has none."""
        repo = str(tmp_path / "empty-repo")
        os.makedirs(repo)
        tools._ensure_claude_md(repo)
        claude_md = Path(repo) / "CLAUDE.md"
        assert claude_md.exists()
        content = claude_md.read_text()
        assert "WORKFLOW REQUIREMENT" in content
        assert "Challenge Assumptions" in content

    def test_noop_when_claude_md_exists(self, tools, tmp_path):
        """Does not overwrite existing CLAUDE.md."""
        repo = str(tmp_path / "existing-repo")
        os.makedirs(repo)
        claude_md = Path(repo) / "CLAUDE.md"
        claude_md.write_text("# My Custom CLAUDE.md\nKeep this content.")
        tools._ensure_claude_md(repo)
        assert claude_md.read_text() == "# My Custom CLAUDE.md\nKeep this content."


class TestTaskLedger:
    def test_update_ledger_writes_file(self, tools):
        """update_ledger writes JSON to ledger path."""
        tasks = [
            {"id": 1, "description": "Task 1", "status": "completed"},
            {"id": 2, "description": "Task 2", "status": "in_progress"},
        ]
        tools.update_ledger("Build feature X", tasks)
        with open(tools.ledger_path) as f:
            data = json.load(f)
        assert data["objective"] == "Build feature X"
        assert len(data["tasks"]) == 2

    def test_get_task_ledger_reads_file(self, tools):
        """get_task_ledger reads back what update_ledger wrote."""
        tasks = [{"id": 1, "description": "Task 1", "status": "pending"}]
        tools.update_ledger("Objective A", tasks)
        result = tools.get_task_ledger()
        assert result["objective"] == "Objective A"
        assert len(result["tasks"]) == 1


class TestWaitForPmActivation:
    def test_detects_pm_on(self, tools, mock_tmux):
        """_wait_for_pm_activation returns True when PM: ON is found."""
        mock_tmux.read_log_tail.return_value = (
            "robertpowers v1.0.34 | Professional Mode: ON | Status: idle\n"
        )
        result = tools._wait_for_pm_activation("tron-test", timeout=5)
        assert result is True

    def test_timeout_returns_false(self, tools, mock_tmux):
        """_wait_for_pm_activation returns False when PM: ON not found."""
        mock_tmux.read_log_tail.return_value = (
            "robertpowers v1.0.34 | Professional Mode: UNDECIDED | Status: idle\n"
        )
        result = tools._wait_for_pm_activation("tron-test", timeout=2)
        assert result is False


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
        tools._activate_pm_via_sqlite.assert_called_once()
        send_keys_calls = [call[0][1] for call in mock_tmux.send_keys.call_args_list]
        assert "/activate-professional-mode" not in send_keys_calls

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


class TestSpawnWorkerEnvVar:
    def test_claude_worker_has_tron_worker_id(self, tools, mock_tmux):
        """Claude worker command includes TRON_WORKER_ID env var."""
        tools._activate_pm_via_sqlite = MagicMock(return_value=True)
        _mock_grader_approve(tools)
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
        tools._activate_pm_via_sqlite = MagicMock(return_value=True)
        _mock_grader_approve(tools)
        tools.spawn_worker(
            worker_id="ollama-1",
            worker_type="ollama",
            repo="/tmp/repo",
            objective="Do work",
            model_name="qwen3:8b",
        )
        cmd = mock_tmux.spawn_session.call_args[0][1]
        assert cmd.startswith("TRON_WORKER_ID=ollama-1 ")


class TestKillWorker:
    def test_kill_worker_kills_session_and_updates_registry(self, tools, registry, mock_tmux):
        """kill_worker kills tmux session and marks worker completed."""
        registry.register_worker("w1", "claude-sonnet", "tron-w1", repo="/tmp")
        _mock_grader_approve(tools)
        result = tools.kill_worker("w1")
        mock_tmux.kill_session.assert_called_once_with("tron-w1")
        assert registry.get_worker("w1")["status"] == "completed"
        events = registry.get_recent_events(limit=1)
        assert events[0]["event_type"] == "worker_finished"
        assert "killed" in result.lower() or "completed" in result.lower()

    def test_kill_worker_idempotent_for_unknown(self, tools, mock_tmux):
        """kill_worker on unknown worker_id succeeds silently (idempotent)."""
        _mock_grader_approve(tools)
        result = tools.kill_worker("nonexistent")
        mock_tmux.kill_session.assert_called_once_with("tron-nonexistent")
        assert isinstance(result, str)


class TestPersistentGrader:
    """Tests for the persistent grader worker pattern."""

    def test_ensure_grader_spawns_session(self, tools, mock_tmux, tmp_path):
        """_ensure_grader spawns tron-grader session if not running."""
        mock_tmux.has_session.return_value = False
        mock_tmux.spawn_session.return_value = True
        mock_tmux.read_log_tail.return_value = "some output \u2771 "
        log_path = tmp_path / "tron-grader.log"
        log_path.write_text("")
        mock_tmux.get_log_path.return_value = str(log_path)
        tools._is_grader_alive = MagicMock(return_value=False)
        tools._grader_home = str(tmp_path / "grader_home")
        tools._deactivate_pm_via_sqlite = MagicMock(return_value=True)
        result = tools._ensure_grader()
        assert result is True
        assert tools._grader_ready is True
        mock_tmux.spawn_session.assert_called_once_with(
            "tron-grader",
            "claude --model opus --dangerously-skip-permissions",
            cwd=tools._grader_home,
        )

    def test_ensure_grader_noop_if_ready(self, tools, mock_tmux):
        """_ensure_grader is a no-op if session already running and alive."""
        tools._grader_ready = True
        tools._is_grader_alive = MagicMock(return_value=True)
        result = tools._ensure_grader()
        assert result is True
        mock_tmux.spawn_session.assert_not_called()

    def test_ensure_grader_returns_false_on_spawn_failure(self, tools, mock_tmux, tmp_path):
        """_ensure_grader returns False if tmux spawn fails."""
        mock_tmux.has_session.return_value = False
        mock_tmux.spawn_session.return_value = False
        log_path = tmp_path / "tron-grader.log"
        log_path.write_text("old stale content")
        mock_tmux.get_log_path.return_value = str(log_path)
        tools._is_grader_alive = MagicMock(return_value=False)
        result = tools._ensure_grader()
        assert result is False
        assert tools._grader_ready is False

    def test_ensure_grader_kills_zombie_and_respawns(self, tools, mock_tmux, tmp_path):
        """_ensure_grader kills zombie session and spawns fresh one."""
        tools._grader_ready = True
        tools._is_grader_alive = MagicMock(return_value=False)
        tools._grader_home = str(tmp_path / "grader_home")
        tools._deactivate_pm_via_sqlite = MagicMock(return_value=True)
        mock_tmux.has_session.return_value = True
        mock_tmux.kill_session.return_value = True
        mock_tmux.spawn_session.return_value = True
        mock_tmux.read_log_tail.return_value = "some output \u2771 "
        log_path = tmp_path / "tron-grader.log"
        log_path.write_text("old stale content")
        mock_tmux.get_log_path.return_value = str(log_path)

        result = tools._ensure_grader()
        assert result is True
        mock_tmux.kill_session.assert_called_once_with("tron-grader")
        mock_tmux.spawn_session.assert_called_once()

    def test_ensure_grader_resets_ready_flag_on_dead_process(self, tools, mock_tmux, tmp_path):
        """_ensure_grader resets _grader_ready when process is dead."""
        tools._grader_ready = True
        tools._is_grader_alive = MagicMock(return_value=False)
        mock_tmux.has_session.return_value = True
        mock_tmux.kill_session.return_value = True
        mock_tmux.spawn_session.return_value = False  # re-spawn also fails
        log_path = tmp_path / "tron-grader.log"
        log_path.write_text("")
        mock_tmux.get_log_path.return_value = str(log_path)

        result = tools._ensure_grader()
        assert result is False
        assert tools._grader_ready is False

    def test_ensure_grader_truncates_log_before_spawn(self, tools, mock_tmux, tmp_path):
        """_ensure_grader truncates stale log before spawning fresh session."""
        mock_tmux.has_session.return_value = False
        mock_tmux.spawn_session.return_value = True
        mock_tmux.read_log_tail.return_value = "some output \u2771 "
        tools._is_grader_alive = MagicMock(return_value=False)
        tools._grader_home = str(tmp_path / "grader_home")
        tools._deactivate_pm_via_sqlite = MagicMock(return_value=True)
        log_path = tmp_path / "tron-grader.log"
        log_path.write_text("stale output from previous session with \u2771 prompt")
        mock_tmux.get_log_path.return_value = str(log_path)

        # Track log size when spawn is called
        spawn_log_size = []
        def tracking_spawn(*args, **kwargs):
            spawn_log_size.append(log_path.stat().st_size)
            return True
        mock_tmux.spawn_session.side_effect = tracking_spawn

        result = tools._ensure_grader()
        assert result is True
        # Log was truncated BEFORE spawn was called
        assert spawn_log_size[0] == 0

    def test_deactivate_pm_via_sqlite(self, tools, mock_tmux, tmp_path):
        """_deactivate_pm_via_sqlite writes professional_mode='off' to DB."""
        import sqlite3

        claude_dir = tmp_path / ".claude"
        claude_dir.mkdir()

        # Create DB with sessions table
        db_path = claude_dir / "robertpowers.db"
        conn = sqlite3.connect(str(db_path))
        conn.execute(
            "CREATE TABLE sessions (terminal_session TEXT PRIMARY KEY,"
            " professional_mode TEXT, updated_at TEXT)"
        )
        conn.execute(
            "INSERT INTO sessions (terminal_session, professional_mode)"
            " VALUES ('test-uuid-234-5678-9012-123456789012', 'on')"
        )
        conn.commit()
        conn.close()

        # Create session ID file
        session_id_file = claude_dir / "robertpowers-session-12345.id"
        session_id_file.write_text("test-uuid-234-5678-9012-123456789012")

        # Mock tmux list-panes to return pane PID
        with patch("tron.orchestrator_mcp.subprocess.run") as mock_run:
            mock_run.return_value = MagicMock(
                returncode=0, stdout="12345\n", stderr=""
            )
            result = tools._deactivate_pm_via_sqlite(
                "tron-grader", _claude_dir=claude_dir
            )

        assert result is True

        # Verify DB has professional_mode='off'
        conn = sqlite3.connect(str(db_path))
        row = conn.execute(
            "SELECT professional_mode FROM sessions WHERE terminal_session=?",
            ("test-uuid-234-5678-9012-123456789012",),
        ).fetchone()
        conn.close()
        assert row[0] == "off"

    def test_ensure_grader_deactivates_pm_after_ready(self, tools, mock_tmux, tmp_path):
        """_ensure_grader calls _deactivate_pm_via_sqlite after readiness detection."""
        mock_tmux.has_session.return_value = False
        mock_tmux.spawn_session.return_value = True
        mock_tmux.read_log_tail.return_value = "some output \u2771 "
        log_path = tmp_path / "tron-grader.log"
        log_path.write_text("")
        mock_tmux.get_log_path.return_value = str(log_path)
        tools._is_grader_alive = MagicMock(return_value=False)
        tools._grader_home = str(tmp_path / "grader_home")
        tools._deactivate_pm_via_sqlite = MagicMock(return_value=True)

        result = tools._ensure_grader()
        assert result is True
        tools._deactivate_pm_via_sqlite.assert_called_once_with("tron-grader")

    def test_ensure_grader_fails_if_pm_deactivation_fails(self, tools, mock_tmux, tmp_path):
        """_ensure_grader kills session and returns False if PM deactivation fails."""
        mock_tmux.has_session.return_value = False
        mock_tmux.spawn_session.return_value = True
        mock_tmux.read_log_tail.return_value = "some output \u2771 "
        log_path = tmp_path / "tron-grader.log"
        log_path.write_text("")
        mock_tmux.get_log_path.return_value = str(log_path)
        tools._is_grader_alive = MagicMock(return_value=False)
        tools._grader_home = str(tmp_path / "grader_home")
        tools._deactivate_pm_via_sqlite = MagicMock(return_value=False)

        result = tools._ensure_grader()
        assert result is False
        mock_tmux.kill_session.assert_called_with("tron-grader")

    def test_call_grader_reads_json_from_log(self, tools, mock_tmux, tmp_path):
        """_call_grader sends prompt and reads JSON response from grader log."""
        tools._grader_ready = True
        tools._is_grader_alive = MagicMock(return_value=True)
        mock_tmux.has_session.return_value = True

        # Mock read_log_tail: first call returns baseline, subsequent calls return baseline + JSON
        baseline = "Some existing log output\n"
        json_response = '{"grade": "A", "approved": true, "feedback": "Well-specified objective"}'
        call_count = [0]
        def fake_read_log_tail(session, lines=200):
            call_count[0] += 1
            if call_count[0] <= 1:
                return baseline
            return baseline + json_response + "\n"
        mock_tmux.read_log_tail.side_effect = fake_read_log_tail

        result = tools._call_grader("system prompt", "user prompt")
        assert result["grade"] == "A"
        assert result["approved"] is True
        assert "Well-specified" in result["feedback"]

    def test_call_grader_sends_clear_after_response(self, tools, mock_tmux, tmp_path):
        """_call_grader sends /clear after getting the grader response."""
        tools._grader_ready = True
        tools._is_grader_alive = MagicMock(return_value=True)
        mock_tmux.has_session.return_value = True

        baseline = "Existing output\n"
        json_response = '{"grade": "B", "approved": true, "feedback": "OK"}'
        call_count = [0]
        def fake_read_log_tail(session, lines=200):
            call_count[0] += 1
            if call_count[0] <= 1:
                return baseline
            return baseline + json_response + "\n"
        mock_tmux.read_log_tail.side_effect = fake_read_log_tail

        calls = []
        def track_send_keys(session, text):
            calls.append(text)
            return True
        mock_tmux.send_keys.side_effect = track_send_keys

        tools._call_grader("sys", "usr")
        assert "/clear" in calls

    def test_call_grader_returns_f_on_timeout(self, tools, mock_tmux, tmp_path):
        """_call_grader returns grade F when grader times out."""
        tools._grader_ready = True
        tools._is_grader_alive = MagicMock(return_value=True)
        mock_tmux.has_session.return_value = True

        # read_log_tail always returns same baseline — no new output
        mock_tmux.read_log_tail.return_value = "Unchanged baseline\n"
        mock_tmux.send_keys.return_value = True

        # Patch time to speed up timeout
        import unittest.mock
        original_time = time.time
        call_count = [0]
        def fast_time():
            call_count[0] += 1
            if call_count[0] > 2:
                return original_time() + 200  # Jump past deadline
            return original_time()

        with unittest.mock.patch('tron.orchestrator_mcp.time') as mock_time:
            mock_time.time = fast_time
            mock_time.sleep = lambda x: None
            result = tools._call_grader("sys", "usr")

        assert result["grade"] == "F"
        assert "timed out" in result["feedback"].lower()

    def test_call_grader_fails_if_grader_not_available(self, tools, mock_tmux):
        """_call_grader returns grade F if grader session cannot start."""
        mock_tmux.has_session.return_value = False
        mock_tmux.spawn_session.return_value = False

        result = tools._call_grader("sys", "usr")
        assert result["grade"] == "F"
        assert "failed to start" in result["feedback"].lower()

    def test_call_grader_handles_unescaped_quotes_in_json(self, tools, mock_tmux, tmp_path):
        """_call_grader extracts grade from JSON with unescaped quotes in feedback."""
        tools._grader_ready = True
        tools._is_grader_alive = MagicMock(return_value=True)
        mock_tmux.has_session.return_value = True

        # Grader emits JSON with unescaped quotes in feedback field
        baseline = "Existing output\n"
        bad_json = '{"grade": "F", "approved": false, "feedback": "banned term "fallback" found multiple times"}'
        call_count = [0]
        def fake_read_log_tail(session, lines=200):
            call_count[0] += 1
            if call_count[0] <= 1:
                return baseline
            return baseline + bad_json + "\n"
        mock_tmux.read_log_tail.side_effect = fake_read_log_tail

        result = tools._call_grader("system prompt", "user prompt")
        assert result["grade"] == "F"
        assert result["approved"] is False
        assert "fallback" in result["feedback"]


class TestInlineGraderEnforcement:
    """Tests for inline grader enforcement in spawn_worker and kill_worker."""

    def test_spawn_rejected_by_grader(self, tools, mock_tmux, tmp_path):
        """spawn_worker returns error when grader rejects the objective."""
        tools._call_grader = MagicMock(return_value={
            "grade": "D", "approved": False, "feedback": "Objective too vague"
        })
        result = tools.spawn_worker(
            worker_id="w1",
            worker_type="claude-sonnet",
            repo="/tmp/repo",
            objective="Do something",
        )
        assert isinstance(result, dict)
        assert "error" in result
        assert "rejected" in result["error"].lower() or "grade D" in result["error"]
        assert "Objective too vague" in result["error"]
        # Verify spawn did NOT proceed
        mock_tmux.spawn_session.assert_not_called()

    def test_spawn_approved_by_grader(self, tools, mock_tmux):
        """spawn_worker proceeds when grader approves."""
        tools._call_grader = MagicMock(return_value={
            "grade": "A", "approved": True, "feedback": "Well-specified"
        })
        tools._activate_pm_via_sqlite = MagicMock(return_value=True)
        result = tools.spawn_worker(
            worker_id="w1",
            worker_type="claude-sonnet",
            repo="/tmp/repo",
            objective="Do something specific",
        )
        assert isinstance(result, str)
        assert "w1" in result
        mock_tmux.spawn_session.assert_called_once()

    def test_spawn_calls_grader_with_objective(self, tools, mock_tmux):
        """spawn_worker passes objective details to the grader."""
        tools._call_grader = MagicMock(return_value={
            "grade": "A", "approved": True, "feedback": "OK"
        })
        tools._activate_pm_via_sqlite = MagicMock(return_value=True)
        tools.spawn_worker(
            worker_id="w1",
            worker_type="claude-sonnet",
            repo="/tmp/repo",
            objective="Build feature X in src/foo.py",
        )
        call_args = tools._call_grader.call_args
        system_prompt = call_args[0][0]
        user_prompt = call_args[0][1]
        assert "spawn_worker" in system_prompt.lower() or "spawn" in system_prompt.lower()
        assert "Build feature X" in user_prompt
        assert "claude-sonnet" in user_prompt

    def test_kill_rejected_by_grader(self, tools, registry, mock_tmux):
        """kill_worker returns error when grader rejects."""
        registry.register_worker("w1", "claude-sonnet", "tron-w1", repo="/tmp")
        tools._call_grader = MagicMock(return_value={
            "grade": "D", "approved": False, "feedback": "Work not verified"
        })
        result = tools.kill_worker("w1", original_objective="Build X", evidence="worker said done")
        assert isinstance(result, dict)
        assert "error" in result
        assert "Work not verified" in result["error"]
        # Verify kill did NOT proceed
        mock_tmux.kill_session.assert_not_called()

    def test_kill_approved_by_grader(self, tools, registry, mock_tmux):
        """kill_worker proceeds when grader approves."""
        registry.register_worker("w1", "claude-sonnet", "tron-w1", repo="/tmp")
        tools._call_grader = MagicMock(return_value={
            "grade": "A", "approved": True, "feedback": "Verified"
        })
        result = tools.kill_worker("w1", original_objective="Build X", evidence="git diff shows changes")
        assert isinstance(result, str)
        assert "killed" in result.lower() or "completed" in result.lower()
        mock_tmux.kill_session.assert_called_once()

    def test_kill_without_evidence_skips_grader(self, tools, registry, mock_tmux):
        """kill_worker without objective/evidence skips grading (logs warning)."""
        registry.register_worker("w1", "claude-sonnet", "tron-w1", repo="/tmp")
        result = tools.kill_worker("w1")
        assert isinstance(result, str)
        assert "killed" in result.lower() or "completed" in result.lower()
        mock_tmux.kill_session.assert_called_once()

    def test_spawn_grader_failure_blocks_spawn(self, tools, mock_tmux):
        """spawn_worker returns error when grader returns F (e.g., session failed)."""
        tools._call_grader = MagicMock(return_value={
            "grade": "F", "approved": False, "feedback": "Grader session failed to start"
        })
        result = tools.spawn_worker(
            worker_id="w1",
            worker_type="claude-sonnet",
            repo="/tmp/repo",
            objective="Do something",
        )
        assert isinstance(result, dict)
        assert "error" in result
        mock_tmux.spawn_session.assert_not_called()


class TestSendToWorkerGrader:
    """Tests for grader enforcement on send_to_worker messages."""

    def test_send_approved_by_grader(self, tools, registry, mock_tmux):
        """send_to_worker delivers message when grader approves."""
        registry.register_worker("w1", "claude-sonnet", "tron-w1", repo="/tmp")
        tools._call_grader = MagicMock(return_value={
            "grade": "A", "approved": True, "feedback": "Appropriate guidance"
        })
        result = tools.send_to_worker("w1", "The design looks good, proceed to planning.")
        assert isinstance(result, str)
        assert "w1" in result
        mock_tmux.send_keys.assert_called_once()

    def test_send_rejected_by_grader(self, tools, registry, mock_tmux):
        """send_to_worker blocks message when grader rejects."""
        registry.register_worker("w1", "claude-sonnet", "tron-w1", repo="/tmp")
        tools._call_grader = MagicMock(return_value={
            "grade": "F", "approved": False, "feedback": "Tells worker to skip design docs"
        })
        result = tools.send_to_worker("w1", "No need for a design doc, just make the change.")
        assert isinstance(result, dict)
        assert "error" in result
        assert "rejected" in result["error"].lower() or "grade F" in result["error"]
        mock_tmux.send_keys.assert_not_called()

    def test_send_grader_failure_blocks_message(self, tools, registry, mock_tmux):
        """send_to_worker blocks message when grader is unavailable."""
        registry.register_worker("w1", "claude-sonnet", "tron-w1", repo="/tmp")
        tools._call_grader = MagicMock(side_effect=RuntimeError("Grader session dead"))
        with pytest.raises(RuntimeError, match="Grader session dead"):
            tools.send_to_worker("w1", "Some message")
        mock_tmux.send_keys.assert_not_called()

    def test_send_grader_prompt_includes_workflow_rules(self, tools, registry, mock_tmux):
        """send_to_worker passes workflow-specific rubric to grader."""
        registry.register_worker("w1", "claude-sonnet", "tron-w1", repo="/tmp")
        tools._call_grader = MagicMock(return_value={
            "grade": "A", "approved": True, "feedback": "OK"
        })
        tools.send_to_worker("w1", "Approach B looks right.")
        call_args = tools._call_grader.call_args
        system_prompt = call_args[0][0]
        user_prompt = call_args[0][1]
        assert "send_to_worker" in system_prompt.lower()
        assert "skip brainstorming" in system_prompt.lower()
        assert "design doc" in system_prompt.lower()
        assert "professional mode" in system_prompt.lower()
        assert "Approach B looks right" in user_prompt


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


class TestSlackTools:
    """Tests for get_operator_messages and get_outstanding_directives."""

    @pytest.fixture
    def mock_slack(self):
        """Create a mock SlackBot."""
        return MagicMock()

    @pytest.fixture
    def tools_with_slack(self, registry, mock_tmux, tmp_path, mock_slack):
        """Create OrchestratorTools with a mock SlackBot."""
        ledger_path = str(tmp_path / "task-ledger.json")
        return OrchestratorTools(registry, mock_tmux, ledger_path, slack_bot=mock_slack)

    def test_get_operator_messages_returns_messages(self, tools_with_slack, mock_slack):
        """get_operator_messages returns messages from SlackBot."""
        mock_slack.search_operator_messages.return_value = [
            {"text": "please fix the bug", "ts": "1700000001.0", "user": "U123"},
            {"text": "status update?", "ts": "1700000002.0", "user": "U123"},
            {"text": "add the feature", "ts": "1700000003.0", "user": "U123"},
        ]
        result = tools_with_slack.get_operator_messages(limit=20, hours_back=24)
        assert len(result) == 3
        assert result[0]["text"] == "please fix the bug"
        assert result[1]["ts"] == "1700000002.0"
        assert result[2]["user"] == "U123"

    def test_get_operator_messages_respects_hours_back(self, tools_with_slack, mock_slack):
        """get_operator_messages passes hours_back to search_operator_messages."""
        mock_slack.search_operator_messages.return_value = []
        hours_back = 12.0

        tools_with_slack.get_operator_messages(limit=10, hours_back=hours_back)

        mock_slack.search_operator_messages.assert_called_once_with(limit=10, hours_back=hours_back)

    def test_get_operator_messages_returns_empty_when_slack_unavailable(self, tools):
        """get_operator_messages returns [] when slack_bot is None."""
        # The default tools fixture does not pass slack_bot, so self._slack is None
        assert tools._slack is None
        result = tools.get_operator_messages(limit=20, hours_back=24)
        assert result == []


class TestDirectiveLifecycle:
    """Tests for directive submission, retrieval, and status updates."""

    @pytest.fixture
    def mock_slack(self):
        """Create a mock SlackBot."""
        slack = MagicMock()
        slack.post_message.return_value = "1700000099.0"
        return slack

    @pytest.fixture
    def tools_with_slack(self, registry, mock_tmux, tmp_path, mock_slack, db_conn):
        """Create OrchestratorTools with a mock SlackBot and db_conn."""
        ledger_path = str(tmp_path / "task-ledger.json")
        return OrchestratorTools(registry, mock_tmux, ledger_path, slack_bot=mock_slack, db_conn=db_conn)

    def test_submit_directive_inserts_row(self, tools_with_slack, db_conn):
        """submit_directive inserts a row into directives table."""
        result = tools_with_slack.submit_directive(
            source_ts="1700000001.0",
            source_text="please fix the login bug",
            interpretation="Fix the authentication bug in the login flow",
        )
        assert "id" in result
        assert result["status"] == "pending_confirmation"
        row = db_conn.execute(
            "SELECT * FROM directives WHERE id=?", (result["id"],)
        ).fetchone()
        assert row is not None

    def test_submit_directive_posts_to_slack(self, tools_with_slack, mock_slack):
        """submit_directive posts confirmation request to Slack."""
        tools_with_slack.submit_directive(
            source_ts="1700000001.0",
            source_text="fix the bug",
            interpretation="Fix the login bug",
        )
        mock_slack.post_message.assert_called_once()
        msg = mock_slack.post_message.call_args[0][0]
        assert "Fix the login bug" in msg
        assert "fix the bug" in msg

    def test_submit_directive_no_slack(self, tools, db_conn):
        """submit_directive succeeds without Slack configured."""
        result = tools.submit_directive(
            source_ts="1700000001.0",
            source_text="fix the bug",
            interpretation="Fix the login bug",
        )
        assert "id" in result
        assert result["status"] == "pending_confirmation"

    def test_get_directives_no_filter(self, tools_with_slack, db_conn):
        """get_directives returns all directives when no status filter."""
        tools_with_slack.submit_directive("ts1", "msg1", "interp1")
        tools_with_slack.submit_directive("ts2", "msg2", "interp2")
        result = tools_with_slack.get_directives()
        assert len(result) == 2

    def test_get_directives_filters_by_status(self, tools_with_slack, db_conn):
        """get_directives filters by status."""
        tools_with_slack.submit_directive("ts1", "msg1", "interp1")
        d2 = tools_with_slack.submit_directive("ts2", "msg2", "interp2")
        # Manually confirm one directive
        db_conn.execute(
            "UPDATE directives SET status='confirmed' WHERE id=?", (d2["id"],)
        )
        db_conn.commit()
        confirmed = tools_with_slack.get_directives(status="confirmed")
        assert len(confirmed) == 1
        assert confirmed[0]["interpretation"] == "interp2"
        pending = tools_with_slack.get_directives(status="pending_confirmation")
        assert len(pending) == 1

    def test_update_directive_status_valid(self, tools_with_slack, db_conn):
        """update_directive_status updates status and updated_at."""
        d = tools_with_slack.submit_directive("ts1", "msg1", "interp1")
        tools_with_slack.update_directive_status(d["id"], "confirmed")
        row = db_conn.execute(
            "SELECT status FROM directives WHERE id=?", (d["id"],)
        ).fetchone()
        assert row[0] == "confirmed"

    def test_update_directive_status_invalid_id(self, tools_with_slack):
        """update_directive_status raises ValueError for nonexistent ID."""
        with pytest.raises(ValueError, match="not found"):
            tools_with_slack.update_directive_status(9999, "confirmed")

    def test_update_directive_status_invalid_status(self, tools_with_slack):
        """update_directive_status raises ValueError for invalid status."""
        d = tools_with_slack.submit_directive("ts1", "msg1", "interp1")
        with pytest.raises(ValueError, match="Invalid status"):
            tools_with_slack.update_directive_status(d["id"], "banana")


class TestDebugSlackConnection:
    """Tests for debug_slack_connection diagnostic tool."""

    @pytest.fixture
    def mock_slack(self):
        return MagicMock()

    @pytest.fixture
    def tools_with_slack(self, registry, mock_tmux, tmp_path, mock_slack, db_conn):
        ledger_path = str(tmp_path / "task-ledger.json")
        return OrchestratorTools(registry, mock_tmux, ledger_path, slack_bot=mock_slack, db_conn=db_conn)

    def test_debug_slack_returns_diagnostics(self, tools_with_slack, mock_slack):
        """debug_slack_connection returns diagnostic dict with message counts."""
        mock_slack.is_reachable.return_value = True
        mock_slack._client.conversations_history.return_value = {
            "messages": [
                {"text": "hello", "ts": "1.0", "user": "U123"},
                {"text": "bot msg", "ts": "2.0", "bot_id": "B456"},
                {"text": "another", "ts": "3.0", "user": "U789"},
            ]
        }
        result = tools_with_slack.debug_slack_connection()
        assert result["reachable"] is True
        assert result["total_messages"] == 3
        assert result["user_messages"] == 2
        assert result["bot_messages"] == 1

    def test_debug_slack_no_slack(self, tools):
        """debug_slack_connection returns error when Slack not configured."""
        result = tools.debug_slack_connection()
        assert result["reachable"] is False
        assert "not configured" in result.get("error", "").lower()

    def test_debug_slack_includes_search_diagnostics(self, tools_with_slack, mock_slack):
        """debug_slack_connection includes search API diagnostics when user_client available."""
        mock_slack.is_reachable.return_value = True
        mock_slack._client.conversations_history.return_value = {"messages": []}
        mock_slack._user_client = MagicMock()
        mock_slack._operator_user_id = "U0ROBERT"
        mock_slack._user_client.search_messages.return_value = {
            "messages": {"matches": [{"text": "a"}, {"text": "b"}]}
        }
        result = tools_with_slack.debug_slack_connection()
        assert result["search_api_available"] is True
        assert result["search_messages_count"] == 2
        assert result["search_operator_user_id"] == "U0ROBERT"

    def test_debug_slack_no_user_token_search(self, tools_with_slack, mock_slack):
        """debug_slack_connection reports search unavailable without user_client."""
        mock_slack.is_reachable.return_value = True
        mock_slack._client.conversations_history.return_value = {"messages": []}
        mock_slack._user_client = None
        mock_slack._operator_user_id = ""
        result = tools_with_slack.debug_slack_connection()
        assert result["search_api_available"] is False


class TestSearchOperatorMessages:
    """Tests for search.messages-based operator message retrieval."""

    @pytest.fixture
    def mock_slack_with_search(self):
        """Create a mock SlackBot with user_client for search."""
        slack = MagicMock()
        slack._user_client = MagicMock()
        slack._operator_user_id = "U0TESTROBERT"
        slack._channel_id = "C0TESTCHANNEL"
        slack.search_operator_messages = SlackBot.search_operator_messages.__get__(slack, type(slack))
        return slack

    @pytest.fixture
    def mock_slack_no_search(self):
        """Create a mock SlackBot without user_client (missing config)."""
        slack = MagicMock()
        slack._user_client = None
        slack._operator_user_id = ""
        slack._channel_id = "C0TESTCHANNEL"
        slack.search_operator_messages = SlackBot.search_operator_messages.__get__(slack, type(slack))
        return slack

    def test_search_operator_messages_returns_messages(self, mock_slack_with_search):
        """search_operator_messages returns normalized message dicts."""
        now = time.time()
        mock_slack_with_search._user_client.search_messages.return_value = {
            "messages": {
                "matches": [
                    {"text": "fix the login bug", "ts": str(now - 100), "user": "U0TESTROBERT"},
                    {"text": "deploy to prod", "ts": str(now - 200), "user": "U0TESTROBERT"},
                ]
            }
        }
        result = mock_slack_with_search.search_operator_messages(limit=20, hours_back=24)
        assert len(result) == 2
        assert result[0]["text"] == "fix the login bug"
        assert result[1]["text"] == "deploy to prod"
        assert all("text" in m and "ts" in m and "user" in m for m in result)

    def test_search_operator_messages_filters_by_hours_back(self, mock_slack_with_search):
        """search_operator_messages filters out messages older than hours_back."""
        now = time.time()
        mock_slack_with_search._user_client.search_messages.return_value = {
            "messages": {
                "matches": [
                    {"text": "recent", "ts": str(now - 100), "user": "U0TESTROBERT"},
                    {"text": "old", "ts": str(now - 200000), "user": "U0TESTROBERT"},
                ]
            }
        }
        result = mock_slack_with_search.search_operator_messages(limit=20, hours_back=24)
        assert len(result) == 1
        assert result[0]["text"] == "recent"

    def test_search_operator_messages_raises_without_user_token(self, mock_slack_no_search):
        """search_operator_messages raises RuntimeError without user token."""
        with pytest.raises(RuntimeError, match="requires user_token and operator_user_id"):
            mock_slack_no_search.search_operator_messages(limit=20, hours_back=24)

    def test_get_operator_messages_uses_search(self, registry, mock_tmux, tmp_path, db_conn):
        """OrchestratorTools.get_operator_messages calls search_operator_messages."""
        mock_slack = MagicMock()
        mock_slack.search_operator_messages.return_value = [
            {"text": "hello", "ts": "1.0", "user": "U123"}
        ]
        ledger_path = str(tmp_path / "task-ledger.json")
        tools = OrchestratorTools(registry, mock_tmux, ledger_path, slack_bot=mock_slack, db_conn=db_conn)
        result = tools.get_operator_messages(limit=20, hours_back=24)
        assert len(result) == 1
        mock_slack.search_operator_messages.assert_called_once_with(limit=20, hours_back=24)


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


class TestLoadAvatarSkill:
    """Tests for _load_avatar_skill function."""

    def test_load_avatar_skill_raises_on_missing_file(self):
        """_load_avatar_skill raises FileNotFoundError when avatar_skill.md is missing."""
        with patch("tron.orchestrator_mcp.Path") as mock_path_cls:
            fake_path = MagicMock()
            fake_path.read_text.side_effect = FileNotFoundError("No such file")
            mock_path_cls.return_value.__truediv__ = lambda self, other: fake_path
            # _load_avatar_skill uses Path(__file__).parents[1] / "brain" / "avatar_skill.md"
            mock_path_cls.return_value.parents.__getitem__ = lambda self, idx: fake_path
            fake_path.__truediv__ = lambda self, other: fake_path
            with pytest.raises(FileNotFoundError):
                _load_avatar_skill()


class TestBrainContactTracking:
    def test_get_worker_log_writes_contact_file(self, tools, registry, mock_tmux, tmp_path):
        """get_worker_log writes a .brain_contact file."""
        registry.register_worker("w1", "claude-sonnet", "tron-w1", repo="/tmp/repo")
        mock_tmux.log_dir = str(tmp_path)
        mock_tmux.capture_pane.return_value = "some output"
        tools.get_worker_log("w1")
        contact_file = tmp_path / "tron-w1.brain_contact"
        assert contact_file.exists()
        ts = float(contact_file.read_text().strip())
        assert ts > 0

    def test_get_worker_status_writes_contact_file(self, tools, registry, mock_tmux, tmp_path):
        """get_worker_status writes a .brain_contact file for specific worker."""
        registry.register_worker("w1", "claude-sonnet", "tron-w1", repo="/tmp/repo")
        mock_tmux.log_dir = str(tmp_path)
        mock_tmux.has_session.return_value = True
        tools.get_worker_status("w1")
        contact_file = tmp_path / "tron-w1.brain_contact"
        assert contact_file.exists()

    def test_send_to_worker_writes_contact_file(self, tools, registry, mock_tmux, tmp_path):
        """send_to_worker writes a .brain_contact file."""
        registry.register_worker("w1", "claude-sonnet", "tron-w1", repo="/tmp/repo")
        mock_tmux.log_dir = str(tmp_path)
        mock_tmux.has_session.return_value = True
        _mock_grader_approve(tools)
        tools.send_to_worker("w1", "proceed with execution")
        contact_file = tmp_path / "tron-w1.brain_contact"
        assert contact_file.exists()
