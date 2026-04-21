# Daemon Restart Script Design

> **Created:** 2026-03-03
> **Status:** Design Complete

## Summary

A bash script `scripts/restart-daemon.sh` that restarts the Tron daemon process. The core challenge is that the brain (Claude Agent SDK subprocess) is a child of the daemon — when the daemon dies, the brain and any non-detached child processes die with it. The script must survive daemon death by running detached from the daemon process tree.

## Architecture

Two-phase execution via `TMUX_RESTART_INNER` environment variable:

- **Outer phase**: Invoked by the brain (or user). Creates a detached tmux session (`tron-restart`) that re-runs the same script with `TMUX_RESTART_INNER=1`, then exits immediately. The outer phase exits before the daemon is killed.
- **Inner phase**: Runs inside the detached tmux session. Kills the daemon, waits, starts a new daemon. Fully decoupled from the daemon's process tree.

## Components

Single file: `scripts/restart-daemon.sh`

- `REPO_DIR`: resolved from `$(dirname "$0")/..` — works regardless of CWD
- `TMUX_SESSION="tron-daemon"`: the session where the daemon runs
- `RESTART_SESSION="tron-restart"`: the temporary session for this script

## Data Flow

```
brain invokes restart-daemon.sh
  → outer phase: tmux new-session -d -s tron-restart (runs script with INNER=1)
  → outer exits (brain/daemon death doesn't matter now)

tron-restart tmux session:
  → pgrep "python.*-m tron.main" → kill PID (SIGTERM, 15s wait, SIGKILL fallback)
  → tmux kill-session -t tron-daemon (cleanup)
  → sleep 1
  → tmux new-session -d -s tron-daemon "make run"
  → done
```

## Error Handling

- `|| true` on kill/pgrep to avoid `set -e` exits when daemon not running
- Explicit check `if [ -n "$DAEMON_PID" ]` before attempting kill
- `kill -0` polling loop for graceful shutdown detection
- SIGKILL fallback if process doesn't stop within 15 seconds
- `tmux kill-session || true` — no error if session doesn't exist

## Testing Strategy

Manual verification:
1. Start daemon via `make run` or `tmux new-session -d -s tron-daemon "make run"`
2. Run `./scripts/restart-daemon.sh`
3. Verify script exits immediately with message about `tron-restart` session
4. Attach to `tron-restart` to watch inner execution
5. Verify old daemon is dead (`pgrep -f "python.*-m tron.main"` returns nothing briefly)
6. Verify new `tron-daemon` tmux session exists and daemon is running

## Implementation Notes

- `scripts/` directory does not currently exist — must be created
- Script must be `chmod +x`
- `$*` forwards any arguments passed to the outer invocation to the inner invocation
- Single-daemon assumption: `pgrep` may return multiple PIDs if daemon was started multiple times; `kill "$DAEMON_PID"` would fail in that case. Acceptable for the single-daemon use case.
- macOS target: `pgrep -f` is available on macOS; `seq` is available via macOS built-ins
