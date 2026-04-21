# Claude-Tron Phase 1-3 Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use robertpowers:executing-plans to implement this plan task-by-task.

**Goal:** Build the claude-tron daemon with Slack bot, tmux worker management, SQLite state persistence, and brain integration — phases 1-3 of the design.

**Architecture:** Python daemon (main loop polling Slack + monitoring workers/brain) with Socket Mode for slash commands, SQLite for state, tmux for process management, and file-based brain communication.

**Tech Stack:** Python 3.11+, slack-sdk, slack-bolt, sqlite3 (stdlib), subprocess (tmux), pytest

---

## Task 1: Project Scaffolding

**Files:**
- Create: `src/tron/__init__.py`
- Create: `src/tron/main.py` (placeholder)
- Create: `tests/__init__.py`
- Create: `pyproject.toml`
- Create: `Makefile`
- Create: `.env.example`
- Create: `.gitignore`
- Create: `config/tron.json`

No tests required: pure project configuration.

**Step 1: Create pyproject.toml**

```python
# pyproject.toml
[project]
name = "claude-tron"
version = "0.1.0"
description = "AI orchestrator that manages Claude Code workers via Slack"
requires-python = ">=3.11"
dependencies = [
    "slack-sdk>=3.30.0",
    "slack-bolt>=1.18.0",
]

[project.optional-dependencies]
dev = [
    "pytest>=8.0.0",
    "pytest-mock>=3.14.0",
]

[build-system]
requires = ["setuptools>=75.0"]
build-backend = "setuptools.build_meta"

[tool.setuptools.packages.find]
where = ["src"]

[tool.pytest.ini_options]
testpaths = ["tests"]
pythonpath = ["src"]
```

**Step 2: Create Makefile**

```makefile
.PHONY: test run install

install:
	pip install -e ".[dev]"

test:
	python -m pytest tests/ -v

run:
	@set -a && . ./.env && set +a && python -m tron.main
```

**Step 3: Create .env.example**

```
# Claude-Tron Environment Configuration
# Copy to .env and fill in values: cp .env.example .env

# Slack [REQUIRED]
SLACK_BOT_TOKEN=xoxb-your-slack-bot-token
SLACK_APP_TOKEN=xapp-your-slack-app-token
SLACK_CHANNEL_ID=C0123456789

# Database
DB_PATH=data/db/tron.db

# Daemon
POLL_INTERVAL_SECONDS=15
HEARTBEAT_INTERVAL_SECONDS=900
```

**Step 4: Create .gitignore**

```
__pycache__/
*.pyc
.env
data/db/*.db
data/db/*.db-shm
data/db/*.db-wal
*.egg-info/
dist/
build/
.pytest_cache/
.venv/
/tmp/tron-*
.tmp.driveupload
.tmp.drivedownload
```

**Step 5: Create config/tron.json**

```json
{
  "poll_interval_seconds": 15,
  "heartbeat_interval_seconds": 900,
  "worker_stale_threshold_seconds": 300,
  "brain_heartbeat_timeout_seconds": 60,
  "max_worker_retries": 3,
  "machines": [
    {"name": "laptop", "url": "http://localhost:11434", "model": "qwen3-coder-next:q2_k", "max_workers": 1}
  ],
  "tmp_dir": "/tmp/tron",
  "log_dir": "/tmp/tron-logs"
}
```

**Step 6: Create package init files and main placeholder**

```python
# src/tron/__init__.py
"""Claude-Tron: AI orchestrator for Claude Code workers."""
```

```python
# src/tron/main.py
"""Main entry point for the Tron daemon."""


def main():
    print("Claude-Tron daemon starting...")


if __name__ == "__main__":
    main()
```

```python
# tests/__init__.py
```

**Step 7: Create data directory**

```bash
mkdir -p data/db
```

**Step 8: Stage all files**

```bash
git add pyproject.toml Makefile .env.example .gitignore config/tron.json src/tron/__init__.py src/tron/main.py tests/__init__.py
```

---

## Task 2: Config Module

**Files:**
- Create: `src/tron/config.py`
- Create: `tests/test_config.py`

**Step 1: Write test for config loading**

```python
# tests/test_config.py
import json
import os
import pytest
from tron.config import load_config


class TestLoadConfig:
    def test_loads_json_config(self, tmp_path):
        config_file = tmp_path / "tron.json"
        config_file.write_text(json.dumps({
            "poll_interval_seconds": 10,
            "machines": [{"name": "test", "url": "http://localhost:11434"}],
        }))
        cfg = load_config(str(config_file))
        assert cfg["poll_interval_seconds"] == 10
        assert cfg["machines"][0]["name"] == "test"

    def test_env_overrides_json(self, tmp_path, monkeypatch):
        config_file = tmp_path / "tron.json"
        config_file.write_text(json.dumps({"poll_interval_seconds": 10}))
        monkeypatch.setenv("POLL_INTERVAL_SECONDS", "5")
        cfg = load_config(str(config_file))
        assert cfg["poll_interval_seconds"] == 5

    def test_missing_config_uses_defaults(self):
        cfg = load_config("/nonexistent/path.json")
        assert "poll_interval_seconds" in cfg
        assert "tmp_dir" in cfg

    def test_required_env_vars(self, tmp_path, monkeypatch):
        config_file = tmp_path / "tron.json"
        config_file.write_text("{}")
        monkeypatch.setenv("SLACK_BOT_TOKEN", "xoxb-test")
        monkeypatch.setenv("SLACK_APP_TOKEN", "xapp-test")
        monkeypatch.setenv("SLACK_CHANNEL_ID", "C123")
        cfg = load_config(str(config_file))
        assert cfg["slack_bot_token"] == "xoxb-test"
        assert cfg["slack_app_token"] == "xapp-test"
        assert cfg["slack_channel_id"] == "C123"
```

**Step 2: Run test to verify failure**

```bash
python -m pytest tests/test_config.py -v
```

Expected: FAIL — `ModuleNotFoundError: No module named 'tron.config'`

**Step 3: Implement config module**

```python
# src/tron/config.py
"""Configuration loader for Tron daemon."""

from __future__ import annotations

import json
import logging
import os

logger = logging.getLogger("tron.config")

DEFAULTS = {
    "poll_interval_seconds": 15,
    "heartbeat_interval_seconds": 900,
    "worker_stale_threshold_seconds": 300,
    "brain_heartbeat_timeout_seconds": 60,
    "max_worker_retries": 3,
    "machines": [],
    "tmp_dir": "/tmp/tron",
    "log_dir": "/tmp/tron-logs",
    "db_path": "data/db/tron.db",
}

# Env vars that override JSON config (env name -> config key, type)
ENV_OVERRIDES = {
    "POLL_INTERVAL_SECONDS": ("poll_interval_seconds", int),
    "HEARTBEAT_INTERVAL_SECONDS": ("heartbeat_interval_seconds", int),
    "DB_PATH": ("db_path", str),
}

# Env vars loaded directly into config (not in JSON)
ENV_DIRECT = {
    "SLACK_BOT_TOKEN": "slack_bot_token",
    "SLACK_APP_TOKEN": "slack_app_token",
    "SLACK_CHANNEL_ID": "slack_channel_id",
}


def load_config(config_path: str = "config/tron.json") -> dict:
    """Load config from JSON file, apply env overrides, add env-only vars."""
    cfg = dict(DEFAULTS)

    # Load JSON if it exists
    try:
        with open(config_path) as f:
            file_cfg = json.load(f)
        cfg.update(file_cfg)
    except (FileNotFoundError, json.JSONDecodeError) as e:
        logger.warning(f"Config file not loaded: {e}. Using defaults.")

    # Apply env overrides
    for env_name, (cfg_key, cast) in ENV_OVERRIDES.items():
        val = os.environ.get(env_name)
        if val is not None:
            cfg[cfg_key] = cast(val)

    # Load env-only vars
    for env_name, cfg_key in ENV_DIRECT.items():
        val = os.environ.get(env_name, "")
        cfg[cfg_key] = val

    return cfg
```

