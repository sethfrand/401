# Brain Restart Loop Fix Design

> **Created:** 2026-02-28
> **Status:** Design Complete

## Summary

The brain daemon enters an infinite restart loop when it times out waiting for a brain response. The root cause is that `_last_message_time` is never reset after a restart, causing `needs_restart()` to immediately re-trigger on the stale timestamp. Combined with the absence of a circuit breaker, this produces unbounded restarts (42 observed in 11 minutes during production testing).

This design fixes both bugs and corrects the misleading "State recovered from snapshot" notification text.

## Root Cause Analysis

### Bug 1: Stale Timing State

**Flow:**
1. `send_message()` sets `_last_message_time = time.time()` (brain_client.py:258)
2. Brain doesn't respond within `timeout_seconds` (300s)
3. `needs_restart()` returns True because `now - _last_message_time > timeout_seconds`
4. `check_brain()` calls `restart()` → `shutdown()` → `start()`
5. `restart()` does NOT reset `_last_message_time` or `_last_response_time`
6. Next poll: `needs_restart()` checks same stale `_last_message_time` → still > timeout → restart again
7. Loop continues forever

**Evidence from logs:**
```
17:40:04 Brain timeout: no response in 300s after message sent at 1772325304
17:40:14 Brain restarted (count: 1)
17:40:29 Brain timeout: no response in 326s after message sent at 1772325304
17:40:29 Brain restarted (count: 2)
... (42 total restarts, timestamp 1772325304 never changes)
```

### Bug 2: No Circuit Breaker

- `restart_count` increments at brain_client.py:299 but nothing reads it to limit restarts
- `check_brain()` in main.py:189-203 restarts unconditionally every poll cycle
- No max restart count, no cooldown, no backoff

### Bug 3: Misleading Notification

- `format_brain_restarted()` in notifications.py:42-46 says "State recovered from snapshot"
- No snapshot capture or restore is implemented
- DB columns `state_snapshot_path`, `session_active` exist but are unused

## Architecture

### Approach: Timer Reset + Circuit Breaker + Honest Messaging

Three targeted changes with no architectural restructuring:

1. **Timer reset in `restart()`** — Clear `_last_message_time` and `_last_response_time` to `0.0` after calling `shutdown()`, before the new session starts responding. This ensures `needs_restart()` won't trigger on stale timestamps.

2. **Circuit breaker in `check_brain()`** — Track restart timestamps in a rolling window. If more than `max_restarts` (default: 3) occur within `restart_window_seconds` (default: 600), pause the brain and alert the operator via Slack. The daemon continues running (worker monitoring, Slack commands) but stops attempting brain restarts until manually unpaused.

3. **Honest notification** — Replace "State recovered from snapshot" with accurate text describing what actually happens: fresh session, context lost.

## Components

### 1. BrainClient.restart() — Timer Reset

**File:** `src/tron/brain_client.py`

After `self.shutdown()` and before `self.start()`, reset timing state:
```python
self._last_message_time = 0.0
self._last_response_time = 0.0
```

This ensures:
- `needs_restart()` condition `_last_message_time > _last_response_time` is False (both are 0.0)
- The new brain gets a clean slate for timeout tracking
- The next `send_message()` will set a fresh `_last_message_time`

### 2. BrainClient — Circuit Breaker State

**File:** `src/tron/brain_client.py`

Add to `__init__`:
```python
self.max_restarts = 3
self.restart_window_seconds = 600  # 10 minutes
self._restart_timestamps: list[float] = []
```

Add method:
```python
def circuit_breaker_tripped(self) -> bool:
    """Check if too many restarts have occurred in the time window."""
    now = time.time()
    # Prune timestamps outside the window
    self._restart_timestamps = [
        t for t in self._restart_timestamps
        if now - t < self.restart_window_seconds
    ]
    return len(self._restart_timestamps) >= self.max_restarts
```

In `restart()`, after successful restart:
```python
self._restart_timestamps.append(time.time())
```

### 3. TronDaemon.check_brain() — Circuit Breaker Integration

**File:** `src/tron/main.py`

Before calling `self.brain.restart()`, check the circuit breaker:
```python
if self.brain.circuit_breaker_tripped():
    if not self._brain_paused:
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
```

Add `self._brain_paused = False` to daemon `__init__` and check it at the top of `check_brain()`.

### 4. Notification Updates

**File:** `src/tron/notifications.py`

Update `format_brain_restarted()`:
```python
def format_brain_restarted(restart_count: int) -> str:
    return (
        f"*Brain Restarted* (context limit reached)\n"
        f"Fresh session started — previous context lost. Restart count: {restart_count}"
    )
```

Add `format_brain_circuit_breaker()`:
```python
def format_brain_circuit_breaker(restart_count: int, max_restarts: int, window_seconds: int) -> str:
    return (
        f"*Brain Circuit Breaker Tripped*\n"
        f"{restart_count} restarts detected (limit: {max_restarts} per {window_seconds // 60} min).\n"
        f"Brain paused. Manual restart required."
    )
```

## Data Flow

1. Slack message arrives → `send_message()` sets `_last_message_time`
2. Brain doesn't respond within 300s → `needs_restart()` returns True
3. `check_brain()` checks circuit breaker → not tripped (first restart)
4. `restart()` resets timing state → shuts down → starts fresh
5. `_last_message_time` is now `0.0` → `needs_restart()` returns False on next poll
6. If the brain times out again → restart again, circuit breaker records timestamp
7. After 3 restarts in 10 minutes → circuit breaker trips → brain paused → Slack alert

## Error Handling

- Circuit breaker is self-healing: timestamps age out of the window naturally
- If operator manually restarts the daemon, circuit breaker state resets (in-memory)
- `_brain_paused` flag prevents Slack spam (alert sent once, not every poll)

## Testing Strategy

### TDD for Timer Reset
- Test: after calling `restart()`, `_last_message_time` and `_last_response_time` are both `0.0`
- Test: `needs_restart()` returns False immediately after `restart()`
- Test: the restart loop scenario — simulate send_message → timeout → restart → verify no immediate re-trigger

### TDD for Circuit Breaker
- Test: `circuit_breaker_tripped()` returns False with 0 restarts
- Test: `circuit_breaker_tripped()` returns False with 2 restarts in window (under limit)
- Test: `circuit_breaker_tripped()` returns True with 3 restarts in window (at limit)
- Test: `circuit_breaker_tripped()` returns False when old restarts age out of window

### TDD for Notifications
- Test: `format_brain_restarted()` no longer contains "snapshot"
- Test: `format_brain_restarted()` contains "context lost" or "Fresh session"
- Test: `format_brain_circuit_breaker()` contains restart count and limit info

## Implementation Notes

- Timer reset is the critical fix — it alone prevents the loop
- Circuit breaker is defense-in-depth — catches any future loop scenarios
- The `_brain_paused` flag needs a way to unpause (Slack command or daemon restart)
- `restart_window_seconds` should match or exceed `timeout_seconds` to prevent the window from being too narrow
- No changes to the daemon's main event loop structure — workers, Slack commands, and heartbeats continue during brain pause
