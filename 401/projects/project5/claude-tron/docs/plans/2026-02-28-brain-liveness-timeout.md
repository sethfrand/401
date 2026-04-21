# Brain Liveness Timeout and Observability Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use robertpowers:executing-plans to implement this plan task-by-task.

**Goal:** Add message-triggered timeout to `needs_restart()` so the brain recovers from silent failures, and add structured logging to `_brain_session()` for post-mortem analysis.

**Architecture:** Track `_last_message_time` in `send_message()`. The timeout fires only when a message was sent but no response came back within `timeout_seconds` (300s). If the brain is idle (no pending messages), the timeout never fires. Structured logging at four points in `_brain_session()` provides a complete trace of brain lifecycle events.

**Tech Stack:** Python stdlib (`time`, `logging`), Claude Agent SDK

---

## Task 1: Timeout-Based Liveness Detection (TDD)

**Files:**
- Modify: `tests/test_brain_client.py` (add TestBrainLivenessTimeout class after line 128)
- Modify: `src/tron/brain_client.py` (add `_last_message_time` field, update `send_message()`, update `needs_restart()`)

**Step 1: Write tests (RED)**

Add `TestBrainLivenessTimeout` class after the existing `TestBrainBufferAndMemory` class at the end of `tests/test_brain_client.py`:

```python
class TestBrainLivenessTimeout:
    def test_needs_restart_returns_true_on_timeout(self):
        """Needs restart when message sent but no response within timeout."""
        client = BrainClient(timeout_seconds=300)
        client._running = True
        client._thread = threading.Thread()  # fake alive thread
        client._thread.start = lambda: None
        # Simulate: message sent 600s ago, last response was before that
        client._last_message_time = time.time() - 600
        client._last_response_time = client._last_message_time - 10
        assert client.needs_restart() is True

    def test_needs_restart_returns_false_when_idle(self):
        """No restart needed when no messages have been sent."""
        client = BrainClient(timeout_seconds=300)
        client._running = True
        client._thread = threading.Thread()
        client._thread.start = lambda: None
        # _last_message_time = 0 means no messages sent
        client._last_message_time = 0.0
        client._last_response_time = 0.0
        assert client.needs_restart() is False

    def test_needs_restart_returns_false_when_response_recent(self):
        """No restart needed when response came after last message."""
        client = BrainClient(timeout_seconds=300)
        client._running = True
        client._thread = threading.Thread()
        client._thread.start = lambda: None
        # Response came after message — brain is responsive
        client._last_message_time = time.time() - 600
        client._last_response_time = client._last_message_time + 5
        assert client.needs_restart() is False

    def test_send_message_updates_last_message_time(self):
        """send_message() sets _last_message_time before queuing."""
        client = BrainClient()
        client._running = True
        client._loop = asyncio.new_event_loop()
        client._message_queue = asyncio.Queue()
        before = time.time()
        client.send_message("test")
        after = time.time()
        assert before <= client._last_message_time <= after
        client._loop.close()
```

Add `import threading` and `import asyncio` to the top of the test file (after existing imports).

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && python3 -m pytest tests/test_brain_client.py::TestBrainLivenessTimeout -v
```

Expected: FAIL — `AttributeError: 'BrainClient' object has no attribute '_last_message_time'`

**Step 2: Implement timeout logic (GREEN)**

In `src/tron/brain_client.py`:

1. Add `_last_message_time` field in `__init__` (after `_last_response_time` on line 70):
```python
self._last_message_time: float = 0.0
```

2. Update `send_message()` to set timestamp BEFORE queuing (line 169, before `asyncio.run_coroutine_threadsafe`):
```python
def send_message(self, text: str) -> bool:
    """Send a message to the brain. Thread-safe."""
    if not self._running or self._loop is None or self._message_queue is None:
        return False
    self._last_message_time = time.time()
    asyncio.run_coroutine_threadsafe(
        self._message_queue.put(text), self._loop
    )
    return True
```

3. Update `needs_restart()` with timeout check:
```python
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
```

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && python3 -m pytest tests/test_brain_client.py -v
```

Expected: 25 passed (21 existing + 4 new)

**Step 3: Run full test suite**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && python3 -m pytest tests/ -v
```

Expected: 97 passed (or current count — no regressions)

**Step 4: Stage changes**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && git add tests/test_brain_client.py src/tron/brain_client.py
```

Expected: Changes staged

---

## Task 2: Structured Logging in Brain Session

**Files:**
- Modify: `src/tron/brain_client.py` (add `logger.info()` calls in `_brain_session()`)

No tests required: logging is observability infrastructure, not behavioral logic. Testing log output couples tests to formatting details and creates brittle assertions.

**Step 1: Add logging to `_brain_session()`**

In `src/tron/brain_client.py`, add three `logger.info()` calls inside `_brain_session()`:

1. After the `options = ClaudeAgentOptions(...)` block (around line 139), add:
```python
logger.info("Brain session started")
```

2. Inside `message_generator()`, after `msg = await asyncio.wait_for(...)` (around line 145), add:
```python
logger.info(f"Brain received message ({len(msg)} chars)")
```

3. Inside the `async for message in query()` loop, after `self._last_response_time = time.time()` (around line 163), add:
```python
logger.info(f"Brain response received ({len(full_text)} chars)")
```

**Step 2: Run full test suite**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && python3 -m pytest tests/ -v
```

Expected: 97 passed (or current count — no regressions)

**Step 3: Stage changes**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && git add src/tron/brain_client.py
```

Expected: Changes staged