**Step 4: Run tests**

```bash
python -m pytest tests/test_config.py -v
```

Expected: All 4 tests pass.

**Step 5: Stage changes**

```bash
git add src/tron/config.py tests/test_config.py
```

---

## Task 3: SlackBot Class

**Files:**
- Create: `src/tron/slack_interface.py`
- Create: `tests/test_slack_interface.py`

**Step 1: Write tests for SlackBot**

```python
# tests/test_slack_interface.py
import logging
import pytest
from unittest.mock import MagicMock, patch

from tron.slack_interface import SlackBot


class TestSlackBot:
    @patch("tron.slack_interface.WebClient")
    def test_post_message_returns_ts(self, mock_client_cls):
        mock_client = MagicMock()
        mock_client.chat_postMessage.return_value = {"ts": "123.456"}
        mock_client_cls.return_value = mock_client
        bot = SlackBot(token="xoxb-test", channel_id="C123")
        result = bot.post_message("Hello")
        assert result == "123.456"
        mock_client.chat_postMessage.assert_called_once_with(
            channel="C123", text="[TRON] Hello", thread_ts=None,
        )

    @patch("tron.slack_interface.WebClient")
    def test_post_message_queues_on_failure(self, mock_client_cls, caplog):
        mock_client = MagicMock()
        mock_client.chat_postMessage.side_effect = Exception("connection refused")
        mock_client_cls.return_value = mock_client
        bot = SlackBot(token="xoxb-test", channel_id="C123")
        with caplog.at_level(logging.WARNING, logger="tron.slack"):
            result = bot.post_message("Hello")
        assert result is None
        assert len(bot._notification_queue) == 1

    @patch("tron.slack_interface.WebClient")
    def test_flush_queue_retries(self, mock_client_cls):
        mock_client = MagicMock()
        mock_client_cls.return_value = mock_client
        bot = SlackBot(token="xoxb-test", channel_id="C123")
        bot._notification_queue = ["[TRON] queued"]
        bot.flush_queue()
        mock_client.chat_postMessage.assert_called_once_with(
            channel="C123", text="[TRON] queued"
        )
        assert len(bot._notification_queue) == 0

    @patch("tron.slack_interface.WebClient")
    def test_is_reachable_true(self, mock_client_cls):
        mock_client = MagicMock()
        mock_client_cls.return_value = mock_client
        bot = SlackBot(token="xoxb-test", channel_id="C123")
        assert bot.is_reachable() is True

    @patch("tron.slack_interface.WebClient")
    def test_is_reachable_false(self, mock_client_cls):
        mock_client = MagicMock()
        mock_client.auth_test.side_effect = Exception("auth failed")
        mock_client_cls.return_value = mock_client
        bot = SlackBot(token="xoxb-test", channel_id="C123")
        assert bot.is_reachable() is False

    @patch("tron.slack_interface.WebClient")
    def test_get_recent_messages(self, mock_client_cls):
        mock_client = MagicMock()
        mock_client.conversations_history.return_value = {
            "messages": [
                {"text": "hello", "ts": "1.0", "user": "U123"},
                {"text": "bot msg", "ts": "2.0", "bot_id": "B123"},
            ]
        }
        mock_client_cls.return_value = mock_client
        bot = SlackBot(token="xoxb-test", channel_id="C123")
        msgs = bot.get_recent_messages()
        assert len(msgs) == 1
        assert msgs[0]["text"] == "hello"
```

**Step 2: Run tests to verify failure**

```bash
python -m pytest tests/test_slack_interface.py -v
```

Expected: FAIL — `ModuleNotFoundError: No module named 'tron.slack_interface'`

**Step 3: Implement SlackBot**

```python
# src/tron/slack_interface.py
"""Slack bidirectional interface for Tron daemon."""

from __future__ import annotations

import re
import logging
from slack_sdk import WebClient

logger = logging.getLogger("tron.slack")


class SlackBot:
    def __init__(self, token: str, channel_id: str):
        self._client = WebClient(token=token)
        self._channel_id = channel_id
        self._prefix = "[TRON] "
        self._notification_queue: list[str] = []

    def post_message(self, text: str, thread_ts: str | None = None) -> str | None:
        """Post message to channel. Returns ts on success, None on failure."""
        prefixed = f"{self._prefix}{text}"
        try:
            response = self._client.chat_postMessage(
                channel=self._channel_id, text=prefixed, thread_ts=thread_ts,
            )
            return response["ts"]
        except Exception as e:
            logger.warning(f"Slack post_message failed: {e}")
            self._notification_queue.append(prefixed)
            return None

    def flush_queue(self) -> None:
        """Retry sending queued messages."""
        remaining = []
        for msg in self._notification_queue:
            try:
                self._client.chat_postMessage(channel=self._channel_id, text=msg)
            except Exception as e:
                logger.warning(f"Slack flush retry failed: {e}")
                remaining.append(msg)
        self._notification_queue = remaining

    def get_recent_messages(self, limit: int = 10, oldest: str = "0") -> list[dict]:
        """Fetch recent non-bot messages from channel."""
        try:
            result = self._client.conversations_history(
                channel=self._channel_id, limit=limit, oldest=oldest
            )
            return [
                {"text": m["text"], "ts": m["ts"], "user": m.get("user", "")}
                for m in result.get("messages", [])
                if m.get("user") and not m.get("bot_id")
            ]
        except Exception as e:
            logger.warning(f"Slack get_recent_messages failed: {e}")
            return []

    def is_reachable(self) -> bool:
        """Check if Slack API is reachable."""
        try:
            self._client.auth_test()
            return True
        except Exception as e:
            logger.warning(f"Slack reachability check failed: {e}")
            return False
```

**Step 4: Run tests**

```bash
python -m pytest tests/test_slack_interface.py -v
```

Expected: All 6 tests pass.

**Step 5: Stage changes**

```bash
git add src/tron/slack_interface.py tests/test_slack_interface.py
```

---

## Task 4: Command Parsing

**Files:**
- Modify: `src/tron/slack_interface.py`
- Modify: `tests/test_slack_interface.py`

**Step 1: Add command parsing tests**

Append to `tests/test_slack_interface.py`:

```python
from tron.slack_interface import parse_inbound_command


class TestParseInboundCommand:
    def test_status(self):
        assert parse_inbound_command("STATUS")["type"] == "status"

    def test_help(self):
        assert parse_inbound_command("HELP")["type"] == "help"

    def test_stop(self):
        assert parse_inbound_command("STOP")["type"] == "stop"

    def test_pause(self):
        assert parse_inbound_command("PAUSE")["type"] == "pause"

    def test_resume(self):
        assert parse_inbound_command("RESUME")["type"] == "resume"

    def test_approve_worker(self):
        cmd = parse_inbound_command("APPROVE worker-1")
        assert cmd["type"] == "approve"
        assert cmd["target"] == "worker-1"

    def test_reject_worker(self):
        cmd = parse_inbound_command("REJECT worker-1")
        assert cmd["type"] == "reject"
        assert cmd["target"] == "worker-1"

    def test_detail_worker(self):
        cmd = parse_inbound_command("DETAIL worker-1")
        assert cmd["type"] == "detail"
        assert cmd["target"] == "worker-1"

    def test_log_worker(self):
        cmd = parse_inbound_command("LOG worker-1 50")
        assert cmd["type"] == "log"
        assert cmd["target"] == "worker-1"
        assert cmd["lines"] == 50

    def test_log_default_lines(self):
        cmd = parse_inbound_command("LOG worker-1")
        assert cmd["type"] == "log"
        assert cmd["lines"] == 20

    def test_objective(self):
        cmd = parse_inbound_command("OBJECTIVE Process the D&D chapters")
        assert cmd["type"] == "objective"
        assert cmd["text"] == "Process the D&D chapters"

    def test_free_text_is_message(self):
        cmd = parse_inbound_command("How are the workers doing?")
        assert cmd["type"] == "message"
        assert "workers" in cmd["text"]

    def test_case_insensitive(self):
        assert parse_inbound_command("status")["type"] == "status"
        assert parse_inbound_command("Help")["type"] == "help"

    def test_slash_prefix_stripped(self):
        assert parse_inbound_command("/status")["type"] == "status"
        assert parse_inbound_command("/help")["type"] == "help"

    def test_empty_string(self):
        cmd = parse_inbound_command("")
        assert cmd["type"] == "message"
```

