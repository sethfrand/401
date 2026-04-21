# Brain Liveness Timeout and Observability Design

> **Created:** 2026-02-28
> **Status:** Design Complete

## Summary

The brain subprocess can be alive (thread running, `_running=True`) but completely unresponsive — producing zero output while the daemon thinks it's healthy. This happens because `needs_restart()` only checks `is_alive()` (thread status), not whether the brain is actually responding to messages. The existing `_last_response_time` field is tracked but never read by `needs_restart()`.

Additionally, `_brain_session()` has zero internal logging. When the brain goes silent, we cannot determine whether it was an API hang, a stuck tool call, rate limiting, or context compaction failure — all we see is "brain stopped responding."

This design fixes both: add a message-triggered timeout to `needs_restart()` and add structured logging at key lifecycle points in `_brain_session()`.

## Architecture

Two changes to `BrainClient`:

1. **Timeout-based liveness**: Track when a message was last sent to the brain (`_last_message_time`). The timeout fires only when a message was sent but no response came back within `timeout_seconds` (300s). If the brain is idle (no pending messages), the timeout never fires. This prevents aggressive restarts of a brain that's simply waiting for work.

2. **Structured logging**: Add `logger.info()` at four points in the session lifecycle: session start, message received from daemon, response received from API, and timeout detection. This provides a complete trace for post-mortem analysis of future silent failures.

## Components

### BrainClient Changes (`src/tron/brain_client.py`)

**New field in `__init__`:**
```python
self._last_message_time: float = 0.0
```

**Updated `send_message()`:**
```python
def send_message(self, text: str) -> bool:
    if not self._running or self._loop is None or self._message_queue is None:
        return False
    self._last_message_time = time.time()
    asyncio.run_coroutine_threadsafe(
        self._message_queue.put(text), self._loop
    )
    return True
```

**Updated `needs_restart()`:**
```python
def needs_restart(self) -> bool:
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

**Added logging in `_brain_session()`:**
```python
async def _brain_session(self, ...):
    ...
    logger.info("Brain session started")

    async def message_generator():
        while self._running:
            try:
                msg = await asyncio.wait_for(...)
                logger.info(f"Brain received message ({len(msg)} chars)")
                yield ...
            except asyncio.TimeoutError:
                continue

    async for message in query(...):
        if isinstance(message, AssistantMessage):
            ...
            if text_parts:
                ...
                logger.info(f"Brain response received ({len(full_text)} chars)")
```

### Test Changes (`tests/test_brain_client.py`)

**New test class `TestBrainLivenessTimeout`:**

- `test_needs_restart_returns_true_on_timeout`: Set `_last_message_time` ahead of `_last_response_time` by more than `timeout_seconds`, verify returns True
- `test_needs_restart_returns_false_when_idle`: Set `_last_message_time = 0` (no messages sent), verify returns False even after long time
- `test_needs_restart_returns_false_when_response_recent`: Set `_last_response_time` after `_last_message_time`, verify returns False
- `test_send_message_updates_last_message_time`: Call `send_message()`, verify `_last_message_time` is updated

## Data Flow

1. User sends message via Slack → daemon's `poll_slack_commands()` → `brain.send_message(text)`
2. `send_message()` sets `_last_message_time = time.time()`, queues message
3. `message_generator()` picks it up → logs "Brain received message" → yields to `query()`
4. `query()` sends to API → API responds → loop yields `AssistantMessage`
5. Handler logs "Brain response received", sets `_last_response_time`, puts text in queue
6. Daemon's `poll_brain_responses()` picks it up → posts to Slack

**Failure path (timeout):**
1. Steps 1-3 happen normally
2. Step 4 hangs — API doesn't respond, SDK gets stuck, etc.
3. `_last_message_time` is set but `_last_response_time` stays stale
4. On next `check_brain()` call (every 15s in daemon loop), `needs_restart()` checks:
   - `_last_message_time > _last_response_time`? Yes — message pending
   - `time.time() - _last_message_time > 300`? After 5 minutes, yes
5. `needs_restart()` logs warning and returns True
6. `check_brain()` triggers `restart()` → brain recovers

## Error Handling

No new error paths. The timeout condition feeds into the existing restart mechanism (`check_brain()` → `restart()` → `shutdown()` + `start(continue_session=True)`). The warning log captures the event for post-mortem analysis.

If the restarted brain also gets stuck, the cycle repeats — same as the existing crash-and-restart behavior, but now it actually triggers for silent failures instead of only for thread deaths.

## Testing Strategy

### Unit Tests (`tests/test_brain_client.py`)

**Timeout detection (TDD):**
- `test_needs_restart_returns_true_on_timeout`: Simulate message sent 600s ago with no response since — returns True
- `test_needs_restart_returns_false_when_idle`: No messages sent (`_last_message_time = 0`) — returns False
- `test_needs_restart_returns_false_when_response_recent`: Response came after message — returns False
- `test_send_message_updates_last_message_time`: Verify send_message() sets the timestamp

All tests manipulate internal state directly without needing a live SDK session.

**No tests for logging** — logging is observability, not behavioral logic.

### Integration Testing
- Via `make run` — verify brain recovers after 5+ minutes of silence
- Check daemon logs for "Brain timeout:" warning message

## Implementation Notes

- `_last_message_time` must be set BEFORE `run_coroutine_threadsafe()` in `send_message()` to avoid a race where the message is delivered and responded to before the timestamp is set
- The timeout uses `_last_message_time`, not `_last_response_time`, as the base for the 5-minute window. This means the clock starts when the user sends a message, not when the brain last spoke.
- The `timeout_seconds` parameter (default 300) is already configurable via `__init__`. No new config needed.
- Logging uses existing `logger = logging.getLogger("tron.brain")` — no new logger setup
