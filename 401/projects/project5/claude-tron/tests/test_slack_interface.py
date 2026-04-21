# tests/test_slack_interface.py
import logging
import pytest
from unittest.mock import MagicMock, patch

from tron.slack_interface import SlackBot, parse_inbound_command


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

    @patch("tron.slack_interface.WebClient")
    def test_get_recent_messages_raises_on_api_failure(self, mock_client_cls):
        mock_client = MagicMock()
        mock_client.conversations_history.side_effect = Exception("api error")
        mock_client_cls.return_value = mock_client
        bot = SlackBot(token="xoxb-test", channel_id="C123")
        with pytest.raises(Exception, match="api error"):
            bot.get_recent_messages()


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
        cmd = parse_inbound_command("OBJECTIVE Process the D&amp;D chapters")
        assert cmd["type"] == "objective"
        assert cmd["text"] == "Process the D&amp;D chapters"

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