**Step 2: Run tests to verify failure**

```bash
python -m pytest tests/test_slack_interface.py::TestParseInboundCommand -v
```

Expected: FAIL — `ImportError: cannot import name 'parse_inbound_command'`

**Step 3: Implement parse_inbound_command**

Add to `src/tron/slack_interface.py`:

```python
# --- Slash command definitions ---

SLASH_COMMANDS = {
    "status": "Current state: brain, workers, objective, progress",
    "detail": "Worker details: /detail <worker-id>",
    "approve": "Approve a worker's plan: /approve <worker-id>",
    "reject": "Reject a worker's plan: /reject <worker-id>",
    "stop": "Kill all workers and pause",
    "pause": "Stop spawning new work, let current finish",
    "resume": "Resume from pause",
    "log": "Worker logs: /log <worker-id> [lines]",
    "objective": "Set objective: /objective <text>",
    "help": "Show available commands",
}


def format_help_text() -> str:
    """Format slash commands into help message."""
    lines = ["*Available Commands:*\n"]
    for cmd, desc in SLASH_COMMANDS.items():
        lines.append(f"`/{cmd}` — {desc}")
    lines.append("\nAll commands also work as plain text.")
    return "\n".join(lines)


def parse_inbound_command(text: str) -> dict:
    """Parse a user message into a command dict."""
    text = text.strip()
    if text.startswith("/"):
        text = text[1:]
    upper = text.upper()

    if upper == "STOP":
        return {"type": "stop"}

    if upper == "STATUS":
        return {"type": "status"}

    if upper == "HELP":
        return {"type": "help"}

    if upper == "PAUSE":
        return {"type": "pause"}

    if upper == "RESUME":
        return {"type": "resume"}

    approve_match = re.match(r"^APPROVE\s+(.+)$", upper)
    if approve_match:
        return {"type": "approve", "target": approve_match.group(1).strip()}

    reject_match = re.match(r"^REJECT\s+(.+)$", upper)
    if reject_match:
        return {"type": "reject", "target": reject_match.group(1).strip()}

    detail_match = re.match(r"^DETAIL\s+(.+)$", upper)
    if detail_match:
        return {"type": "detail", "target": detail_match.group(1).strip()}

    log_match = re.match(r"^LOG\s+(\S+)(?:\s+(\d+))?$", upper)
    if log_match:
        return {
            "type": "log",
            "target": log_match.group(1),
            "lines": int(log_match.group(2)) if log_match.group(2) else 20,
        }

    obj_match = re.match(r"^OBJECTIVE\s+(.+)$", text, re.IGNORECASE)
    if obj_match:
        return {"type": "objective", "text": obj_match.group(1).strip()}

    return {"type": "message", "text": text}
```

**Step 4: Run tests**

```bash
python -m pytest tests/test_slack_interface.py -v
```

Expected: All tests pass (SlackBot + command parsing).

**Step 5: Stage changes**

```bash
git add src/tron/slack_interface.py tests/test_slack_interface.py
```

---

## Task 5: Slack Socket Handler

**Files:**
- Create: `src/tron/slack_commands.py`
- Create: `tests/test_slack_commands.py`

**Step 1: Write tests**

```python
# tests/test_slack_commands.py
import pytest
from tron.slack_commands import SlackSocketHandler, format_help_text


class TestSlackSocketHandler:
    def test_drain_empty(self):
        handler = SlackSocketHandler(app_token="xapp-test", bot_token="xoxb-test")
        assert handler.drain() == []

    def test_drain_returns_items(self):
        handler = SlackSocketHandler(app_token="xapp-test", bot_token="xoxb-test")
        handler._queue.put({"parsed": {"type": "status"}, "original_text": "/status"})
        handler._queue.put({"parsed": {"type": "help"}, "original_text": "/help"})
        items = handler.drain()
        assert len(items) == 2
        assert items[0]["parsed"]["type"] == "status"

    def test_drain_clears_queue(self):
        handler = SlackSocketHandler(app_token="xapp-test", bot_token="xoxb-test")
        handler._queue.put({"parsed": {"type": "status"}})
        handler.drain()
        assert handler.drain() == []

    def test_initial_state(self):
        handler = SlackSocketHandler(app_token="xapp-test", bot_token="xoxb-test")
        assert handler.is_connected is False
        assert handler.seconds_since_disconnect is None

    def test_stop_without_start(self):
        handler = SlackSocketHandler(app_token="xapp-test", bot_token="xoxb-test")
        handler.stop()  # Should not raise


class TestFormatHelpText:
    def test_contains_all_commands(self):
        text = format_help_text()
        assert "/status" in text
        assert "/stop" in text
        assert "/approve" in text
        assert "/help" in text
```

**Step 2: Run tests to verify failure**

```bash
python -m pytest tests/test_slack_commands.py -v
```

Expected: FAIL — `ModuleNotFoundError`

**Step 3: Implement SlackSocketHandler**

```python
# src/tron/slack_commands.py
"""Slack Socket Mode handler for Tron slash commands.

Daemon thread bridges Slack WebSocket to sequential main loop.
Thread only queues parsed commands. All logic runs in main thread.
"""

from __future__ import annotations

import logging
import queue
import re
import threading
import time

from tron.slack_interface import parse_inbound_command, SLASH_COMMANDS

logger = logging.getLogger("tron.slack_commands")


def format_help_text() -> str:
    """Format slash commands into help message."""
    lines = ["*Available Commands:*\n"]
    for cmd, desc in SLASH_COMMANDS.items():
        lines.append(f"`/{cmd}` — {desc}")
    lines.append("\nAll commands also work as plain text.")
    return "\n".join(lines)


class SlackSocketHandler:
    """Socket Mode handler for Slack slash commands."""

    def __init__(self, app_token: str, bot_token: str):
        self._app_token = app_token
        self._bot_token = bot_token
        self._queue: queue.Queue = queue.Queue()
        self._thread: threading.Thread | None = None
        self._running = False
        self._connected = False
        self._last_disconnect_time: float | None = None

    def start(self) -> None:
        """Start Socket Mode in a daemon thread."""
        from slack_bolt import App
        from slack_bolt.adapter.socket_mode import SocketModeHandler

        app = App(token=self._bot_token)

        @app.command(re.compile(r".*"))
        def handle_command(ack, command, respond):
            ack()
            cmd_name = command.get("command", "").lstrip("/")
            cmd_text = command.get("text", "")
            full_text = f"{cmd_name} {cmd_text}" if cmd_text else cmd_name
            parsed = parse_inbound_command(full_text)
            slash_text = f"/{cmd_name}" + (f" {cmd_text}" if cmd_text else "")
            self._queue.put({"parsed": parsed, "respond": respond, "original_text": slash_text})

        @app.event("message")
        def handle_message(event, say):
            text = event.get("text", "")
            if not text or event.get("bot_id"):
                return
            parsed = parse_inbound_command(text)
            self._queue.put({"parsed": parsed, "respond": say, "original_text": text})

        self._running = True

        def run_with_reconnect():
            backoff = 1
            while self._running:
                try:
                    handler = SocketModeHandler(app, self._app_token)
                    self._connected = True
                    backoff = 1
                    handler.start()
                except Exception as e:
                    self._connected = False
                    self._last_disconnect_time = time.time()
                    logger.warning(f"Socket Mode disconnected: {e}")
                    if not self._running:
                        break
                    logger.info(f"Socket Mode reconnecting in {backoff}s...")
                    time.sleep(backoff)
                    backoff = min(backoff * 2, 60)

        self._thread = threading.Thread(target=run_with_reconnect, daemon=True)
        self._thread.start()
        logger.info("Slack Socket Mode started")

    def drain(self) -> list[dict]:
        """Drain all queued commands. Thread-safe."""
        items = []
        while True:
            try:
                items.append(self._queue.get_nowait())
            except queue.Empty:
                break
        return items

    @property
    def is_connected(self) -> bool:
        return self._connected

    @property
    def seconds_since_disconnect(self) -> float | None:
        if self._last_disconnect_time is None:
            return None
        return time.time() - self._last_disconnect_time

    def stop(self) -> None:
        self._running = False
        self._connected = False
        if self._thread is not None:
            self._thread.join(timeout=5)
```

