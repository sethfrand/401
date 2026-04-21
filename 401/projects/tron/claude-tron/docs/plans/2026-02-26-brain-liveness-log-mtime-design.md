# Brain Liveness via Log Mtime Design

> **Created:** 2026-02-26
> **Status:** Design Complete

## Summary

Replace the heartbeat file liveness check in BrainMonitor with tmux log modification time. The current implementation reads a heartbeat file the brain never writes, causing infinite restart loops. The fix uses `TmuxManager.get_log_mtime()` — already built — to detect brain activity by checking if the session's pipe-pane log file was recently modified.

## Architecture

`is_alive()` changes from reading `/tmp/tron/brain-heartbeat` to calling `self._tmux.get_log_mtime(BRAIN_SESSION_NAME)`. If the log was modified within `timeout_seconds`, the brain is alive.

The `heartbeat_path` constructor parameter is removed. The `timeout_seconds` parameter is retained — it now means "seconds since last log output before we consider the brain dead."

## Components

### Startup Grace Period

When the brain is freshly spawned, the log file may not exist or have content for several seconds while Claude Code initializes. Without a grace period, `needs_restart()` would immediately kill a brand-new session.

Solution: track `_last_restart_time` in BrainMonitor. In `needs_restart()`, if the session exists but `is_alive()` returns False, check if we're within the grace period (30 seconds after last restart). If so, don't restart.

### Changes

1. `BrainMonitor.__init__` — remove `heartbeat_path`, add `grace_period_seconds=30`, add `_last_restart_time = 0.0`
2. `is_alive()` — use `self._tmux.get_log_mtime(BRAIN_SESSION_NAME)` instead of heartbeat file
3. `needs_restart()` — add grace period check after `is_alive()` returns False
4. `restart()` — set `self._last_restart_time = time.time()`
5. Tests — update 6 existing tests, add 1 new test for grace period
6. `main.py` — no changes needed (uses default constructor args)

## Testing Strategy

- Replace heartbeat file writes in tests with `get_log_mtime` mock returns
- Add grace period test: session exists, log stale, within grace → no restart
- Verify `_last_restart_time` is set on restart

## Implementation Notes

- `TmuxManager.get_log_mtime()` returns `float | None` — None means no log file, treated as "not alive"
- Grace period only applies when session exists (no session = always restart)
- No changes to main.py or any other module — change is contained to brain_monitor.py and its tests
