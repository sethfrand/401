# src/tron/slack_interface.py
"""Slack bidirectional interface for Tron daemon."""

from __future__ import annotations

import math
import re
import time
import logging
from datetime import datetime, timedelta
from slack_sdk import WebClient

logger = logging.getLogger("tron.slack")


class SlackBot:
    def __init__(self, token: str, channel_id: str, user_token: str = "", operator_user_id: str = ""):
        self._client = WebClient(token=token)
        self._channel_id = channel_id
        self._prefix = "[TRON] "
        self._notification_queue: list[str] = []
        self._user_client = WebClient(token=user_token) if user_token else None
        self._operator_user_id = operator_user_id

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
        result = self._client.conversations_history(
            channel=self._channel_id, limit=limit, oldest=oldest
        )
        return [
            {"text": m["text"], "ts": m["ts"], "user": m.get("user", "")}
            for m in result.get("messages", [])
            if m.get("user") and not m.get("bot_id")
        ]

    def search_operator_messages(self, limit: int = 20, hours_back: int = 24) -> list[dict]:
        """Search for operator's messages using search.messages API."""
        if not self._user_client or not self._operator_user_id:
            raise RuntimeError("search_operator_messages requires user_token and operator_user_id")

        after_date = (datetime.now() - timedelta(days=math.ceil(hours_back / 24))).strftime("%Y-%m-%d")
        query = f"from:<@{self._operator_user_id}> in:<#{self._channel_id}> after:{after_date}"
        result = self._user_client.search_messages(query=query, count=limit)
        matches = result.get("messages", {}).get("matches", [])
        cutoff = time.time() - (hours_back * 3600)
        return [
            {"text": m["text"], "ts": m["ts"], "user": m.get("user", "")}
            for m in matches
            if float(m["ts"]) >= cutoff
        ]

    def is_reachable(self) -> bool:
        """Check if Slack API is reachable."""
        try:
            self._client.auth_test()
            return True
        except Exception as e:
            logger.warning(f"Slack reachability check failed: {e}")
            return False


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

    approve_match = re.match(r"^APPROVE\s+(.+)$", text, re.IGNORECASE)
    if approve_match:
        return {"type": "approve", "target": approve_match.group(1).strip()}

    reject_match = re.match(r"^REJECT\s+(.+)$", text, re.IGNORECASE)
    if reject_match:
        return {"type": "reject", "target": reject_match.group(1).strip()}

    detail_match = re.match(r"^DETAIL\s+(.+)$", text, re.IGNORECASE)
    if detail_match:
        return {"type": "detail", "target": detail_match.group(1).strip()}

    log_match = re.match(r"^LOG\s+(\S+)(?:\s+(\d+))?$", text, re.IGNORECASE)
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
