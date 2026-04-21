# Brain SDK Relay Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use robertpowers:executing-plans to implement this plan task-by-task.

**Goal:** Replace the tmux-based brain with a Claude Agent SDK subprocess that provides structured JSON I/O, enabling brain responses to be relayed to Slack.

**Architecture:** New `BrainClient` class wraps `claude_agent_sdk.query()` in a background thread with async/sync queue bridge. The daemon sends messages via `send_message()`, receives responses via `get_pending_responses()`, and posts them to Slack. Workers stay on tmux.

**Tech Stack:** Python, claude-agent-sdk, asyncio, threading, queue

---

## Task 1: Add claude-agent-sdk Dependency

**Files:**
- Modify: `pyproject.toml`

No tests required: dependency configuration file.

**Step 1: Add claude-agent-sdk to dependencies in pyproject.toml**

In `pyproject.toml`, find:

```toml
dependencies = [
    "slack-sdk>=3.30.0",
    "slack-bolt>=1.18.0",
]
```

Replace with:

```toml
dependencies = [
    "slack-sdk>=3.30.0",
    "slack-bolt>=1.18.0",
    "claude-agent-sdk>=0.1.0",
]
```

**Step 2: Install updated dependencies**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && pip install -e ".[dev]"
```

Expected: Installation succeeds, claude-agent-sdk installed.

**Step 3: Verify import works**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && python3 -c "from claude_agent_sdk import query, ClaudeAgentOptions; print('OK')"
```

Expected: `OK`

**Step 4: Run full test suite**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && python3 -m pytest tests/ -v
```

Expected: 73 passed (no regressions from adding dependency)

**Step 5: Stage changes**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && git add pyproject.toml
```

---

## Task 2: Create BrainClient with Tests (TDD)

**Files:**
- Create: `tests/test_brain_client.py`
- Create: `src/tron/brain_client.py`

**Step 1: Write test file**

Create `tests/test_brain_client.py`:

```python
# tests/test_brain_client.py
import time
import pytest
from tron.brain_client import BrainClient


class TestBrainClient:
    def test_is_alive_initially_false(self):
        """Brain is not alive before start."""
        client = BrainClient()
        assert client.is_alive() is False

    def test_needs_restart_when_not_alive(self):
        """Needs restart when not alive."""
        client = BrainClient()
        assert client.needs_restart() is True

    def test_send_message_returns_false_when_not_running(self):
        """send_message returns False when brain is not running."""
        client = BrainClient()
        assert client.send_message("hello") is False

    def test_get_pending_responses_empty(self):
        """get_pending_responses returns empty list when no responses."""
        client = BrainClient()
        assert client.get_pending_responses() == []

    def test_get_pending_responses_drains_queue(self):
        """get_pending_responses drains all items from queue."""
        client = BrainClient()
        client._response_queue.put("response 1")
        client._response_queue.put("response 2")
        responses = client.get_pending_responses()
        assert responses == ["response 1", "response 2"]
        assert client.get_pending_responses() == []

    def test_restart_count_starts_at_zero(self):
        """restart_count starts at zero."""
        client = BrainClient()
        assert client.restart_count == 0

    def test_shutdown_when_not_started(self):
        """shutdown is safe to call when not started."""
        client = BrainClient()
        client.shutdown()  # should not raise
        assert client.is_alive() is False
```

**Step 2: Run tests (RED)**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && python3 -m pytest tests/test_brain_client.py -v
```

Expected: FAIL — `ModuleNotFoundError: No module named 'tron.brain_client'`

**Step 3: Write BrainClient implementation**

Create `src/tron/brain_client.py`:

```python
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

logger = logging.getLogger("tron.brain")


