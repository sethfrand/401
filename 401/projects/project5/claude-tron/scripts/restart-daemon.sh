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