**Step 4: Run tests**

```bash
python -m pytest tests/test_slack_commands.py -v
```

Expected: All 6 tests pass.

**Step 5: Stage changes**

```bash
git add src/tron/slack_commands.py tests/test_slack_commands.py
```

---

## Task 6: Main Daemon Entry Point

**Files:**
- Modify: `src/tron/main.py`

No unit tests: main loop is integration-tested manually. Test coverage comes from the components it wires together (tasks 2-5, 7-10).

**Step 1: Implement main.py**

```python
# src/tron/main.py
"""Main entry point and loop for the Tron daemon."""

from __future__ import annotations

import logging
import os
import signal
import sys
import time

from tron.config import load_config
from tron.slack_interface import SlackBot
from tron.slack_commands import SlackSocketHandler, format_help_text

logger = logging.getLogger("tron")
_daemon = None


def _handle_shutdown(signum, frame):
    logger.info(f"Received signal {signum}, shutting down...")
    if _daemon:
        _daemon.shutdown()


class TronDaemon:
    def __init__(self, config: dict, slack: SlackBot, socket_handler: SlackSocketHandler | None):
        self.config = config
        self.slack = slack
        self.socket_handler = socket_handler
        self._running = True
        self._paused = False

    def shutdown(self):
        self._running = False

    def poll_slack_commands(self):
        """Drain and process Slack commands."""
        if not self.socket_handler:
            return
        for item in self.socket_handler.drain():
            parsed = item["parsed"]
            cmd_type = parsed["type"]
            logger.info(f"Slack command: {item.get('original_text', cmd_type)}")

            if cmd_type == "help":
                self.slack.post_message(format_help_text())
            elif cmd_type == "status":
                self._handle_status()
            elif cmd_type == "stop":
                self.slack.post_message("Stopping all work and shutting down.")
                self.shutdown()
            elif cmd_type == "pause":
                self._paused = True
                self.slack.post_message("Paused. No new work will be started.")
            elif cmd_type == "resume":
                self._paused = False
                self.slack.post_message("Resumed.")
            elif cmd_type == "message":
                self.slack.post_message(f"Received: {parsed.get('text', '')}")
            else:
                self.slack.post_message(f"Command `{cmd_type}` acknowledged (not yet implemented).")

    def _handle_status(self):
        status_lines = [
            "*Tron Status*",
            f"State: {'paused' if self._paused else 'running'}",
            "Workers: 0 active",
            "Brain: not yet integrated",
            "Objective: none",
        ]
        self.slack.post_message("\n".join(status_lines))

    def run(self):
        """Main daemon loop."""
        poll_interval = self.config.get("poll_interval_seconds", 15)
        while self._running:
            self.poll_slack_commands()
            self.slack.flush_queue()
            time.sleep(poll_interval)


def main():
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s [%(name)s] %(levelname)s: %(message)s",
    )

    config = load_config()

    slack_token = config.get("slack_bot_token", "")
    channel_id = config.get("slack_channel_id", "")
    if not slack_token or not channel_id:
        logger.error("SLACK_BOT_TOKEN and SLACK_CHANNEL_ID are required.")
        sys.exit(1)

    slack = SlackBot(token=slack_token, channel_id=channel_id)

    socket_handler = None
    app_token = config.get("slack_app_token", "")
    if app_token:
        socket_handler = SlackSocketHandler(app_token=app_token, bot_token=slack_token)
        socket_handler.start()
        logger.info("Slack Socket Mode enabled")
    else:
        logger.warning("SLACK_APP_TOKEN not set — slash commands disabled")

    daemon = TronDaemon(config=config, slack=slack, socket_handler=socket_handler)

    global _daemon
    _daemon = daemon

    signal.signal(signal.SIGTERM, _handle_shutdown)
    signal.signal(signal.SIGINT, _handle_shutdown)

    logger.info("Claude-Tron daemon starting.")
    slack.post_message("Claude-Tron daemon started.")

    daemon.run()

    if socket_handler:
        socket_handler.stop()
    slack.post_message("Claude-Tron daemon stopped.")
    logger.info("Claude-Tron daemon stopped.")


if __name__ == "__main__":
    main()
```

**Step 2: Stage changes**

```bash
git add src/tron/main.py
```

---

## Task 7: SQLite Database Schema

**Files:**
- Create: `src/tron/db.py`
- Create: `tests/test_db.py`

**Step 1: Write tests**

```python
# tests/test_db.py
import sqlite3
import pytest
from tron.db import init_db


class TestInitDb:
    def test_creates_all_tables(self, tmp_path):
        db_path = str(tmp_path / "test.db")
        conn = init_db(db_path)
        cursor = conn.execute(
            "SELECT name FROM sqlite_master WHERE type='table' ORDER BY name"
        )
        tables = [row[0] for row in cursor.fetchall()]
        assert "brain_state" in tables
        assert "events" in tables
        assert "objectives" in tables
        assert "tasks" in tables
        assert "workers" in tables
        conn.close()

    def test_wal_mode_enabled(self, tmp_path):
        db_path = str(tmp_path / "test.db")
        conn = init_db(db_path)
        mode = conn.execute("PRAGMA journal_mode").fetchone()[0]
        assert mode == "wal"
        conn.close()

    def test_busy_timeout_set(self, tmp_path):
        db_path = str(tmp_path / "test.db")
        conn = init_db(db_path)
        timeout = conn.execute("PRAGMA busy_timeout").fetchone()[0]
        assert timeout == 1000
        conn.close()

    def test_idempotent(self, tmp_path):
        db_path = str(tmp_path / "test.db")
        conn1 = init_db(db_path)
        conn1.close()
        conn2 = init_db(db_path)
        cursor = conn2.execute(
            "SELECT name FROM sqlite_master WHERE type='table'"
        )
        assert len(cursor.fetchall()) == 5
        conn2.close()

    def test_brain_state_singleton(self, tmp_path):
        db_path = str(tmp_path / "test.db")
        conn = init_db(db_path)
        row = conn.execute("SELECT * FROM brain_state WHERE id = 1").fetchone()
        assert row is not None
        assert row[1] == 0  # session_active = 0
        conn.close()
```

**Step 2: Run tests to verify failure**

```bash
python -m pytest tests/test_db.py -v
```

Expected: FAIL — `ModuleNotFoundError`

**Step 3: Implement db.py**