class BrainClient:
    """Manages the brain as a Claude Agent SDK subprocess with structured I/O."""

    def __init__(self, timeout_seconds: int = 300):
        self.timeout_seconds = timeout_seconds
        self.restart_count = 0
        self._response_queue: queue.Queue[str] = queue.Queue()
        self._message_queue: asyncio.Queue | None = None
        self._loop: asyncio.AbstractEventLoop | None = None
        self._thread: threading.Thread | None = None
        self._running = False
        self._last_response_time = 0.0
        self._last_restart_time = 0.0
        self._system_prompt: str = ""
        self._cwd: str | None = None

    def start(self, system_prompt: str, cwd: str | None = None, continue_session: bool = False) -> None:
        """Start the brain SDK client in a background thread."""
        self._system_prompt = system_prompt
        self._cwd = cwd
        self._running = True
        self._thread = threading.Thread(
            target=self._run_event_loop,
            args=(system_prompt, cwd, continue_session),
            daemon=True,
        )
        self._thread.start()
        # Wait for event loop to be ready
        deadline = time.time() + 10
        while self._loop is None and self._running and time.time() < deadline:
            time.sleep(0.1)

    def _run_event_loop(self, system_prompt: str, cwd: str | None, continue_session: bool) -> None:
        """Run the async event loop in a background thread."""
        self._loop = asyncio.new_event_loop()
        asyncio.set_event_loop(self._loop)
        self._message_queue = asyncio.Queue()
        try:
            self._loop.run_until_complete(
                self._brain_session(system_prompt, cwd, continue_session)
            )
        except Exception as e:
            logger.error(f"Brain session error: {e}")
        finally:
            self._running = False
            self._loop.close()

    async def _brain_session(self, system_prompt: str, cwd: str | None, continue_session: bool) -> None:
        """Run the brain session with streaming I/O."""
        from claude_agent_sdk import query, ClaudeAgentOptions, AssistantMessage
        from claude_agent_sdk.types import TextBlock

        options = ClaudeAgentOptions(
            system_prompt=system_prompt,
            permission_mode="bypassPermissions",
            include_partial_messages=False,
            allowed_tools=["Read", "Grep", "Glob", "Write", "Bash"],
            cwd=cwd,
            continue_conversation=continue_session,
        )

        async def message_generator():
            while self._running:
                try:
                    msg = await asyncio.wait_for(
                        self._message_queue.get(), timeout=1.0
                    )
                    yield {
                        "type": "user",
                        "message": {"role": "user", "content": msg},
                    }
                except asyncio.TimeoutError:
                    continue

        async for message in query(prompt=message_generator(), options=options):
            if isinstance(message, AssistantMessage):
                text_parts = []
                for block in message.content:
                    if isinstance(block, TextBlock):
                        text_parts.append(block.text)
                if text_parts:
                    full_text = "\n\n".join(text_parts)
                    self._response_queue.put(full_text)
                    self._last_response_time = time.time()

    def send_message(self, text: str) -> bool:
        """Send a message to the brain. Thread-safe."""
        if not self._running or self._loop is None or self._message_queue is None:
            return False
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
        return False

    def restart(self, system_prompt: str, cwd: str | None = None) -> bool:
        """Restart the brain session with context continuation."""
        self.shutdown()
        self.start(system_prompt, cwd, continue_session=True)
        if self.is_alive():
            self.restart_count += 1
            self._last_restart_time = time.time()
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
```

Note: The SDK imports (`claude_agent_sdk`) are inside `_brain_session()` (lazy import) so the module can be imported without the SDK installed. Tests don't invoke `_brain_session()` so they don't need the SDK.

Note: The exact `ClaudeAgentOptions` parameter names (`permission_mode`, `continue_conversation`, `cwd`, etc.) should be verified during implementation. Run `python3 -c "from claude_agent_sdk import ClaudeAgentOptions; help(ClaudeAgentOptions)"` to confirm. If parameter names differ, adjust accordingly.

**Step 4: Run tests (GREEN)**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && python3 -m pytest tests/test_brain_client.py -v
```

Expected: 7 passed

**Step 5: Run full test suite**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && python3 -m pytest tests/ -v
```

Expected: 80 passed (73 existing + 7 new)

**Step 6: Stage changes**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && git add src/tron/brain_client.py tests/test_brain_client.py
```

---

## Task 3: Wire BrainClient into main.py

**Files:**
- Modify: `src/tron/main.py`

No new tests required: `poll_slack_commands()` and the daemon loop have no unit tests. Integration-tested via `make run`.

**Step 1: Update imports**

In `src/tron/main.py`, find:

```python
import shlex
```

Remove this line (no longer needed — was only used for brain command construction).

Find:

```python
from tron.brain_monitor import BrainMonitor
```

Replace with:

```python
from tron.brain_client import BrainClient
```

**Step 2: Update TronDaemon constructor type annotation**

Find:

```python
class TronDaemon:
    def __init__(self, config: dict, slack: SlackBot, socket_handler: SlackSocketHandler | None,
                 registry: WorkerRegistry, tmux_manager: TmuxManager, brain_monitor: BrainMonitor):
```

