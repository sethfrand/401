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