```python
# src/tron/db.py
"""SQLite database initialization and schema for Tron daemon."""

from __future__ import annotations

import sqlite3
import logging
from pathlib import Path

logger = logging.getLogger("tron.db")

SCHEMA = """
CREATE TABLE IF NOT EXISTS objectives (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    text TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'active',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    completed_at TEXT
);

CREATE TABLE IF NOT EXISTS tasks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    objective_id INTEGER NOT NULL REFERENCES objectives(id),
    description TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    worker_id TEXT,
    order_index INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    completed_at TEXT
);

CREATE TABLE IF NOT EXISTS workers (
    id TEXT PRIMARY KEY,
    type TEXT NOT NULL,
    machine TEXT,
    repo TEXT,
    tmux_session TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'running',
    task_id INTEGER REFERENCES tasks(id),
    spawned_at TEXT NOT NULL DEFAULT (datetime('now')),
    finished_at TEXT
);

CREATE TABLE IF NOT EXISTS events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    timestamp TEXT NOT NULL DEFAULT (datetime('now')),
    event_type TEXT NOT NULL,
    worker_id TEXT,
    details TEXT
);

CREATE TABLE IF NOT EXISTS brain_state (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    session_active INTEGER NOT NULL DEFAULT 0,
    last_heartbeat TEXT,
    state_snapshot_path TEXT,
    restart_count INTEGER NOT NULL DEFAULT 0
);
"""


def init_db(db_path: str) -> sqlite3.Connection:
    """Initialize database with schema. Returns connection."""
    Path(db_path).parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(db_path)
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA busy_timeout=1000")
    conn.executescript(SCHEMA)
    # Ensure brain_state singleton row exists
    conn.execute(
        "INSERT OR IGNORE INTO brain_state (id, session_active, restart_count) VALUES (1, 0, 0)"
    )
    conn.commit()
    return conn
```

**Step 4: Run tests**

```bash
python -m pytest tests/test_db.py -v
```

Expected: All 5 tests pass.

**Step 5: Stage changes**

```bash
git add src/tron/db.py tests/test_db.py
```

---

## Task 8: Worker Registry

**Files:**
- Create: `src/tron/worker_registry.py`
- Create: `tests/test_worker_registry.py`

**Step 1: Write tests**

```python
# tests/test_worker_registry.py
import json
import pytest
from tron.db import init_db
from tron.worker_registry import WorkerRegistry


@pytest.fixture
def registry(tmp_path):
    db_path = str(tmp_path / "test.db")
    conn = init_db(db_path)
    return WorkerRegistry(conn)


class TestObjectives:
    def test_create_objective(self, registry):
        obj_id = registry.create_objective("Process D&D chapters")
        assert obj_id == 1

    def test_get_active_objective(self, registry):
        registry.create_objective("Process D&D chapters")
        obj = registry.get_active_objective()
        assert obj is not None
        assert obj["text"] == "Process D&D chapters"

    def test_complete_objective(self, registry):
        obj_id = registry.create_objective("Test")
        registry.complete_objective(obj_id)
        obj = registry.get_active_objective()
        assert obj is None


class TestTasks:
    def test_create_task(self, registry):
        obj_id = registry.create_objective("Test")
        task_id = registry.create_task(obj_id, "Do the thing", order_index=0)
        assert task_id == 1

    def test_get_pending_tasks(self, registry):
        obj_id = registry.create_objective("Test")
        registry.create_task(obj_id, "Task 1", order_index=0)
        registry.create_task(obj_id, "Task 2", order_index=1)
        tasks = registry.get_pending_tasks(obj_id)
        assert len(tasks) == 2

    def test_assign_task(self, registry):
        obj_id = registry.create_objective("Test")
        task_id = registry.create_task(obj_id, "Task 1", order_index=0)
        registry.update_task_status(task_id, "assigned", worker_id="worker-1")
        tasks = registry.get_pending_tasks(obj_id)
        assert len(tasks) == 0


class TestWorkers:
    def test_register_worker(self, registry):
        registry.register_worker("worker-1", "claude-max", "worker-1", repo="/tmp/test")
        w = registry.get_worker("worker-1")
        assert w is not None
        assert w["type"] == "claude-max"
        assert w["status"] == "running"

    def test_update_worker_status(self, registry):
        registry.register_worker("worker-1", "claude-max", "worker-1")
        registry.update_worker_status("worker-1", "completed")
        w = registry.get_worker("worker-1")
        assert w["status"] == "completed"

    def test_get_running_workers(self, registry):
        registry.register_worker("w-1", "claude-max", "w-1")
        registry.register_worker("w-2", "claude-max", "w-2")
        registry.update_worker_status("w-2", "completed")
        running = registry.get_running_workers()
        assert len(running) == 1
        assert running[0]["id"] == "w-1"


class TestEvents:
    def test_log_event(self, registry):
        registry.log_event("worker_spawned", worker_id="w-1", details={"repo": "/tmp"})
        events = registry.get_recent_events(limit=5)
        assert len(events) == 1
        assert events[0]["event_type"] == "worker_spawned"
        assert json.loads(events[0]["details"])["repo"] == "/tmp"
```

**Step 2: Run tests to verify failure**

```bash
python -m pytest tests/test_worker_registry.py -v
```

Expected: FAIL — `ModuleNotFoundError`

**Step 3: Implement WorkerRegistry**

```python
# src/tron/worker_registry.py
"""SQLite-backed registry for objectives, tasks, workers, and events."""

from __future__ import annotations

import json
import logging
import sqlite3

logger = logging.getLogger("tron.registry")


class WorkerRegistry:
    def __init__(self, conn: sqlite3.Connection):
        self._conn = conn
        self._conn.row_factory = sqlite3.Row

    # --- Objectives ---

    def create_objective(self, text: str) -> int:
        cursor = self._conn.execute(
            "INSERT INTO objectives (text) VALUES (?)", (text,)
        )
        self._conn.commit()
        return cursor.lastrowid

    def get_active_objective(self) -> dict | None:
        row = self._conn.execute(
            "SELECT * FROM objectives WHERE status = 'active' ORDER BY id DESC LIMIT 1"
        ).fetchone()
        return dict(row) if row else None

    def complete_objective(self, obj_id: int) -> None:
        self._conn.execute(
            "UPDATE objectives SET status = 'completed', completed_at = datetime('now') WHERE id = ?",
            (obj_id,),
        )
        self._conn.commit()

    # --- Tasks ---

    def create_task(self, objective_id: int, description: str, order_index: int = 0) -> int:
        cursor = self._conn.execute(
            "INSERT INTO tasks (objective_id, description, order_index) VALUES (?, ?, ?)",
            (objective_id, description, order_index),
        )
        self._conn.commit()
        return cursor.lastrowid

    def get_pending_tasks(self, objective_id: int) -> list[dict]:
        rows = self._conn.execute(
            "SELECT * FROM tasks WHERE objective_id = ? AND status = 'pending' ORDER BY order_index",
            (objective_id,),
        ).fetchall()
        return [dict(r) for r in rows]

    def update_task_status(self, task_id: int, status: str, worker_id: str | None = None) -> None:
        if worker_id:
            self._conn.execute(
                "UPDATE tasks SET status = ?, worker_id = ? WHERE id = ?",
                (status, worker_id, task_id),
            )
        else:
            self._conn.execute(
                "UPDATE tasks SET status = ? WHERE id = ?", (status, task_id)
            )
        if status == "completed":
            self._conn.execute(
                "UPDATE tasks SET completed_at = datetime('now') WHERE id = ?",
                (task_id,),
            )
        self._conn.commit()

    # --- Workers ---

    def register_worker(
        self, worker_id: str, worker_type: str, tmux_session: str,
        machine: str | None = None, repo: str | None = None, task_id: int | None = None,
    ) -> None:
        self._conn.execute(
            "INSERT INTO workers (id, type, machine, repo, tmux_session, task_id) VALUES (?, ?, ?, ?, ?, ?)",
            (worker_id, worker_type, machine, repo, tmux_session, task_id),
        )
        self._conn.commit()

    def get_worker(self, worker_id: str) -> dict | None:
        row = self._conn.execute(
            "SELECT * FROM workers WHERE id = ?", (worker_id,)
        ).fetchone()
        return dict(row) if row else None

    def update_worker_status(self, worker_id: str, status: str) -> None:
        self._conn.execute(
            "UPDATE workers SET status = ? WHERE id = ?", (status, worker_id)
        )
        if status in ("completed", "failed", "killed"):
            self._conn.execute(
                "UPDATE workers SET finished_at = datetime('now') WHERE id = ?",
                (worker_id,),
            )
        self._conn.commit()

    def get_running_workers(self) -> list[dict]:
        rows = self._conn.execute(
            "SELECT * FROM workers WHERE status = 'running'"
        ).fetchall()
        return [dict(r) for r in rows]

    # --- Events ---

    def log_event(
        self, event_type: str, worker_id: str | None = None, details: dict | None = None,
    ) -> None:
        self._conn.execute(
            "INSERT INTO events (event_type, worker_id, details) VALUES (?, ?, ?)",
            (event_type, worker_id, json.dumps(details) if details else None),
        )
        self._conn.commit()

    def get_recent_events(self, limit: int = 20) -> list[dict]:
        rows = self._conn.execute(
            "SELECT * FROM events ORDER BY id DESC LIMIT ?", (limit,)
        ).fetchall()
        return [dict(r) for r in rows]
```

