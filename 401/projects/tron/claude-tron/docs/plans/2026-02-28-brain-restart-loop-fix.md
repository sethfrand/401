# Brain Restart Loop Fix Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use robertpowers:executing-plans to implement this plan task-by-task.

**Goal:** Fix the brain restart loop by resetting timing state after restart, adding a circuit breaker to cap restarts, and correcting misleading notification text.

**Architecture:** Three targeted changes to `brain_client.py`, `notifications.py`, and `main.py`. Timer reset prevents the stale `_last_message_time` from re-triggering `needs_restart()`. Circuit breaker uses a rolling timestamp window to cap restarts at 3 per 10 minutes. Honest notification replaces "State recovered from snapshot" with accurate text.

**Tech Stack:** Python 3, pytest, threading (for test helpers)

---

## Task 1: Timer Reset in BrainClient.restart() (TDD)

**Files:**
- Modify: `tests/test_brain_client.py` (add tests to TestBrainLivenessTimeout class)
- Modify: `src/tron/brain_client.py:294-304` (restart method)

**Step 1: Write tests for timer reset (RED)**

Add to `tests/test_brain_client.py`, inside the `TestBrainLivenessTimeout` class, after the existing `test_send_message_updates_last_message_time` method:

```python
    def test_restart_resets_timing_state(self):
        """restart() clears _last_message_time and _last_response_time to prevent stale timeout."""
        client = self._make_alive_client(timeout_seconds=300)
        # Simulate: message sent, response received, then stale state
        client._last_message_time = time.time() - 600
        client._last_response_time = client._last_message_time - 10
        # Mock start() to avoid real SDK session
        client.start = lambda *a, **kw: setattr(client, '_running', True)
        client.restart("test prompt")
        assert client._last_message_time == 0.0
        assert client._last_response_time == 0.0
        client._stop_event.set()

    def test_needs_restart_false_after_restart(self):
        """needs_restart() returns False immediately after restart() resets timing."""
        client = self._make_alive_client(timeout_seconds=300)
        # Simulate stale timing state that would trigger restart
        client._last_message_time = time.time() - 600
        client._last_response_time = client._last_message_time - 10
        assert client.needs_restart() is True  # Confirm it would trigger
        # Mock start() to keep the client alive
        original_thread = client._thread
        original_stop = client._stop_event
        def fake_start(*a, **kw):
            client._running = True
            client._thread = original_thread
        client.start = fake_start
        client.restart("test prompt")
        assert client.needs_restart() is False
        original_stop.set()
```

**Step 2: Run tests to verify RED**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && python3 -m pytest tests/test_brain_client.py::TestBrainLivenessTimeout -v
```

Expected: 2 new tests FAIL — `_last_message_time` is not `0.0` after `restart()`, and `needs_restart()` still returns `True`.

**Step 3: Implement timer reset in restart()**

In `src/tron/brain_client.py`, modify the `restart()` method to reset timing state after `shutdown()`:

```python
    def restart(self, system_prompt: str, cwd: str | None = None) -> bool:
        """Restart the brain session."""
        self.shutdown()
        self._last_message_time = 0.0
        self._last_response_time = 0.0
        self.start(system_prompt, cwd)
        if self.is_alive():
            self.restart_count += 1
            self._last_restart_time = time.time()
            logger.info(f"Brain restarted (count: {self.restart_count})")
            return True
        logger.error("Failed to restart brain session")
        return False
```

**Step 4: Run tests to verify GREEN**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && python3 -m pytest tests/test_brain_client.py::TestBrainLivenessTimeout -v
```

Expected: All tests in TestBrainLivenessTimeout pass (6 total: 4 existing + 2 new).

**Step 5: Run full test suite**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && python3 -m pytest tests/ -v
```

Expected: All tests pass (no regressions).

**Step 6: Stage changes**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && git add tests/test_brain_client.py src/tron/brain_client.py
```

Expected: Changes staged.

---

## Task 2: Circuit Breaker in BrainClient (TDD)

**Files:**
- Modify: `tests/test_brain_client.py` (add new TestCircuitBreaker class)
- Modify: `src/tron/brain_client.py:71-90` (__init__) and `src/tron/brain_client.py:294-304` (restart)

**Step 1: Write tests for circuit breaker (RED)**

