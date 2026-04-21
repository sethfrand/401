# Brain API Retry with Exponential Backoff Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use robertpowers:executing-plans to implement this plan task-by-task.

**Goal:** Add infinite retry with exponential backoff to the brain's event loop so transient API errors (500s) don't kill the brain session.

**Architecture:** Extract `_backoff_seconds()` as a testable pure function. Replace the current try/except/finally in `_run_event_loop()` with a while loop that retries `_brain_session()` on exception, sleeping with exponential backoff capped at 300s. Uses `_stop_event.wait(timeout=delay)` for interruptible sleep.

**Tech Stack:** Python, asyncio, threading

---

## Task 1: Backoff and Retry Tests (TDD — RED then GREEN)

**Files:**
- Modify: `tests/test_brain_client.py` (add TestBackoffSeconds and TestBrainRetryLoop classes)
- Modify: `src/tron/brain_client.py` (add `_backoff_seconds()` function and update `_run_event_loop()`)

**Step 1: Write backoff tests (RED)**

Add to `tests/test_brain_client.py`, after the existing import line `from tron.brain_client import BrainClient`, update the import to also import `_backoff_seconds`:

```python
from tron.brain_client import BrainClient, _backoff_seconds
```

Add new test class after `TestCircuitBreaker`:

```python
class TestBackoffSeconds:
    """Exponential backoff calculation."""

    def test_first_attempt_is_one_second(self):
        assert _backoff_seconds(0) == 1

    def test_fifth_attempt_is_32_seconds(self):
        assert _backoff_seconds(5) == 32

    def test_caps_at_max_seconds(self):
        assert _backoff_seconds(20) == 300

    def test_custom_max_seconds(self):
        assert _backoff_seconds(10, max_seconds=60) == 60

    def test_below_custom_max(self):
        assert _backoff_seconds(3, max_seconds=60) == 8
```

**Step 2: Run tests to verify RED**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && python3 -m pytest tests/test_brain_client.py::TestBackoffSeconds -v
```

Expected: FAIL with `ImportError: cannot import name '_backoff_seconds'`

**Step 3: Implement _backoff_seconds (GREEN)**

In `src/tron/brain_client.py`, add the function BEFORE the `BrainClient` class definition (after the `logger = ...` line, around line 17):

```python
def _backoff_seconds(attempt: int, max_seconds: float = 300.0) -> float:
    """Exponential backoff: min(2^attempt, max_seconds)."""
    return min(2 ** attempt, max_seconds)
```

**Step 4: Run backoff tests to verify GREEN**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && python3 -m pytest tests/test_brain_client.py::TestBackoffSeconds -v
```

Expected: 5/5 pass

**Step 5: Write retry loop tests (RED)**

Add new test class after `TestBackoffSeconds` in `tests/test_brain_client.py`:

```python
class TestBrainRetryLoop:
    """_run_event_loop retries on exception with backoff."""

    def test_retries_on_exception(self):
        """_run_event_loop retries _brain_session when it raises."""
        client = BrainClient()
        call_count = 0

        async def fake_brain_session(prompt, cwd):
            nonlocal call_count
            call_count += 1
            if call_count < 3:
                raise RuntimeError("API Error: 500")
            # Third call succeeds — simulate clean exit

        client._brain_session = fake_brain_session
        client._run_event_loop("test prompt", None)
        assert call_count == 3

    def test_stays_running_during_retry(self):
        """_running stays True while retrying."""
        client = BrainClient()
        running_during_retry = []

        async def fake_brain_session(prompt, cwd):
            if len(running_during_retry) == 0:
                running_during_retry.append(client._running)
                raise RuntimeError("API Error: 500")
            running_during_retry.append(client._running)

        client._brain_session = fake_brain_session
        client._run_event_loop("test prompt", None)
        assert all(running_during_retry)

    def test_stop_event_interrupts_backoff(self):
        """Setting _stop_event during backoff exits the loop."""
        client = BrainClient()
        call_count = 0

        async def fake_brain_session(prompt, cwd):
            nonlocal call_count
            call_count += 1
            if call_count == 1:
                # Schedule stop after first failure
                client._stop_event.set()
            raise RuntimeError("API Error: 500")

        client._brain_session = fake_brain_session
        client._run_event_loop("test prompt", None)
        assert call_count == 1
        assert client._running is False
```

**Step 6: Run retry tests to verify RED**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && python3 -m pytest tests/test_brain_client.py::TestBrainRetryLoop -v
```

Expected: FAIL (current `_run_event_loop` doesn't retry — it catches exception and exits)

**Step 7: Implement retry loop in _run_event_loop (GREEN)**

Replace the current `_run_event_loop` method in `src/tron/brain_client.py` (lines 169-182):

```python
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
                        self._brain_session(system_prompt, cwd)
                    )
                    break  # Clean exit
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
```

**Step 8: Run all retry tests to verify GREEN**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && python3 -m pytest tests/test_brain_client.py::TestBrainRetryLoop tests/test_brain_client.py::TestBackoffSeconds -v
```

Expected: 8/8 pass (5 backoff + 3 retry)

**Step 9: Run full test suite**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && python3 -m pytest tests/ -v
```

Expected: All tests pass (169 existing + 8 new = 177)

**Step 10: Stage changes**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && git add src/tron/brain_client.py tests/test_brain_client.py
```

Expected: Changes staged.