**Step 4: Run tests**

```bash
python -m pytest tests/test_worker_registry.py -v
```

Expected: All 10 tests pass.

**Step 5: Stage changes**

```bash
git add src/tron/worker_registry.py tests/test_worker_registry.py
```

---

## Task 9: tmux Manager

**Files:**
- Create: `src/tron/tmux_manager.py`
- Create: `tests/test_tmux_manager.py`

**Step 1: Write tests**

```python
# tests/test_tmux_manager.py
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
```

**Step 2: Run tests to verify failure**

```bash
python -m pytest tests/test_tmux_manager.py -v
```

Expected: FAIL — `ModuleNotFoundError`

**Step 3: Implement TmuxManager**

```python
# src/tron/tmux_manager.py
"""tmux session management for Tron workers and brain."""

from __future__ import annotations

import logging
import os
import subprocess
import time
from pathlib import Path

logger = logging.getLogger("tron.tmux")


class TmuxManager:
    def __init__(self, log_dir: str = "/tmp/tron-logs"):
        self.log_dir = log_dir
        Path(log_dir).mkdir(parents=True, exist_ok=True)

    def has_session(self, name: str) -> bool:
        """Check if a tmux session exists."""
        result = subprocess.run(
            ["tmux", "has-session", "-t", name], capture_output=True
        )
        return result.returncode == 0

    def spawn_session(self, name: str, command: str, cwd: str | None = None) -> bool:
        """Create a detached tmux session running command with log capture."""
        args = ["tmux", "new-session", "-d", "-s", name]
        if cwd:
            args.extend(["-c", cwd])
        args.append(command)

        result = subprocess.run(args, capture_output=True)
        if result.returncode != 0:
            logger.error(f"Failed to spawn tmux session {name}: {result.stderr.decode()}")
            return False

        # Enable log capture
        log_path = os.path.join(self.log_dir, f"{name}.log")
        subprocess.run(
            ["tmux", "pipe-pane", "-t", name, f"cat > {log_path}"],
            capture_output=True,
        )
        logger.info(f"Spawned tmux session: {name}, logging to {log_path}")
        return True

    def kill_session(self, name: str) -> bool:
        """Kill a tmux session."""
        result = subprocess.run(
            ["tmux", "kill-session", "-t", name], capture_output=True
        )
        if result.returncode != 0:
            logger.warning(f"Failed to kill tmux session {name}: {result.stderr.decode()}")
            return False
        logger.info(f"Killed tmux session: {name}")
        return True

    def send_keys(self, name: str, text: str) -> bool:
        """Send text + Enter to a tmux session."""
        result = subprocess.run(
            ["tmux", "send-keys", "-t", name, text], capture_output=True
        )
        if result.returncode != 0:
            logger.error(f"Failed to send keys to {name}: {result.stderr.decode()}")
            return False
        time.sleep(0.2)
        subprocess.run(
            f"tmux send-keys -t {name} Enter", shell=True, capture_output=True
        )
        return True

    def get_log_path(self, name: str) -> str:
        """Get the log file path for a session."""
        return os.path.join(self.log_dir, f"{name}.log")

    def read_log_tail(self, name: str, lines: int = 20) -> str:
        """Read the last N lines of a session's log."""
        log_path = self.get_log_path(name)
        try:
            with open(log_path) as f:
                all_lines = f.readlines()
            return "".join(all_lines[-lines:])
        except FileNotFoundError:
            return f"No log file found for {name}"

    def get_log_mtime(self, name: str) -> float | None:
        """Get modification time of session log. None if no log."""
        log_path = self.get_log_path(name)
        try:
            return os.path.getmtime(log_path)
        except FileNotFoundError:
            return None
```

**Step 4: Run tests**

```bash
python -m pytest tests/test_tmux_manager.py -v
```

Expected: All 5 tests pass.

**Step 5: Stage changes**

```bash
git add src/tron/tmux_manager.py tests/test_tmux_manager.py
```

---

## Task 10: Slack Notifications for Worker/Brain Events

**Files:**
- Create: `src/tron/notifications.py`
- Create: `tests/test_notifications.py`

**Step 1: Write tests**

```python
# tests/test_notifications.py
import pytest
from tron.notifications import (
    format_worker_spawned,
    format_worker_completed,
    format_worker_failed,
    format_heartbeat,
    format_brain_restarted,
    format_objective_received,
    format_task_progress,
)


class TestWorkerNotifications:
    def test_worker_spawned(self):
        msg = format_worker_spawned("worker-1", "claude-max", "/tmp/repo", "Process chapter 1")
        assert "worker-1" in msg
        assert "Claude Max" in msg
        assert "Process chapter 1" in msg

    def test_worker_completed(self):
        msg = format_worker_completed("worker-1", "Added 3 files, modified 2")
        assert "worker-1" in msg
        assert "Added 3 files" in msg

    def test_worker_failed(self):
        msg = format_worker_failed("worker-1", "Context limit exceeded", attempts=3)
        assert "worker-1" in msg
        assert "3" in msg


class TestSystemNotifications:
    def test_heartbeat(self):
        msg = format_heartbeat(workers_active=2, objective="Process D&D", task_progress="3/5")
        assert "2 active" in msg
        assert "Process D&D" in msg
        assert "3/5" in msg

    def test_brain_restarted(self):
        msg = format_brain_restarted(restart_count=2)
        assert "restart" in msg.lower()
        assert "2" in msg


class TestBrainNotifications:
    def test_objective_received(self):
        msg = format_objective_received("Process the remaining D&D chapters")
        assert "D&D" in msg

    def test_task_progress(self):
        msg = format_task_progress(current=2, total=5, description="Writing tests")
        assert "2/5" in msg
        assert "Writing tests" in msg
```

**Step 2: Run tests to verify failure**

```bash
python -m pytest tests/test_notifications.py -v
```

Expected: FAIL — `ModuleNotFoundError`

**Step 3: Implement notifications**

