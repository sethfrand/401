# Slack search.messages Integration Plan

> **For Claude:** REQUIRED SUB-SKILL: Use robertpowers:executing-plans to implement this plan task-by-task.

**Goal:** Replace client-side bot filtering with Slack's native `search.messages` API for server-side user filtering in `get_robert_messages`.

**Architecture:** Dual-token SlackBot — existing bot token for posting/history, new user token (`xoxp-`) with `search:read` scope for `search.messages`. Falls back to `conversations_history` if user token not configured.

**Tech Stack:** slack_sdk WebClient, search.messages API, pytest

---

## Task 1: Add SLACK_USER_TOKEN and SLACK_ROBERT_USER_ID to config

**Description:** Add two new env vars to config.py ENV_DIRECT so they're loaded into config dict. No tests required: pure config mapping with no logic.

**Files:**
- Modify: `src/tron/config.py:34-38`
- Modify: `tests/test_config.py`

**Step 1: Add env vars to ENV_DIRECT**

In `src/tron/config.py`, add two entries to `ENV_DIRECT` dict (lines 34-38):

```python
ENV_DIRECT = {
    "SLACK_BOT_TOKEN": "slack_bot_token",
    "SLACK_APP_TOKEN": "slack_app_token",
    "SLACK_CHANNEL_ID": "slack_channel_id",
    "SLACK_USER_TOKEN": "slack_user_token",
    "SLACK_ROBERT_USER_ID": "slack_robert_user_id",
}
```

**Step 2: Add test for new env vars**

In `tests/test_config.py`, update `test_required_env_vars` to include the new vars. Add after line 36:

```python
    def test_required_env_vars(self, tmp_path, monkeypatch):
        config_file = tmp_path / "tron.json"
        config_file.write_text("{}")
        monkeypatch.setenv("SLACK_BOT_TOKEN", "xoxb-test")
        monkeypatch.setenv("SLACK_APP_TOKEN", "xapp-test")
        monkeypatch.setenv("SLACK_CHANNEL_ID", "C123")
        monkeypatch.setenv("SLACK_USER_TOKEN", "xoxp-test")
        monkeypatch.setenv("SLACK_ROBERT_USER_ID", "U456")
        cfg = load_config(str(config_file))
        assert cfg["slack_bot_token"] == "xoxb-test"
        assert cfg["slack_app_token"] == "xapp-test"
        assert cfg["slack_channel_id"] == "C123"
        assert cfg["slack_user_token"] == "xoxp-test"
        assert cfg["slack_robert_user_id"] == "U456"
```

**Step 3: Run config tests**

Run:
```bash
python -m pytest tests/test_config.py -v
```

Expected: All tests pass.

**Step 4: Stage changes**

```bash
git add src/tron/config.py tests/test_config.py
```

---

## Task 2: Write tests for search_robert_messages and updated callers (TDD RED)

**Description:** Write all new tests before implementing. Tests will fail (RED) because `search_robert_messages` doesn't exist yet.

**Files:**
- Modify: `tests/test_orchestrator_mcp.py`

**Step 1: Add TestSearchRobertMessages class**

After the `TestDebugSlackConnection` class at the end of `tests/test_orchestrator_mcp.py`, add:

