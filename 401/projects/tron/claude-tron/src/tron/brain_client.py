# src/tron/brain_client.py
"""Brain client using Claude Agent SDK for structured I/O.

Replaces the tmux-based BrainMonitor with a persistent subprocess that
provides clean JSON communication instead of ANSI terminal output.
"""

from __future__ import annotations

import asyncio
import logging
import queue
import threading
import time
from glob import glob
from pathlib import Path

logger = logging.getLogger("tron.brain")


def _backoff_seconds(attempt: int, max_seconds: float = 300.0) -> float:
    """Exponential backoff: min(2^attempt, max_seconds)."""
    return min(2 ** attempt, max_seconds)


class BrainClient:
    """Manages the brain as a Claude Agent SDK subprocess with structured I/O."""

    ALLOWED_TOOLS = ["Read", "Grep", "Glob", "Bash"]
    MAX_BUFFER_SIZE = 50 * 1024 * 1024  # 50MB — prevent SDK transport buffer overflow

    # Orchestrator action tools that require episodic memory search first
    GATED_TOOLS = {
        "mcp__orchestrator__spawn_worker",
        "mcp__orchestrator__approve_plan",
        "mcp__orchestrator__reject_plan",
        "mcp__orchestrator__send_to_worker",
        "mcp__ollama__pull_model",
        "mcp__ollama__remove_model",
        "mcp__ollama__create_model",
    }

    # Git subcommands allowed via Bash (read + staging/commit operations)
    GIT_ALLOWED_COMMANDS = {"log", "diff", "show", "status", "ls-files", "blame", "branch", "add", "commit"}

    @staticmethod
    def discover_episodic_memory_path(
        plugin_base: str | None = None,
    ) -> str:
        """Discover the episodic memory MCP server path from the plugin cache.

        Globs for mcp-server-wrapper.js across plugin versions and returns
        the path from the latest version.

        Args:
            plugin_base: Override base path for testing. Defaults to
                ~/.claude/plugins/cache/robertpowers/robertpowers

        Raises:
            FileNotFoundError: If no plugin installation found.
        """
        if plugin_base is None:
            plugin_base = str(
                Path.home() / ".claude" / "plugins" / "cache" / "robertpowers" / "robertpowers"
            )
        pattern = f"{plugin_base}/*/mcp-servers/episodic-memory/cli/mcp-server-wrapper.js"
        matches = sorted(glob(pattern))
        if not matches:
            raise FileNotFoundError(
                f"Episodic memory MCP server not found. "
                f"Pattern: {pattern}. "
                f"Install the robertpowers plugin."
            )
        return matches[-1]  # sorted() puts latest version last

    def __init__(self, timeout_seconds: int = 300, operator_name: str = "Operator"):
        self.timeout_seconds = timeout_seconds
        self._operator_name = operator_name
        self.restart_count = 0
        self._response_queue: queue.Queue[str] = queue.Queue()
        self._message_queue: asyncio.Queue | None = None
        self._loop: asyncio.AbstractEventLoop | None = None
        self._thread: threading.Thread | None = None
        self._running = False
        self._stop_event = threading.Event()
        self._session_id: str | None = None
        self._resume_session_id: str | None = None
        self._last_response_time = 0.0
        self._last_message_time: float = 0.0
        self._last_restart_time = 0.0
        self._memory_armed: bool = False
        self._system_prompt: str = ""
        self._cwd: str | None = None
        self._episodic_memory_path: str | None = None
        self._orchestrator_path: str | None = None
        self._db_path: str | None = None
        self._research_mcp_path: str | None = None
        self._ollama_mcp_path: str | None = None
        self.max_restarts = 3
        self.restart_window_seconds = 600  # 10 minutes
        self._restart_timestamps: list[float] = []

    def start(self, system_prompt: str, cwd: str | None = None) -> None:
        """Start the brain SDK client in a background thread."""
        self._system_prompt = system_prompt
        self._cwd = cwd
        # Resolve episodic memory MCP server path (fail hard if not found)
        self._episodic_memory_path = self.discover_episodic_memory_path()
        # Resolve orchestrator MCP server path (optional — may not be installed yet)
        orchestrator_candidate = Path(__file__).parent / "orchestrator_mcp.py"
        if orchestrator_candidate.exists():
            self._orchestrator_path = str(orchestrator_candidate)
            self._db_path = str(Path(__file__).parents[2] / "data" / "db" / "tron.db")
        # Resolve research MCP server path
        research_candidate = Path(__file__).parent / "research_mcp.py"
        if research_candidate.exists():
            self._research_mcp_path = str(research_candidate)
        # Resolve ollama MCP server path
        ollama_candidate = Path(__file__).parent / "ollama_mcp.py"
        if ollama_candidate.exists():
            self._ollama_mcp_path = str(ollama_candidate)
        self._running = True
        self._thread = threading.Thread(
            target=self._run_event_loop,
            args=(system_prompt, cwd),
            daemon=True,
        )
        self._thread.start()
        # Wait for event loop to be ready
        deadline = time.time() + 10
        while self._loop is None and self._running and time.time() < deadline:
            time.sleep(0.1)

    def _tool_guard_logic(self, tool_name: str, tool_input: dict) -> tuple[bool, str | None]:
        """Evaluate whether a tool call should be allowed.

        Returns (True, None) to allow, (False, message) to deny.
        Separated from SDK types so tests can call this synchronously.
        """
        # Research tools — always ungated
        if tool_name.startswith("mcp__research__"):
            return (True, None)

        # Ollama query tools — always ungated (not in GATED_TOOLS)
        if tool_name.startswith("mcp__ollama__") and tool_name not in self.GATED_TOOLS:
            return (True, None)

        # Episodic memory search arms the toggle
        if tool_name.startswith("mcp__episodic-memory__"):
            self._memory_armed = True
            return (True, None)

        # Gated orchestrator action tools require memory search first
        if tool_name in self.GATED_TOOLS:
            if not self._memory_armed:
                return (False, f"Search episodic memory first. What would {self._operator_name} do?")
            self._memory_armed = False
            return (True, None)

        # Bash: only git read-only commands allowed
        if tool_name == "Bash":
            cmd = tool_input.get("command", "").strip()
            if not cmd.startswith("git "):
                return (False, "Brain can only run allowed git commands via Bash.")
            # Extract git subcommand (e.g., "git log ..." → "log")
            parts = cmd.split()
            subcommand = parts[1] if len(parts) > 1 else ""
            if subcommand not in self.GIT_ALLOWED_COMMANDS:
                return (False, f"Only allowed git commands permitted: {', '.join(sorted(self.GIT_ALLOWED_COMMANDS))}")
            # Block git commit --amend (prevents rewriting previous commits)
            if subcommand == "commit" and "--amend" in cmd:
                return (False, "git commit --amend is not allowed. Create new commits only.")
            return (True, None)

        # Read-only investigation tools — allow
        if tool_name in ("Read", "Grep", "Glob"):
            return (True, None)

        # Non-gated MCP tools (orchestrator queries, etc.) — allow
        if tool_name.startswith("mcp__"):
            return (True, None)

        # Default deny — brain is read-only, must delegate mutations to workers
        return (False,
            f"Brain cannot use {tool_name} directly. "
            f"To make changes, spawn a worker via spawn_worker."
        )

    def _run_event_loop(self, system_prompt: str, cwd: str | None) -> None:
        """Run the async event loop in a background thread with retry."""
        self._loop = asyncio.new_event_loop()
        asyncio.set_event_loop(self._loop)
        self._message_queue = asyncio.Queue()
        attempt = 0
        try:
            while not self._stop_event.is_set():
                try:
                    self._loop.run_until_complete(
                        self._brain_session(system_prompt, cwd, resume_session_id=self._resume_session_id)
                    )
                    if self._stop_event.is_set():
                        break  # Intentional shutdown
                    # Session ended cleanly (likely context limit) — try to resume with compaction
                    if self._session_id:
                        self._resume_session_id = self._session_id
                        self._session_id = None  # Clear for next capture
                        attempt = 0  # Reset backoff for resume
                        logger.info(f"Brain session ended, resuming with compaction (session: {self._resume_session_id})")
                        continue  # Re-enter loop, _brain_session will use resume params
                    # No session_id captured — fall back to fresh restart behavior
                    break
                except Exception as e:
                    if self._stop_event.is_set():
                        break
                    delay = _backoff_seconds(attempt)
                    logger.error(
                        f"Brain session error (attempt {attempt + 1}): {e}. "
                        f"Retrying in {delay:.0f}s..."
                    )
                    attempt += 1
                    self._stop_event.wait(timeout=delay)
        finally:
            self._running = False
            self._loop.close()

    async def _brain_session(self, system_prompt: str, cwd: str | None, resume_session_id: str | None = None) -> None:
        """Run the brain session with streaming I/O."""
        from claude_agent_sdk import query, ClaudeAgentOptions, AssistantMessage
        from claude_agent_sdk.types import TextBlock, ResultMessage

        async def _tool_guard(tool_name, tool_input):
            from claude_agent_sdk.types import PermissionResultAllow, PermissionResultDeny
            allowed, msg = self._tool_guard_logic(tool_name, tool_input)
            if allowed:
                return PermissionResultAllow()
            return PermissionResultDeny(message=msg)

        mcp_servers = {
            "episodic-memory": {
                "command": "node",
                "args": [self._episodic_memory_path],
            },
        }
        if self._orchestrator_path and self._db_path:
            mcp_servers["orchestrator"] = {
                "command": "python3",
                "args": [self._orchestrator_path, self._db_path],
            }
        if self._research_mcp_path:
            mcp_servers["research"] = {
                "command": "python3",
                "args": [self._research_mcp_path],
            }
        if self._ollama_mcp_path:
            mcp_servers["ollama"] = {
                "command": "python3",
                "args": [self._ollama_mcp_path],
            }

        if resume_session_id:
            options = ClaudeAgentOptions(
                permission_mode="bypassPermissions",
                include_partial_messages=False,
                allowed_tools=self.ALLOWED_TOOLS,
                can_use_tool=_tool_guard,
                cwd=cwd,
                max_buffer_size=self.MAX_BUFFER_SIZE,
                mcp_servers=mcp_servers,
                resume=resume_session_id,
                fork_session=True,
            )
        else:
            options = ClaudeAgentOptions(
                system_prompt=system_prompt,
                permission_mode="bypassPermissions",
                include_partial_messages=False,
                allowed_tools=self.ALLOWED_TOOLS,
                can_use_tool=_tool_guard,
                cwd=cwd,
                max_buffer_size=self.MAX_BUFFER_SIZE,
                mcp_servers=mcp_servers,
            )

        logger.info("Brain session started")

        async def message_generator():
            while self._running:
                try:
                    msg = await asyncio.wait_for(
                        self._message_queue.get(), timeout=1.0
                    )
                    logger.info(f"Brain received message ({len(msg)} chars)")
                    yield {
                        "type": "user",
                        "message": {"role": "user", "content": msg},
                    }
                except asyncio.TimeoutError:
                    continue

        async for message in query(prompt=message_generator(), options=options):
            if isinstance(message, ResultMessage):
                self._session_id = message.session_id
            if isinstance(message, AssistantMessage):
                text_parts = []
                for block in message.content:
                    if isinstance(block, TextBlock):
                        text_parts.append(block.text)
                if text_parts:
                    full_text = "\n\n".join(text_parts)
                    self._response_queue.put(full_text)
                    self._last_response_time = time.time()
                    logger.info(f"Brain response received ({len(full_text)} chars)")

    def send_message(self, text: str) -> bool:
        """Send a message to the brain. Thread-safe."""
        if not self._running or self._loop is None or self._message_queue is None:
            return False
        self._last_message_time = time.time()
        asyncio.run_coroutine_threadsafe(
            self._message_queue.put(text), self._loop
        )
        return True

    def get_pending_responses(self) -> list[str]:
        """Drain all pending brain responses. Thread-safe."""
        responses = []
        while True:
            try:
                responses.append(self._response_queue.get_nowait())
            except queue.Empty:
                break
        return responses

    def is_alive(self) -> bool:
        """Check if the brain subprocess is running."""
        return self._running and self._thread is not None and self._thread.is_alive()

    def needs_restart(self) -> bool:
        """Check if brain needs restart (dead or unresponsive)."""
        if not self.is_alive():
            return True
        # Timeout: message sent but no response within timeout_seconds
        if (
            self._last_message_time > self._last_response_time
            and time.time() - self._last_message_time > self.timeout_seconds
        ):
            logger.warning(
                f"Brain timeout: no response in {time.time() - self._last_message_time:.0f}s "
                f"after message sent at {self._last_message_time:.0f}"
            )
            return True
        return False

    def was_compacted(self) -> bool:
        """Check if the last restart was a compaction resume (not a fresh start)."""
        return self._resume_session_id is not None

    def circuit_breaker_tripped(self) -> bool:
        """Check if too many restarts have occurred in the time window."""
        now = time.time()
        self._restart_timestamps = [
            t for t in self._restart_timestamps
            if now - t < self.restart_window_seconds
        ]
        return len(self._restart_timestamps) >= self.max_restarts

    def restart(self, system_prompt: str, cwd: str | None = None) -> bool:
        """Restart the brain session."""
        self._resume_session_id = None
        self._session_id = None
        self.shutdown()
        self._last_message_time = 0.0
        self._last_response_time = 0.0
        self.start(system_prompt, cwd)
        if self.is_alive():
            self.restart_count += 1
            self._last_restart_time = time.time()
            self._restart_timestamps.append(time.time())
            logger.info(f"Brain restarted (count: {self.restart_count})")
            return True
        logger.error("Failed to restart brain session")
        return False

    def shutdown(self) -> None:
        """Shut down the brain client."""
        self._running = False
        if self._thread is not None:
            self._thread.join(timeout=10)
        self._thread = None
        self._loop = None
        self._message_queue = None
