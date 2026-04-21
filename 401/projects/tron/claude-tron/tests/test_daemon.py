# tests/test_daemon.py
"""Tests for TronDaemon worker completion detection."""

import os
import sqlite3
import subprocess
import time

import pytest
from unittest.mock import MagicMock, patch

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
    def test_done_marker_notifies_brain_idle(self, daemon):
        """Worker with .done marker triggers idle notification, NOT completion."""
        worker = {"id": "w1", "tmux_session": "tron-w1"}
        daemon.registry.get_running_workers.return_value = [worker]
        marker = os.path.join(daemon.tmux.log_dir, "tron-w1.done")
        with open(marker, "w") as f:
            f.write("2026-03-01T00:00:00Z")
        daemon.check_workers()
        # Brain should be notified with "went idle", not "completed"
        daemon.brain.send_message.assert_called_once()
        msg = daemon.brain.send_message.call_args[0][0]
        assert "went idle" in msg
        assert "kill_worker" in msg
        # Marker should be cleaned up
        assert not os.path.exists(marker)

    def test_done_marker_does_not_kill_session(self, daemon):
        """Worker idle via .done marker does NOT kill tmux session."""
        worker = {"id": "w1", "tmux_session": "tron-w1"}
        daemon.registry.get_running_workers.return_value = [worker]
        marker = os.path.join(daemon.tmux.log_dir, "tron-w1.done")
        with open(marker, "w") as f:
            f.write("2026-03-01T00:00:00Z")
        daemon.check_workers()
        daemon.tmux.kill_session.assert_not_called()

    def test_done_marker_does_not_update_registry(self, daemon):
        """Worker idle via .done marker does NOT change registry status."""
        worker = {"id": "w1", "tmux_session": "tron-w1"}
        daemon.registry.get_running_workers.return_value = [worker]
        marker = os.path.join(daemon.tmux.log_dir, "tron-w1.done")
        with open(marker, "w") as f:
            f.write("2026-03-01T00:00:00Z")
        daemon.check_workers()
        daemon.registry.update_worker_status.assert_not_called()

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
        daemon.tmux.capture_pane.return_value = "Running..."
        daemon.check_workers()
        daemon.registry.update_worker_status.assert_not_called()


class TestDetailLogCapturePane:
    def test_detail_uses_capture_pane(self, daemon):
        """Detail command uses capture_pane when session is alive."""
        worker = {"id": "w1", "tmux_session": "tron-w1", "status": "running"}
        daemon.registry.get_worker.return_value = worker
        daemon.tmux.capture_pane.return_value = "Clean output\n"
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


def _setup_robertpowers_db(claude_dir, pane_pid, session_id, workflow_stage):
    """Helper: create robertpowers.db with a session entry."""
    db_path = claude_dir / "robertpowers.db"
    conn = sqlite3.connect(str(db_path))
    conn.execute(
        "CREATE TABLE IF NOT EXISTS sessions (terminal_session TEXT PRIMARY KEY, "
        "workflow_stage TEXT, professional_mode TEXT, updated_at TEXT)"
    )
    conn.execute(
        "INSERT INTO sessions (terminal_session, workflow_stage) VALUES (?, ?)",
        (session_id, workflow_stage),
    )
    conn.commit()
    conn.close()
    # Write session ID file
    (claude_dir / f"robertpowers-session-{pane_pid}.id").write_text(session_id)