```python
class TestSearchRobertMessages:
    """Tests for search.messages-based Robert message retrieval."""

    @pytest.fixture
    def mock_slack_with_search(self):
        """Create a mock SlackBot with user_client for search."""
        slack = MagicMock()
        slack._user_client = MagicMock()
        slack._robert_user_id = "U0TESTROBERT"
        slack._channel_id = "C0TESTCHANNEL"
        slack.search_robert_messages = SlackBot.search_robert_messages.__get__(slack, type(slack))
        return slack

    @pytest.fixture
    def mock_slack_no_search(self):
        """Create a mock SlackBot without user_client (fallback mode)."""
        slack = MagicMock()
        slack._user_client = None
        slack._robert_user_id = ""
        slack._channel_id = "C0TESTCHANNEL"
        slack.search_robert_messages = SlackBot.search_robert_messages.__get__(slack, type(slack))
        return slack

    def test_search_robert_messages_returns_messages(self, mock_slack_with_search):
        """search_robert_messages returns normalized message dicts."""
        now = time.time()
        mock_slack_with_search._user_client.search_messages.return_value = {
            "messages": {
                "matches": [
                    {"text": "fix the login bug", "ts": str(now - 100), "user": "U0TESTROBERT"},
                    {"text": "deploy to prod", "ts": str(now - 200), "user": "U0TESTROBERT"},
                ]
            }
        }
        result = mock_slack_with_search.search_robert_messages(limit=20, hours_back=24)
        assert len(result) == 2
        assert result[0]["text"] == "fix the login bug"
        assert result[1]["text"] == "deploy to prod"
        assert all("text" in m and "ts" in m and "user" in m for m in result)

    def test_search_robert_messages_filters_by_hours_back(self, mock_slack_with_search):
        """search_robert_messages filters out messages older than hours_back."""
        now = time.time()
        mock_slack_with_search._user_client.search_messages.return_value = {
            "messages": {
                "matches": [
                    {"text": "recent", "ts": str(now - 100), "user": "U0TESTROBERT"},
                    {"text": "old", "ts": str(now - 200000), "user": "U0TESTROBERT"},
                ]
            }
        }
        result = mock_slack_with_search.search_robert_messages(limit=20, hours_back=24)
        assert len(result) == 1
        assert result[0]["text"] == "recent"

    def test_search_robert_messages_fallback_without_user_token(self, mock_slack_no_search):
        """search_robert_messages falls back to get_recent_messages without user token."""
        mock_slack_no_search.get_recent_messages.return_value = [
            {"text": "fallback msg", "ts": "1.0", "user": "U123"}
        ]
        result = mock_slack_no_search.search_robert_messages(limit=20, hours_back=24)
        assert len(result) == 1
        assert result[0]["text"] == "fallback msg"
        mock_slack_no_search.get_recent_messages.assert_called_once()

    def test_get_robert_messages_uses_search(self, registry, mock_tmux, tmp_path, db_conn):
        """OrchestratorTools.get_robert_messages calls search_robert_messages."""
        mock_slack = MagicMock()
        mock_slack.search_robert_messages.return_value = [
            {"text": "hello", "ts": "1.0", "user": "U123"}
        ]
        ledger_path = str(tmp_path / "task-ledger.json")
        tools = OrchestratorTools(registry, mock_tmux, ledger_path, slack_bot=mock_slack, db_conn=db_conn)
        result = tools.get_robert_messages(limit=20, hours_back=24)
        assert len(result) == 1
        mock_slack.search_robert_messages.assert_called_once_with(limit=20, hours_back=24)
```

**Step 2: Add import for SlackBot**

At the top of `tests/test_orchestrator_mcp.py`, add to the imports (after the existing `from tron.orchestrator_mcp import` line):

```python
from tron.slack_interface import SlackBot
```

**Step 3: Run tests to verify RED**

```bash
python -m pytest tests/test_orchestrator_mcp.py::TestSearchRobertMessages -v 2>&1 | head -30
```

Expected: FAIL — `SlackBot` has no `search_robert_messages` method.

**Step 4: Stage test changes**

```bash
git add tests/test_orchestrator_mcp.py
```

---

## Task 3: Implement SlackBot.search_robert_messages (TDD GREEN)

**Description:** Add `user_token` and `robert_user_id` params to SlackBot constructor. Implement `search_robert_messages` method. Make tests pass.

**Files:**
- Modify: `src/tron/slack_interface.py`

**Step 1: Update SlackBot.__init__**

Replace the constructor (lines 14-18):

```python
class SlackBot:
    def __init__(self, token: str, channel_id: str, user_token: str = "", robert_user_id: str = ""):
        self._client = WebClient(token=token)
        self._channel_id = channel_id
        self._prefix = "[TRON] "
        self._notification_queue: list[str] = []
        self._robert_user_id = robert_user_id
        self._user_client = WebClient(token=user_token) if user_token else None
```

**Step 2: Add imports**

Add `import math` and `import time` at the top of the file, and add `from datetime import datetime, timedelta`:

```python
import math
import re
import logging
import time
from datetime import datetime, timedelta
from slack_sdk import WebClient
```

**Step 3: Add search_robert_messages method**

After `get_recent_messages` (after line 57), add:

```python
    def search_robert_messages(self, limit: int = 20, hours_back: float = 24) -> list[dict]:
        """Fetch Robert's messages using search.messages API (server-side filtering).

        Requires user_token and robert_user_id to be configured.
        Falls back to get_recent_messages if user token not configured.
        """
        if self._user_client is None or not self._robert_user_id:
            oldest = str(time.time() - hours_back * 3600)
            return self.get_recent_messages(limit=limit, oldest=oldest)

        days_back = math.ceil(hours_back / 24) + 1
        after_date = (datetime.now() - timedelta(days=days_back)).strftime("%Y-%m-%d")
        oldest_ts = time.time() - hours_back * 3600

        query = f"from:<@{self._robert_user_id}> in:<#{self._channel_id}> after:{after_date}"

        result = self._user_client.search_messages(
            query=query, sort="timestamp", sort_dir="desc", count=limit
        )

        matches = result.get("messages", {}).get("matches", [])
        return [
            {"text": m["text"], "ts": m["ts"], "user": m.get("user", "")}
            for m in matches
            if float(m["ts"]) >= oldest_ts
        ]
```

**Step 4: Run tests to verify GREEN**

```bash
python -m pytest tests/test_orchestrator_mcp.py::TestSearchRobertMessages -v
```

Expected: All 4 tests pass.

**Step 5: Stage changes**

```bash
git add src/tron/slack_interface.py
```

---

## Task 4: Wire callers — update get_robert_messages, main.py, orchestrator_mcp.py main()

**Description:** Update OrchestratorTools.get_robert_messages to call search_robert_messages. Update both main() functions to pass user_token and robert_user_id to SlackBot constructor.

**Files:**
- Modify: `src/tron/orchestrator_mcp.py`
- Modify: `src/tron/main.py`

**Step 1: Update OrchestratorTools.get_robert_messages**

Replace the method (lines 212-221 in orchestrator_mcp.py):

```python
    def get_robert_messages(self, limit: int = 20, hours_back: float = 24) -> list[dict]:
        """Read recent Slack messages from Robert using search.messages API.

        Uses server-side filtering via search.messages when user token is configured.
        Falls back to conversations_history with client-side filtering otherwise.
        Returns a list of message dicts with keys: text, ts, user.
        Returns [] if Slack is unavailable or not configured.
        """
        if self._slack is None:
            return []
        return self._slack.search_robert_messages(limit=limit, hours_back=hours_back)
```

**Step 2: Update orchestrator_mcp.py main()**

Replace lines 965-970:

```python
    slack_token = os.environ.get("SLACK_BOT_TOKEN", "")
    slack_channel = os.environ.get("SLACK_CHANNEL_ID", "")
    slack_user_token = os.environ.get("SLACK_USER_TOKEN", "")
    slack_robert_id = os.environ.get("SLACK_ROBERT_USER_ID", "")
    slack_bot = None
    if slack_token and slack_channel:
        from tron.slack_interface import SlackBot
        slack_bot = SlackBot(slack_token, slack_channel, user_token=slack_user_token, robert_user_id=slack_robert_id)
```

**Step 3: Update main.py SlackBot construction**

At line 478 of `src/tron/main.py`, replace:

```python
    slack = SlackBot(token=slack_token, channel_id=channel_id)
```

With:

```python
    user_token = config.get("slack_user_token", "")
    robert_user_id = config.get("slack_robert_user_id", "")
    slack = SlackBot(token=slack_token, channel_id=channel_id, user_token=user_token, robert_user_id=robert_user_id)
```

**Step 4: Run all orchestrator tests**

```bash
python -m pytest tests/test_orchestrator_mcp.py -v
```

Expected: All tests pass (including TestSearchRobertMessages).

**Step 5: Stage changes**

```bash
git add src/tron/orchestrator_mcp.py src/tron/main.py
```

---

## Task 5: Enhance debug_slack_connection with search API diagnostics

**Description:** Add search API availability and test query to debug_slack_connection output.

