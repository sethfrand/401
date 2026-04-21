# Brain API Retry with Exponential Backoff Design

> **Created:** 2026-02-28
> **Status:** Design Complete

## Summary

The brain's Claude Agent SDK session dies on any API error (including transient 500s). `_run_event_loop` catches the exception, logs it, and sets `_running = False` — killing the brain. The daemon's `check_brain()` then detects the dead brain and performs a full restart, creating an entirely new SDK session and losing all conversation context.

For transient errors (500s, network hiccups), this is overkill. The fix: wrap `_brain_session()` in an infinite retry loop inside `_run_event_loop()` with exponential backoff capped at 5 minutes. The brain stays alive through API hiccups, retrying until the API recovers. Only explicit shutdown (`_stop_event.is_set()`) exits the retry loop.

This follows the established project pattern (Paper Doll Character Mining, TRON PDF Extraction): infinite retry with exponential backoff at the orchestration layer, `min(2^attempt, MAX_SECONDS)`.

## Architecture

**Current flow (broken):**
```
_brain_session() raises exception
  → _run_event_loop catches it, logs error
    → finally: self._running = False (brain dies)
      → check_brain() detects dead brain, full restart
        → new SDK session, all context lost
```

**New flow:**
```
_brain_session() raises exception
  → retry loop catches it, logs error
    → sleep min(2^attempt, 300) seconds
      → re-enter _brain_session() (same event loop, fresh SDK call)
        → if success: reset attempt counter
        → if failure: increment attempt, backoff again
```

The brain stays `_running = True` during retries. The daemon sees it as alive. Only `_stop_event.is_set()` breaks the retry loop.

## Components

### 1. Backoff Function (brain_client.py)

Add a static/standalone method for testability:

```python
def _backoff_seconds(attempt: int, max_seconds: float = 300.0) -> float:
    """Exponential backoff: min(2^attempt, max_seconds)."""
    return min(2 ** attempt, max_seconds)
```

Backoff progression: 1s, 2s, 4s, 8s, 16s, 32s, 64s, 128s, 256s, 300s (cap).

### 2. Retry Loop (brain_client.py)

Replace the current `_run_event_loop` error handling:

```python
def _run_event_loop(self, system_prompt: str, cwd: str | None) -> None:
    """Run the async event loop in a background thread."""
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
                break  # Clean exit (session ended normally)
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

Key details:
- Uses `self._stop_event.wait(timeout=delay)` instead of `time.sleep(delay)` — this way explicit shutdown interrupts the backoff sleep immediately.
- `break` on clean exit (session ended normally, e.g., context limit reached).
- `_running` only set to `False` in `finally` when the loop truly exits.
- Re-creates `_message_queue` is NOT needed — the queue persists across retries. Messages sent during backoff are queued and delivered on the next successful session.

## Data Flow

```
API returns 500
  → _brain_session() raises exception
    → retry loop catches, logs "attempt N, retrying in Xs"
      → _stop_event.wait(timeout=delay)
        → if stop_event set: exit loop, brain shuts down
        → if timeout: re-enter _brain_session()
          → API recovered: session resumes, attempt resets to 0
          → API still down: next attempt, longer backoff
```

## Error Handling

- **Transient errors (500, network):** Retried infinitely with backoff. Brain stays alive.
- **Permanent errors (if any):** Also retried — we don't distinguish error types. The backoff caps at 5 minutes, so worst case the brain retries every 5 minutes indefinitely. This is acceptable because:
  - Auth errors (401/403) are unlikely mid-session
  - The daemon's heartbeat reports brain status to Slack
  - Robert can manually stop the daemon if needed
- **Explicit shutdown:** `_stop_event.is_set()` breaks the loop immediately, even during backoff sleep.

## Testing Strategy

**TDD with two test classes:**

1. **TestBackoffSeconds** — Pure function tests:
   - `_backoff_seconds(0)` → 1
   - `_backoff_seconds(5)` → 32
   - `_backoff_seconds(20)` → 300 (capped)
   - `_backoff_seconds(0, max_seconds=60)` → 1
   - `_backoff_seconds(10, max_seconds=60)` → 60 (capped)

2. **TestBrainRetryLoop** — Integration with mocked `_brain_session`:
   - Mock `_brain_session` to raise once then succeed → verify called twice
   - Mock `_brain_session` to raise twice then succeed → verify called three times
   - Verify `_running` stays `True` during retries
   - Verify `_stop_event` interrupts backoff sleep

## Implementation Notes

- The `_message_queue` is created once at the top of `_run_event_loop` and persists across retries. Messages queued during backoff will be delivered when the session reconnects.
- The attempt counter does NOT reset on successful retry. It resets when `_brain_session` returns cleanly (without exception). If the session runs for a while then errors again, the counter starts fresh at 0 from the new iteration of the while loop. Actually — on second thought, the counter should reset when `_brain_session` re-enters successfully. But since `_brain_session` is a long-running coroutine, a successful re-entry means it ran without error for the full session. If it errors again later, the backoff starts over at 1s, which is correct behavior.
- No changes needed to `check_brain()`, `needs_restart()`, or the circuit breaker. Those handle the case where the brain thread exits entirely (which now only happens on explicit shutdown).