```python
# src/tron/notifications.py
"""Slack notification formatters for Tron events."""

from __future__ import annotations

WORKER_TYPE_LABELS = {
    "claude-max": "Claude Max",
    "ollama-api": "Ollama API",
}


def format_worker_spawned(worker_id: str, worker_type: str, repo: str, objective: str) -> str:
    label = WORKER_TYPE_LABELS.get(worker_type, worker_type)
    return (
        f"*Worker Started:* `{worker_id}` ({label})\n"
        f"Repo: `{repo}`\n"
        f"Objective: {objective}"
    )


def format_worker_completed(worker_id: str, summary: str) -> str:
    return f"*Worker Completed:* `{worker_id}`\nResult: {summary}"


def format_worker_failed(worker_id: str, error: str, attempts: int) -> str:
    return (
        f"*Worker Failed:* `{worker_id}` after {attempts} attempt(s)\n"
        f"Error: {error}\n"
        f"Use `/detail {worker_id}` for logs."
    )


def format_heartbeat(workers_active: int, objective: str | None, task_progress: str | None) -> str:
    obj_str = objective or "none"
    prog_str = task_progress or "N/A"
    return (
        f"*Heartbeat* | Workers: {workers_active} active | "
        f"Objective: {obj_str} | Progress: {prog_str}"
    )


def format_brain_restarted(restart_count: int) -> str:
    return (
        f"*Brain Restarted* (context limit reached)\n"
        f"State recovered from snapshot. Restart count: {restart_count}"
    )


def format_objective_received(text: str) -> str:
    return f"*New Objective:* {text}\nDecomposing into tasks..."


def format_task_progress(current: int, total: int, description: str) -> str:
    return f"*Task {current}/{total}:* {description}"


def format_plan_ready(worker_id: str, plan_summary: str) -> str:
    return (
        f"*Plan Ready:* `{worker_id}` produced a plan\n"
        f"Summary: {plan_summary}\n"
        f"`/approve {worker_id}` or `/reject {worker_id}`"
    )


def format_blocked(task_num: int, total: int, reason: str) -> str:
    return f"*Blocked on task {task_num}/{total}:* {reason}\nNeed your input."
```

**Step 4: Run tests**

```bash
python -m pytest tests/test_notifications.py -v
```

Expected: All 7 tests pass.

**Step 5: Stage changes**

```bash
git add src/tron/notifications.py tests/test_notifications.py
```

---

## Task 11: Brain System Prompt

**Files:**
- Create: `src/brain/system_prompt.md`

No tests required: documentation/configuration artifact.

**Step 1: Create brain directory**

```bash
mkdir -p src/brain
```

**Step 2: Write system prompt**

```markdown
# src/brain/system_prompt.md

# Tron Brain — Orchestrator System Prompt

You are the Tron Brain, an AI orchestrator acting as the user's avatar. You manage Claude Code worker instances to accomplish high-level objectives.

## Your Role

- You receive objectives from the user via the Tron daemon
- You decompose objectives into tasks
- You spawn workers (via decision files) and monitor their progress
- You review worker plans before approving execution
- You report progress back to the user via the task ledger
- You NEVER write code directly — all code changes go through workers

## Communication Protocol

### Receiving Messages
Messages from the user arrive via the daemon typing into your tmux session.

### Sending Decisions
Write JSON decision files to `/tmp/tron/brain-decisions/`:

**Spawn a worker:**
```json
{
  "action": "spawn_worker",
  "worker_id": "worker-1",
  "type": "claude-max",
  "repo": "/path/to/repo",
  "objective": "What the worker should do",
  "allowed_paths": ["src/specific/", "tests/specific/"]
}
```

**Approve a worker's plan:**
```json
{
  "action": "approve_plan",
  "worker_id": "worker-1"
}
```

**Reject a worker's plan:**
```json
{
  "action": "reject_plan",
  "worker_id": "worker-1",
  "reason": "Why the plan was rejected"
}
```

**Send message to worker:**
```json
{
  "action": "send_to_worker",
  "worker_id": "worker-1",
  "message": "The message text"
}
```

### Task Ledger
Maintain `/tmp/tron/task-ledger.json`:
```json
{
  "objective": "The current high-level objective",
  "tasks": [
    {"id": 1, "description": "Task description", "status": "completed"},
    {"id": 2, "description": "Current task", "status": "in_progress", "worker": "worker-1"},
    {"id": 3, "description": "Next task", "status": "pending"}
  ],
  "current_task": 2,
  "total_tasks": 3
}
```

## Safety Rules

1. NEVER write code. You are an orchestrator, not an implementer.
2. When uncertain about a decision, write a "blocked" decision and wait for user input.
3. If a worker fails 3 times on the same task, stop and report.
4. Review all worker diffs before approving commits.
5. Workers must not modify files outside their allowed_paths.

## Heartbeat
Write current timestamp to `/tmp/tron/brain-heartbeat` every 30 seconds to signal you are alive. The daemon monitors this file.
```

**Step 3: Stage changes**

```bash
git add src/brain/system_prompt.md
```

---

## Task 12: Brain Monitor

**Files:**
- Create: `src/tron/brain_monitor.py`
- Create: `tests/test_brain_monitor.py`

**Step 1: Write tests**

```python
# tests/test_brain_monitor.py
import time
import pytest
from unittest.mock import MagicMock, patch
from tron.brain_monitor import BrainMonitor


@pytest.fixture
def monitor(tmp_path):
    return BrainMonitor(
        tmux_manager=MagicMock(),
        heartbeat_path=str(tmp_path / "heartbeat"),
        timeout_seconds=5,
    )


class TestBrainMonitor:
    def test_is_alive_no_heartbeat_file(self, monitor):
        assert monitor.is_alive() is False

    def test_is_alive_fresh_heartbeat(self, monitor):
        with open(monitor.heartbeat_path, "w") as f:
            f.write(str(time.time()))
        assert monitor.is_alive() is True

    def test_is_alive_stale_heartbeat(self, monitor):
        with open(monitor.heartbeat_path, "w") as f:
            f.write(str(time.time() - 60))
        assert monitor.is_alive() is False

    def test_needs_restart_when_dead(self, monitor):
        monitor._tmux.has_session.return_value = False
        assert monitor.needs_restart() is True

    def test_no_restart_when_alive(self, monitor):
        monitor._tmux.has_session.return_value = True
        with open(monitor.heartbeat_path, "w") as f:
            f.write(str(time.time()))
        assert monitor.needs_restart() is False

    def test_restart_increments_count(self, monitor):
        monitor._tmux.has_session.return_value = False
        monitor._tmux.spawn_session.return_value = True
        assert monitor.restart_count == 0
        monitor.restart("claude --dangerously-skip-permissions")
        assert monitor.restart_count == 1
        monitor._tmux.spawn_session.assert_called_once()
```

**Step 2: Run tests to verify failure**

```bash
python -m pytest tests/test_brain_monitor.py -v
```

Expected: FAIL — `ModuleNotFoundError`

**Step 3: Implement BrainMonitor**

```python
# src/tron/brain_monitor.py
"""Brain session monitoring and restart logic."""

from __future__ import annotations

import logging
import os
import time

from tron.tmux_manager import TmuxManager

logger = logging.getLogger("tron.brain")

BRAIN_SESSION_NAME = "tron-brain"


class BrainMonitor:
    def __init__(
        self,
        tmux_manager: TmuxManager,
        heartbeat_path: str = "/tmp/tron/brain-heartbeat",
        timeout_seconds: int = 60,
    ):
        self._tmux = tmux_manager
        self.heartbeat_path = heartbeat_path
        self.timeout_seconds = timeout_seconds
        self.restart_count = 0

    def is_alive(self) -> bool:
        """Check if brain heartbeat is fresh."""
        try:
            with open(self.heartbeat_path) as f:
                ts = float(f.read().strip())
            age = time.time() - ts
            return age < self.timeout_seconds
        except (FileNotFoundError, ValueError):
            return False

    def needs_restart(self) -> bool:
        """Check if brain session is gone or heartbeat stale."""
        if not self._tmux.has_session(BRAIN_SESSION_NAME):
            return True
        if not self.is_alive():
            return True
        return False

    def restart(self, command: str, cwd: str | None = None) -> bool:
        """Kill existing brain session (if any) and start a new one."""
        if self._tmux.has_session(BRAIN_SESSION_NAME):
            self._tmux.kill_session(BRAIN_SESSION_NAME)

        success = self._tmux.spawn_session(BRAIN_SESSION_NAME, command, cwd=cwd)
        if success:
            self.restart_count += 1
            logger.info(f"Brain restarted (count: {self.restart_count})")
        else:
            logger.error("Failed to restart brain session")
        return success

    def send_message(self, text: str) -> bool:
        """Send a message to the brain session."""
        return self._tmux.send_keys(BRAIN_SESSION_NAME, text)
```