Add a new test class to `tests/test_brain_client.py`, after the existing `TestBrainLivenessTimeout` class:

```python
class TestCircuitBreaker:
    """Circuit breaker prevents infinite restart loops."""

    def test_circuit_breaker_false_with_no_restarts(self):
        """circuit_breaker_tripped() returns False with no restart history."""
        client = BrainClient()
        assert client.circuit_breaker_tripped() is False

    def test_circuit_breaker_false_under_limit(self):
        """circuit_breaker_tripped() returns False when restarts under max_restarts."""
        client = BrainClient()
        client._restart_timestamps = [time.time() - 60, time.time() - 30]
        assert client.circuit_breaker_tripped() is False

    def test_circuit_breaker_true_at_limit(self):
        """circuit_breaker_tripped() returns True when restarts reach max_restarts."""
        client = BrainClient()
        now = time.time()
        client._restart_timestamps = [now - 120, now - 60, now - 10]
        assert client.circuit_breaker_tripped() is True

    def test_circuit_breaker_prunes_old_timestamps(self):
        """Timestamps outside restart_window_seconds are pruned."""
        client = BrainClient()
        old = time.time() - client.restart_window_seconds - 100
        client._restart_timestamps = [old, old - 50, old - 100]
        assert client.circuit_breaker_tripped() is False
        assert len(client._restart_timestamps) == 0

    def test_restart_records_timestamp(self):
        """restart() appends to _restart_timestamps on success."""
        client = BrainClient()
        client._running = True
        # Mock start() to avoid real SDK
        original_thread = None
        def fake_start(*a, **kw):
            client._running = True
            stop = threading.Event()
            client._thread = threading.Thread(target=stop.wait, daemon=True)
            client._thread.start()
            client._stop_event = stop
        client.start = fake_start
        assert len(client._restart_timestamps) == 0
        client.restart("test prompt")
        assert len(client._restart_timestamps) == 1
        client._stop_event.set()

    def test_circuit_breaker_defaults(self):
        """Default max_restarts=3 and restart_window_seconds=600."""
        client = BrainClient()
        assert client.max_restarts == 3
        assert client.restart_window_seconds == 600
```

**Step 2: Run tests to verify RED**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && python3 -m pytest tests/test_brain_client.py::TestCircuitBreaker -v
```

Expected: Tests FAIL — `circuit_breaker_tripped` method doesn't exist, `_restart_timestamps` not defined, `max_restarts` not defined.

**Step 3: Implement circuit breaker**

In `src/tron/brain_client.py`, add to `__init__()` after `self._ollama_mcp_path`:

```python
        self.max_restarts = 3
        self.restart_window_seconds = 600  # 10 minutes
        self._restart_timestamps: list[float] = []
```

Add new method after `needs_restart()`:

```python
    def circuit_breaker_tripped(self) -> bool:
        """Check if too many restarts have occurred in the time window."""
        now = time.time()
        self._restart_timestamps = [
            t for t in self._restart_timestamps
            if now - t < self.restart_window_seconds
        ]
        return len(self._restart_timestamps) >= self.max_restarts
```

In `restart()`, after `self.restart_count += 1`, add:

```python
            self._restart_timestamps.append(time.time())
```

**Step 4: Run tests to verify GREEN**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && python3 -m pytest tests/test_brain_client.py::TestCircuitBreaker -v
```

Expected: All 6 circuit breaker tests pass.

**Step 5: Run full test suite**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && python3 -m pytest tests/ -v
```

Expected: All tests pass.

**Step 6: Stage changes**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && git add tests/test_brain_client.py src/tron/brain_client.py
```

Expected: Changes staged.

---

## Task 3: Notification Updates (TDD)

**Files:**
- Modify: `tests/test_notifications.py` (update existing test, add new test)
- Modify: `src/tron/notifications.py:42-46` (format_brain_restarted) and add new function

**Step 1: Write tests for updated notifications (RED)**

In `tests/test_notifications.py`, update the import to include the new function and modify the test class:

Update import line to add `format_brain_circuit_breaker`:
```python
from tron.notifications import (
    format_worker_spawned,
    format_worker_completed,
    format_worker_failed,
    format_heartbeat,
    format_brain_restarted,
    format_brain_circuit_breaker,
    format_objective_received,
    format_task_progress,
)
```