Replace with:

```python
class TronDaemon:
    def __init__(self, config: dict, slack: SlackBot, socket_handler: SlackSocketHandler | None,
                 registry: WorkerRegistry, tmux_manager: TmuxManager, brain: BrainClient):
```

Find:

```python
        self.brain = brain_monitor
```

Replace with:

```python
        self.brain = brain
```

**Step 3: Add poll_brain_responses() method**

After the `poll_slack_commands()` method and before `_handle_status()`, add:

```python
    def poll_brain_responses(self):
        """Drain brain responses and post to Slack."""
        for text in self.brain.get_pending_responses():
            logger.info(f"Brain response: {text[:100]}...")
            if len(text) > 39000:
                chunks = [text[i:i+39000] for i in range(0, len(text), 39000)]
                for chunk in chunks:
                    self.slack.post_message(f"*Brain:* {chunk}")
            else:
                self.slack.post_message(f"*Brain:* {text}")
```

**Step 4: Add poll_brain_responses() to the run() loop**

In the `run()` method, find:

```python
            self.poll_slack_commands()
            if not self._paused:
```

Replace with:

```python
            self.poll_slack_commands()
            self.poll_brain_responses()
            if not self._paused:
```

**Step 5: Update check_brain() to use BrainClient API**

Find the entire `check_brain()` method:

```python
    def check_brain(self):
        """Check brain health, restart if needed."""
        if not self.brain.needs_restart():
            return
        brain_cwd = self.config.get("brain_cwd", os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
        prompt_path = os.path.join(brain_cwd, "src", "brain", "system_prompt.md")
        try:
            with open(prompt_path) as f:
                system_prompt = f.read()
        except FileNotFoundError:
            logger.error(f"Brain system prompt not found: {prompt_path}")
            return
        brain_cmd = self.config.get("brain_command", "claude --dangerously-skip-permissions")
        full_cmd = f"{brain_cmd} --system-prompt {shlex.quote(system_prompt)}"
        success = self.brain.restart(full_cmd, cwd=brain_cwd)
        if success:
            self.slack.post_message(format_brain_restarted(self.brain.restart_count))
```

Replace with:

```python
    def check_brain(self):
        """Check brain health, restart if needed."""
        if not self.brain.needs_restart():
            return
        brain_cwd = self.config.get("brain_cwd", os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
        prompt_path = os.path.join(brain_cwd, "src", "brain", "system_prompt.md")
        try:
            with open(prompt_path) as f:
                system_prompt = f.read()
        except FileNotFoundError:
            logger.error(f"Brain system prompt not found: {prompt_path}")
            return
        success = self.brain.restart(system_prompt, cwd=brain_cwd)
        if success:
            self.slack.post_message(format_brain_restarted(self.brain.restart_count))
```

**Step 6: Update main() function to use BrainClient**

In the `main()` function, find:

```python
    brain = BrainMonitor(tmux_manager=tmux)
```

Replace with:

```python
    brain = BrainClient()

    # Start brain
    brain_cwd = config.get("brain_cwd", os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
    prompt_path = os.path.join(brain_cwd, "src", "brain", "system_prompt.md")
    try:
        with open(prompt_path) as f:
            system_prompt = f.read()
        brain.start(system_prompt, cwd=brain_cwd)
        logger.info("Brain SDK client started")
    except FileNotFoundError:
        logger.warning(f"Brain system prompt not found: {prompt_path} — brain will start on first check_brain()")
```

Update the daemon construction call — find:

```python
    daemon = TronDaemon(
        config=config, slack=slack, socket_handler=socket_handler,
        registry=registry, tmux_manager=tmux, brain_monitor=brain,
    )
```

Replace with:

```python
    daemon = TronDaemon(
        config=config, slack=slack, socket_handler=socket_handler,
        registry=registry, tmux_manager=tmux, brain=brain,
    )
```

**Step 7: Add brain shutdown to cleanup**

Find the shutdown section at the end of `main()`:

```python
    conn.close()
    if socket_handler:
        socket_handler.stop()
```

Replace with:

```python
    brain.shutdown()
    conn.close()
    if socket_handler:
        socket_handler.stop()
```

**Step 8: Run full test suite**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && python3 -m pytest tests/ -v
```

Expected: 80 passed

**Step 9: Stage changes**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && git add src/tron/main.py
```