**Step 4: Run tests**

```bash
python -m pytest tests/test_brain_monitor.py -v
```

Expected: All 6 tests pass.

**Step 5: Stage changes**

```bash
git add src/tron/brain_monitor.py tests/test_brain_monitor.py
```

---

## Task 13: File-Based Communication Protocol

**Files:**
- Create: `src/tron/protocol.py`
- Create: `tests/test_protocol.py`

**Step 1: Write tests**

```python
# tests/test_protocol.py
import json
import pytest
from tron.protocol import (
    write_decision,
    read_pending_decisions,
    read_task_ledger,
    write_worker_spec,
    read_worker_spec,
)


@pytest.fixture
def tmp_dirs(tmp_path):
    decisions_dir = tmp_path / "decisions"
    specs_dir = tmp_path / "specs"
    decisions_dir.mkdir()
    specs_dir.mkdir()
    return {"decisions": str(decisions_dir), "specs": str(specs_dir), "base": str(tmp_path)}


class TestDecisions:
    def test_write_and_read_decision(self, tmp_dirs):
        decision = {"action": "spawn_worker", "worker_id": "w-1"}
        write_decision(tmp_dirs["decisions"], decision)
        pending = read_pending_decisions(tmp_dirs["decisions"])
        assert len(pending) == 1
        assert pending[0]["action"] == "spawn_worker"

    def test_decisions_cleared_after_read(self, tmp_dirs):
        write_decision(tmp_dirs["decisions"], {"action": "test"})
        read_pending_decisions(tmp_dirs["decisions"])
        assert read_pending_decisions(tmp_dirs["decisions"]) == []

    def test_multiple_decisions(self, tmp_dirs):
        write_decision(tmp_dirs["decisions"], {"action": "a"})
        write_decision(tmp_dirs["decisions"], {"action": "b"})
        pending = read_pending_decisions(tmp_dirs["decisions"])
        assert len(pending) == 2


class TestTaskLedger:
    def test_read_nonexistent_ledger(self, tmp_dirs):
        ledger = read_task_ledger(tmp_dirs["base"] + "/ledger.json")
        assert ledger is None

    def test_read_valid_ledger(self, tmp_dirs):
        path = tmp_dirs["base"] + "/ledger.json"
        data = {"objective": "Test", "tasks": [], "current_task": 0, "total_tasks": 0}
        with open(path, "w") as f:
            json.dump(data, f)
        ledger = read_task_ledger(path)
        assert ledger["objective"] == "Test"


class TestWorkerSpecs:
    def test_write_and_read_spec(self, tmp_dirs):
        spec = {"id": "w-1", "type": "claude-max", "repo": "/tmp"}
        write_worker_spec(tmp_dirs["specs"], spec)
        read = read_worker_spec(tmp_dirs["specs"], "w-1")
        assert read is not None
        assert read["type"] == "claude-max"

    def test_read_nonexistent_spec(self, tmp_dirs):
        assert read_worker_spec(tmp_dirs["specs"], "nope") is None
```

**Step 2: Run tests to verify failure**

```bash
python -m pytest tests/test_protocol.py -v
```

Expected: FAIL — `ModuleNotFoundError`

**Step 3: Implement protocol**

```python
# src/tron/protocol.py
"""File-based communication protocol between daemon and brain."""

from __future__ import annotations

import json
import logging
import os
import time
from pathlib import Path

logger = logging.getLogger("tron.protocol")


def write_decision(decisions_dir: str, decision: dict) -> str:
    """Write a decision file. Returns the file path."""
    Path(decisions_dir).mkdir(parents=True, exist_ok=True)
    filename = f"{int(time.time() * 1000)}.json"
    path = os.path.join(decisions_dir, filename)
    with open(path, "w") as f:
        json.dump(decision, f)
    return path


def read_pending_decisions(decisions_dir: str) -> list[dict]:
    """Read and delete all pending decision files. Returns list of decisions."""
    Path(decisions_dir).mkdir(parents=True, exist_ok=True)
    decisions = []
    for filename in sorted(os.listdir(decisions_dir)):
        if not filename.endswith(".json"):
            continue
        path = os.path.join(decisions_dir, filename)
        try:
            with open(path) as f:
                decisions.append(json.load(f))
            os.remove(path)
        except (json.JSONDecodeError, OSError) as e:
            logger.warning(f"Failed to read decision {filename}: {e}")
    return decisions


def read_task_ledger(path: str) -> dict | None:
    """Read the task ledger file. Returns None if not found."""
    try:
        with open(path) as f:
            return json.load(f)
    except (FileNotFoundError, json.JSONDecodeError):
        return None


def write_worker_spec(specs_dir: str, spec: dict) -> str:
    """Write a worker spec file. Returns the file path."""
    Path(specs_dir).mkdir(parents=True, exist_ok=True)
    worker_id = spec["id"]
    path = os.path.join(specs_dir, f"{worker_id}.json")
    with open(path, "w") as f:
        json.dump(spec, f)
    return path


def read_worker_spec(specs_dir: str, worker_id: str) -> dict | None:
    """Read a worker spec file. Returns None if not found."""
    path = os.path.join(specs_dir, f"{worker_id}.json")
    try:
        with open(path) as f:
            return json.load(f)
    except (FileNotFoundError, json.JSONDecodeError):
        return None
```

**Step 4: Run tests**

```bash
python -m pytest tests/test_protocol.py -v
```

Expected: All 7 tests pass.

**Step 5: Stage changes**

```bash
git add src/tron/protocol.py tests/test_protocol.py
```

---

## Task 14: Integrate Brain + Protocol into Daemon

**Files:**
- Modify: `src/tron/main.py`

No new test file: integration is verified manually. Component tests (tasks 7-13) cover individual pieces.

**Step 1: Update main.py to integrate all components**

Update the `TronDaemon` class to use `WorkerRegistry`, `TmuxManager`, `BrainMonitor`, and `protocol`. Add brain monitoring to the main loop, decision processing, heartbeat posting, and the full `/status` command.

Key additions to `TronDaemon.__init__`:
- Accept `db_conn`, `tmux_manager`, `brain_monitor`, `registry` parameters
- Initialize `/tmp/tron` subdirectories from config

Key additions to `TronDaemon.run` loop:
- Call `check_brain()` — if brain needs restart, restart and notify Slack
- Call `process_brain_decisions()` — read decision files, act on them
- Call `check_workers()` — verify running workers are still alive
- Call `post_heartbeat()` — every N seconds, post heartbeat to Slack
- Read task ledger for status updates

Key additions to `poll_slack_commands`:
- `/status` uses registry to show real worker count and brain state
- `/detail <worker>` reads worker log via tmux_manager
- `/log <worker> <n>` reads log tail
- `/objective <text>` creates objective in registry, sends to brain
- `/approve` and `/reject` write decision files for brain

**Step 2: Wire up main() to create all components**

```python
# In main():
conn = init_db(config.get("db_path", "data/db/tron.db"))
tmux = TmuxManager(log_dir=config.get("log_dir", "/tmp/tron-logs"))
registry = WorkerRegistry(conn)
brain = BrainMonitor(tmux_manager=tmux)

daemon = TronDaemon(
    config=config, slack=slack, socket_handler=socket_handler,
    registry=registry, tmux_manager=tmux, brain_monitor=brain,
)
```

**Step 3: Stage changes**

```bash
git add src/tron/main.py
```
