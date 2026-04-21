# tests/test_tmux_manager.py
import os
import subprocess

import pytest
from unittest.mock import patch, MagicMock
from tron.tmux_manager import TmuxManager


class TestTmuxManager:
    def test_init(self):
        mgr = TmuxManager(log_dir="/tmp/tron-logs")
        assert mgr.log_dir == "/tmp/tron-logs"

    @patch("tron.tmux_manager.subprocess.run")
    def test_has_session_true(self, mock_run):
        mock_run.return_value = MagicMock(returncode=0)
        mgr = TmuxManager(log_dir="/tmp/tron-logs")
        assert mgr.has_session("test") is True
        mock_run.assert_called_once_with(
            ["tmux", "has-session", "-t", "test"], capture_output=True
        )

    @patch("tron.tmux_manager.subprocess.run")
    def test_has_session_false(self, mock_run):
        mock_run.return_value = MagicMock(returncode=1)
        mgr = TmuxManager(log_dir="/tmp/tron-logs")
        assert mgr.has_session("test") is False

    @patch("tron.tmux_manager.subprocess.run")
    def test_spawn_session(self, mock_run):
        mock_run.return_value = MagicMock(returncode=0)
        mgr = TmuxManager(log_dir="/tmp/tron-logs")
        mgr.spawn_session("worker-1", "echo hello", cwd="/tmp")
        calls = mock_run.call_args_list
        assert len(calls) == 2  # new-session + pipe-pane
        assert "worker-1" in calls[0].args[0]

    @patch("tron.tmux_manager.subprocess.run")
    def test_kill_session(self, mock_run):
        mock_run.return_value = MagicMock(returncode=0)
        mgr = TmuxManager(log_dir="/tmp/tron-logs")
        mgr.kill_session("worker-1")
        mock_run.assert_called_once_with(
            ["tmux", "kill-session", "-t", "worker-1"], capture_output=True
        )

    @patch("tron.tmux_manager.subprocess.run")
    def test_send_keys(self, mock_run):
        mock_run.return_value = MagicMock(returncode=0)
        mgr = TmuxManager(log_dir="/tmp/tron-logs")
        mgr.send_keys("worker-1", "hello world")
        calls = mock_run.call_args_list
        assert len(calls) == 2  # send-keys text + send-keys Enter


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


@pytest.fixture
def tmux(tmp_path):
    """Create a TmuxManager with a temp log directory."""
    return TmuxManager(log_dir=str(tmp_path))


class TestReadLogTailAnsiStripping:
    def test_strips_ansi_color_codes(self, tmux):
        """ANSI CSI color codes are removed from output."""
        log_path = tmux.get_log_path("test-session")
        with open(log_path, "w") as f:
            f.write("\x1b[32mProfessional Mode: ON\x1b[0m\n")
        result = tmux.read_log_tail("test-session", lines=5)
        assert "Professional Mode: ON" in result
        assert "\x1b" not in result

    def test_strips_carriage_returns(self, tmux):
        """Carriage returns from tmux pipe-pane are removed."""
        log_path = tmux.get_log_path("test-session")
        with open(log_path, "w") as f:
            f.write("line one\r\nline two\r\n")
        result = tmux.read_log_tail("test-session", lines=5)
        assert "\r" not in result
        assert "line one" in result
        assert "line two" in result

    def test_preserves_clean_text(self, tmux):
        """Clean text without ANSI codes passes through unchanged."""
        log_path = tmux.get_log_path("test-session")
        with open(log_path, "w") as f:
            f.write("robertpowers v1.0.34 | Professional Mode: ON | Status: idle\n")
        result = tmux.read_log_tail("test-session", lines=5)
        assert result == "robertpowers v1.0.34 | Professional Mode: ON | Status: idle\n"

    def test_strips_spinner_lines(self, tmux):
        """Spinner animation frames (e.g. Gallivanting...) are removed from output."""
        log_path = tmux.get_log_path("test-session")
        with open(log_path, "w") as f:
            f.write(
                "\u2736Gallivanting\u2026\n"
                "\u00b7Gallivanting\u2026\n"
                "\u2733Gallivanting\u2026\n"
                "Thinking\u2026\n"
                "  Reasoning\u2026\n"
                "Real output: edited src/main.py\n"
                "\u2722Gallivanting\u2026\n"
                "Task complete. 3 files changed.\n"
            )
        result = tmux.read_log_tail("test-session", lines=20)
        assert "Gallivanting" not in result
        assert "Thinking\u2026" not in result
        assert "Reasoning" not in result
        assert "Real output: edited src/main.py" in result
        assert "Task complete. 3 files changed." in result