**Files:**
- Modify: `src/tron/orchestrator_mcp.py`
- Modify: `tests/test_orchestrator_mcp.py`

**Step 1: Add tests for search diagnostics**

In the `TestDebugSlackConnection` class in `tests/test_orchestrator_mcp.py`, add two tests:

```python
    def test_debug_slack_includes_search_diagnostics(self, tools_with_slack, mock_slack):
        """debug_slack_connection includes search API diagnostics when user token configured."""
        mock_slack.is_reachable.return_value = True
        mock_slack._client.conversations_history.return_value = {"messages": []}
        mock_slack._user_client = MagicMock()
        mock_slack._robert_user_id = "U0TEST"
        mock_slack._channel_id = "C0TEST"
        mock_slack._user_client.search_messages.return_value = {
            "messages": {"matches": [
                {"text": "msg1", "ts": "1.0", "user": "U0TEST"},
                {"text": "msg2", "ts": "2.0", "user": "U0TEST"},
            ]}
        }
        result = tools_with_slack.debug_slack_connection()
        assert result["search_api_available"] is True
        assert result["search_messages_count"] == 2
        assert result["search_robert_user_id"] == "U0TEST"

    def test_debug_slack_no_user_token_search(self, tools_with_slack, mock_slack):
        """debug_slack_connection shows search unavailable when no user token."""
        mock_slack.is_reachable.return_value = True
        mock_slack._client.conversations_history.return_value = {"messages": []}
        mock_slack._user_client = None
        result = tools_with_slack.debug_slack_connection()
        assert result["search_api_available"] is False
```

**Step 2: Run tests to verify RED**

```bash
python -m pytest tests/test_orchestrator_mcp.py::TestDebugSlackConnection -v
```

Expected: New tests FAIL — debug_slack_connection doesn't return search diagnostics yet.

**Step 3: Update debug_slack_connection method**

In `src/tron/orchestrator_mcp.py`, replace the `debug_slack_connection` method (lines 281-306):

```python
    def debug_slack_connection(self) -> dict:
        """Diagnose Slack connectivity issues.

        Returns diagnostic dict with reachability, message counts, sample data,
        and search API availability.
        """
        if self._slack is None:
            return {"reachable": False, "error": "Slack not configured"}
        reachable = self._slack.is_reachable()
        if not reachable:
            return {"reachable": False, "error": "Slack API unreachable"}
        diagnostics = {}
        try:
            result = self._slack._client.conversations_history(
                channel=self._slack._channel_id, limit=20
            )
            messages = result.get("messages", [])
            user_msgs = [m for m in messages if m.get("user") and not m.get("bot_id")]
            bot_msgs = [m for m in messages if m.get("bot_id")]
            diagnostics.update({
                "reachable": True,
                "total_messages": len(messages),
                "user_messages": len(user_msgs),
                "bot_messages": len(bot_msgs),
                "sample_keys": list(messages[0].keys()) if messages else [],
            })
        except Exception as e:
            diagnostics.update({"reachable": True, "error": f"API call failed: {e}"})

        # Search API diagnostics
        diagnostics["search_api_available"] = self._slack._user_client is not None
        if self._slack._user_client is not None:
            try:
                search_result = self._slack._user_client.search_messages(
                    query=f"from:<@{self._slack._robert_user_id}> in:<#{self._slack._channel_id}>",
                    sort="timestamp", sort_dir="desc", count=5,
                )
                search_matches = search_result.get("messages", {}).get("matches", [])
                diagnostics["search_messages_count"] = len(search_matches)
                diagnostics["search_robert_user_id"] = self._slack._robert_user_id
            except Exception as e:
                diagnostics["search_error"] = str(e)

        return diagnostics
```

**Step 4: Run tests to verify GREEN**

```bash
python -m pytest tests/test_orchestrator_mcp.py::TestDebugSlackConnection -v
```

Expected: All tests pass.

**Step 5: Run full test suite**

```bash
python -m pytest tests/test_orchestrator_mcp.py -v
```

Expected: All tests pass.

**Step 6: Stage changes**

```bash
git add src/tron/orchestrator_mcp.py tests/test_orchestrator_mcp.py
```
