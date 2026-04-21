# Daemon Restart Script Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use robertpowers:executing-plans to implement this plan task-by-task.

**Goal:** Create `scripts/restart-daemon.sh` — a two-phase bash script that survives daemon death by re-launching itself in a detached tmux session before killing and restarting the Tron daemon.

**Architecture:** Outer invocation creates a detached `tron-restart` tmux session running the same script with `TMUX_RESTART_INNER=1`, then exits immediately. Inner invocation kills `python -m tron.main` via pgrep, waits up to 15s then SIGKILLs, kills the `tron-daemon` tmux session, then starts a new daemon via `make run` in a new `tron-daemon` tmux session.

**Tech Stack:** bash, tmux, pgrep, macOS

---

## Task 1: Create scripts/restart-daemon.sh

**Files:**
- Create: `scripts/restart-daemon.sh`

No tests required: bash script managing external processes (tmux sessions, pgrep/kill). No bash test framework exists in the repo, and the user spec forbids creating additional files.

**Step 1: Create the scripts/ directory and write the script**

Create `scripts/restart-daemon.sh` with the following exact content:

```bash
#!/usr/bin/env bash
# Tron daemon restart script
# Runs in a detached tmux session to survive daemon death

set -euo pipefail

REPO_DIR="$(cd "$(dirname "$0")/.." && pwd)"
TMUX_SESSION="tron-daemon"
RESTART_SESSION="tron-restart"

# If we're NOT already in the restart session, re-launch ourselves there
if [ "${TMUX_RESTART_INNER:-}" != "1" ]; then
    # Create a detached tmux session that runs this script
    tmux new-session -d -s "$RESTART_SESSION" \
        "TMUX_RESTART_INNER=1 bash $0 $*"
    echo "Restart initiated in tmux session '$RESTART_SESSION'"
    echo "Monitor with: tmux attach -t $RESTART_SESSION"
    exit 0
fi

# --- Inner execution (inside detached tmux session) ---

echo "[restart] Killing existing daemon..."

# Find and kill the daemon process (python -m tron.main)
DAEMON_PID=$(pgrep -f "python.*-m tron.main" || true)
if [ -n "$DAEMON_PID" ]; then
    echo "[restart] Found daemon PID: $DAEMON_PID"
    kill "$DAEMON_PID" 2>/dev/null || true
    # Wait for it to die (max 15 seconds)
    for i in $(seq 1 15); do
        if ! kill -0 "$DAEMON_PID" 2>/dev/null; then
            echo "[restart] Daemon stopped after ${i}s"
            break
        fi
        sleep 1
    done
    # Force kill if still alive
    if kill -0 "$DAEMON_PID" 2>/dev/null; then
        echo "[restart] Force killing daemon..."
        kill -9 "$DAEMON_PID" 2>/dev/null || true
        sleep 1
    fi
else
    echo "[restart] No running daemon found"
fi

# Also kill the tron-daemon tmux session if it exists
tmux kill-session -t "$TMUX_SESSION" 2>/dev/null || true
sleep 1

echo "[restart] Starting new daemon..."

# Start daemon in a new tmux session
cd "$REPO_DIR"
tmux new-session -d -s "$TMUX_SESSION" "make run"

echo "[restart] Daemon started in tmux session '$TMUX_SESSION'"
echo "[restart] Attach with: tmux attach -t $TMUX_SESSION"
echo "[restart] Done."
```

**Step 2: Make the script executable**

Run:
```bash
chmod +x scripts/restart-daemon.sh
```

Expected: no output, exit 0.

**Step 3: Verify the file is executable and syntactically valid**

Run:
```bash
bash -n scripts/restart-daemon.sh && echo "syntax OK"
ls -la scripts/restart-daemon.sh
```

Expected:
```
syntax OK
-rwxr-xr-x  1 ...  scripts/restart-daemon.sh
```

**Step 4: Stage changes**

Run:
```bash
git add scripts/restart-daemon.sh
```

Expected: file staged (professional mode blocks commit).