Replace the existing `test_brain_restarted` test and add new tests after it in `TestSystemNotifications`:

```python
    def test_brain_restarted_no_snapshot_claim(self):
        """format_brain_restarted must not claim snapshot recovery."""
        msg = format_brain_restarted(restart_count=2)
        assert "snapshot" not in msg.lower()

    def test_brain_restarted_honest_messaging(self):
        """format_brain_restarted must mention context loss."""
        msg = format_brain_restarted(restart_count=2)
        assert "context lost" in msg.lower() or "fresh session" in msg.lower()
        assert "2" in msg

    def test_circuit_breaker_notification(self):
        """format_brain_circuit_breaker includes restart count and limit."""
        msg = format_brain_circuit_breaker(restart_count=5, max_restarts=3, window_seconds=600)
        assert "5" in msg
        assert "3" in msg
        assert "circuit breaker" in msg.lower() or "paused" in msg.lower()
```

**Step 2: Run tests to verify RED**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && python3 -m pytest tests/test_notifications.py -v
```

Expected: Import error for `format_brain_circuit_breaker`, and `test_brain_restarted_no_snapshot_claim` fails because current text contains "snapshot".

**Step 3: Implement notification changes**

In `src/tron/notifications.py`, replace `format_brain_restarted()` (lines 42-46):

```python
def format_brain_restarted(restart_count: int) -> str:
    return (
        f"*Brain Restarted* (context limit reached)\n"
        f"Fresh session started — previous context lost. Restart count: {restart_count}"
    )
```

Add new function after it:

```python
def format_brain_circuit_breaker(restart_count: int, max_restarts: int, window_seconds: int) -> str:
    return (
        f"*Brain Circuit Breaker Tripped*\n"
        f"{restart_count} restarts detected (limit: {max_restarts} per {window_seconds // 60} min).\n"
        f"Brain paused. Manual restart required."
    )
```

**Step 4: Run tests to verify GREEN**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && python3 -m pytest tests/test_notifications.py -v
```

Expected: All notification tests pass.

**Step 5: Stage changes**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && git add tests/test_notifications.py src/tron/notifications.py
```

Expected: Changes staged.

---

## Task 4: Daemon Circuit Breaker Integration

**Files:**
- Modify: `src/tron/main.py:22-26` (imports) and `src/tron/main.py:86-98` (__init__) and `src/tron/main.py:189-203` (check_brain)

No tests required: `main.py` has no test file (`test_main.py` doesn't exist). The daemon's `check_brain()` method is an integration point that calls `brain.circuit_breaker_tripped()` (tested in Task 2) and `format_brain_circuit_breaker()` (tested in Task 3). The daemon itself is tested via `make run` integration testing.

**Step 1: Add import for format_brain_circuit_breaker**

In `src/tron/main.py`, update the notifications import (line 22-26) to include `format_brain_circuit_breaker`:

```python
from tron.notifications import (
    format_worker_spawned, format_worker_completed, format_worker_failed,
    format_heartbeat, format_brain_restarted, format_brain_circuit_breaker,
    format_objective_received,
    format_task_progress, format_plan_ready, format_blocked,
)
```

**Step 2: Add `_brain_paused` to TronDaemon.__init__**

In `src/tron/main.py`, add `self._brain_paused = False` to `TronDaemon.__init__()` after `self._paused = False` (line 95):

```python
        self._brain_paused = False
```

**Step 3: Add circuit breaker check to check_brain()**

In `src/tron/main.py`, replace the `check_brain()` method (lines 189-203):

```python
    def check_brain(self):
        """Check brain health, restart if needed."""
        if self._brain_paused:
            return
        if not self.brain.needs_restart():
            return
        if self.brain.circuit_breaker_tripped():
            self._brain_paused = True
            self.slack.post_message(format_brain_circuit_breaker(
                self.brain.restart_count,
                self.brain.max_restarts,
                self.brain.restart_window_seconds,
            ))
            logger.error(
                f"Brain circuit breaker tripped: {self.brain.restart_count} restarts. "
                f"Brain paused until manual intervention."
            )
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

**Step 4: Run full test suite**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && python3 -m pytest tests/ -v
```

Expected: All tests pass (no regressions — main.py isn't directly tested).

**Step 5: Stage changes**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && git add src/tron/main.py
```

Expected: Changes staged.