class TestGetWorkerWorkflowStage:
    def test_returns_stage_from_db(self, daemon, tmp_path):
        """Returns workflow_stage when pane PID, session file, and DB all exist."""
        claude_dir = tmp_path / ".claude"
        claude_dir.mkdir()
        session_id = "abcdef01-2345-6789-abcd-ef0123456789"
        _setup_robertpowers_db(claude_dir, "12345", session_id, "executing")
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
        # Create DB without this session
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

        claude_dir = tmp_path / ".claude"
        claude_dir.mkdir()
        session_id = "abcdef01-2345-6789-abcd-ef0123456789"
        _setup_robertpowers_db(claude_dir, "12345", session_id, "executing")

        daemon._claude_dir = claude_dir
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
        _setup_robertpowers_db(claude_dir, "12345", session_id, "executing")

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
        _setup_robertpowers_db(claude_dir, "12345", session_id, "brainstorming")

        daemon._claude_dir = claude_dir
        daemon.brain.send_message.return_value = True
        daemon.check_workers()

        # First call sends check-in
        assert daemon.brain.send_message.call_count == 1

        # Second call should NOT send because _last_checkin_sent was updated
        daemon.brain.send_message.reset_mock()
        daemon.check_workers()
        daemon.brain.send_message.assert_not_called()

    def test_execution_complete_uses_normal_checkin(self, daemon, tmp_path):
        """Worker at execution_complete gets normal check-in, not 'Investigating' spam."""
        worker = {
            "id": "w1", "tmux_session": "tron-w1",
            "spawned_at": "2026-03-08 00:00:00",
        }
        daemon.registry.get_running_workers.return_value = [worker]
        daemon.tmux.has_session.return_value = True
        daemon.tmux.capture_pane.return_value = "Plan complete."
        daemon.tmux.list_pane_pid.return_value = "12345"

        claude_dir = tmp_path / ".claude"
        claude_dir.mkdir()
        session_id = "abcdef01-2345-6789-abcd-ef0123456789"
        _setup_robertpowers_db(claude_dir, "12345", session_id, "execution_complete")

        daemon._claude_dir = claude_dir
        daemon.brain.send_message.return_value = True
        daemon.check_workers()

        # Should send check-in to brain, NOT "Investigating" to Slack
        daemon.brain.send_message.assert_called_once()
        msg = daemon.brain.send_message.call_args[0][0]
        assert "[CHECK-IN]" in msg
        assert "execution_complete" in msg
        assert "Investigating" not in msg

    def test_execution_complete_respects_cadence(self, daemon, tmp_path):
        """execution_complete check-in is not sent again within cadence window."""
        worker = {
            "id": "w1", "tmux_session": "tron-w1",
            "spawned_at": "2026-03-08 00:00:00",
        }
        daemon.registry.get_running_workers.return_value = [worker]
        daemon.tmux.has_session.return_value = True
        daemon.tmux.capture_pane.return_value = "Plan complete."
        daemon.tmux.list_pane_pid.return_value = "12345"

        claude_dir = tmp_path / ".claude"
        claude_dir.mkdir()
        session_id = "abcdef01-2345-6789-abcd-ef0123456789"
        _setup_robertpowers_db(claude_dir, "12345", session_id, "execution_complete")

        daemon._claude_dir = claude_dir
        daemon.brain.send_message.return_value = True

        # First call sends check-in
        daemon.check_workers()
        assert daemon.brain.send_message.call_count == 1

        # Second call should NOT send — cadence not elapsed
        daemon.brain.send_message.reset_mock()
        daemon.check_workers()
        daemon.brain.send_message.assert_not_called()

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


class TestDirectiveConfirmation:
    def test_confirmed_directive_uses_operator_name(self, daemon):
        """Directive confirmation message uses operator_name from config, not hardcoded 'Robert'."""
        daemon.config["operator_name"] = "Alice"
        # Set up an in-memory DB with a pending_confirmation directive
        conn = sqlite3.connect(":memory:")
        conn.execute(
            "CREATE TABLE directives (id INTEGER PRIMARY KEY, interpretation TEXT, "
            "status TEXT, created_at TEXT, updated_at TEXT)"
        )
        conn.execute(
            "INSERT INTO directives (interpretation, status, created_at) "
            "VALUES ('deploy to staging', 'pending_confirmation', datetime('now'))"
        )
        conn.commit()
        daemon._db = conn
        result = daemon._handle_directive_confirmation("yes")
        assert result is True
        # Brain message should contain "Alice", not "Robert"
        daemon.brain.send_message.assert_called_once()
        msg = daemon.brain.send_message.call_args[0][0]
        assert "Alice" in msg
        assert "Robert" not in msg
        conn.close()


class TestHeartbeatWorkerListing:
    def test_post_heartbeat_passes_worker_details(self, daemon):
        """post_heartbeat builds worker detail list from registry + workflow stage."""
        daemon.registry.get_running_workers.return_value = [
            {"id": "w-1", "tmux_session": "tron-w-1", "description": "Fix auth bug"},
        ]
        daemon._last_heartbeat = 0
        with patch.object(daemon, '_get_worker_workflow_stage', return_value='executing'):
            daemon.post_heartbeat()
        msg = daemon.slack.post_message.call_args[0][0]
        assert "w-1" in msg
        assert "executing" in msg
        assert "Fix auth bug" in msg

    def test_post_heartbeat_no_workers_shows_default(self, daemon):
        """post_heartbeat shows default message when no workers running."""
        daemon.registry.get_running_workers.return_value = []
        daemon._last_heartbeat = 0
        daemon.post_heartbeat()
        msg = daemon.slack.post_message.call_args[0][0]
        assert "No active workers" in msg

    def test_post_heartbeat_includes_worker_description(self, daemon):
        """post_heartbeat reads description directly from worker row."""
        daemon.registry.get_running_workers.return_value = [
            {"id": "w-1", "tmux_session": "tron-w-1", "description": "Fix the bug"},
        ]
        daemon._last_heartbeat = 0
        with patch.object(daemon, '_get_worker_workflow_stage', return_value='brainstorming'):
            daemon.post_heartbeat()
        msg = daemon.slack.post_message.call_args[0][0]
        assert "Fix the bug" in msg
