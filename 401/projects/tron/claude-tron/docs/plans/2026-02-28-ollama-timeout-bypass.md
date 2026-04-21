# Ollama Timeout Bypass Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use robertpowers:executing-plans to implement this plan task-by-task.

**Goal:** Add two timeout bypass strategies and a bash compatibility fix to the Ollama workflow test harness.

**Architecture:** Strategy A sets OLLAMA_LOAD_TIMEOUT=30m via launchctl and restarts Ollama.app. Strategy B is the existing keepalive proxy (no changes needed). A bash 3.2 fix replaces ${VAR,,} syntax with tr.

**Tech Stack:** Bash, Python 3 (aiohttp), macOS launchctl, curl

---

## Task 1: Add setup_ollama_timeout() function and call it in SETUP

**Files:**
- Modify: `/tmp/tron/ollama-tests/workflow-test-v7.sh:76-78` (insert function before trap)
- Modify: `/tmp/tron/ollama-tests/workflow-test-v7.sh:341-342` (add call before start_proxy)

No tests required: Shell script test harness with no test framework.

**Step 1: Insert setup_ollama_timeout() function after stop_proxy() (after line 75)**

Insert the following between the `stop_proxy()` closing brace (line 75) and the `# Clean up proxy on exit` comment (line 77):

```bash

# ============================================================
# OLLAMA LOAD TIMEOUT SETUP
# ============================================================

setup_ollama_timeout() {
    echo "  Setting OLLAMA_LOAD_TIMEOUT=30m..." >&2
    launchctl setenv OLLAMA_LOAD_TIMEOUT 30m

    echo "  Restarting Ollama to pick up new timeout..." >&2
    pkill -f "Ollama" || true
    sleep 3

    local RETRIES=15
    for i in $(seq 1 $RETRIES); do
        if curl -sf http://localhost:11434/api/tags > /dev/null 2>&1; then
            echo "  ✅ Ollama restarted (attempt ${i}/${RETRIES})" >&2
            return 0
        fi
        sleep 2
    done

    echo "  ⚠️  Ollama did not restart within timeout. Continuing anyway." >&2
    return 1
}
```

**Step 2: Add setup_ollama_timeout call in SETUP section (before start_proxy)**

Insert the following between `sqlite3 "$DB_PATH" ...` (line 339) and `# Start keepalive proxy` (line 341):

```bash

# Set Ollama load timeout and restart
setup_ollama_timeout
```

So the SETUP section becomes:
```bash
# Reset DB state for this session
sqlite3 "$DB_PATH" "DELETE FROM sessions WHERE terminal_session='${SESSION_ID}';" 2>/dev/null || true

# Set Ollama load timeout and restart
setup_ollama_timeout

# Start keepalive proxy
start_proxy
```

**Step 3: Stage changes**

Run:
```bash
git add /tmp/tron/ollama-tests/workflow-test-v7.sh
```

Expected: Changes staged (professional mode blocks commit)

---

## Task 2: Fix bash 3.2 compatibility on line 429

**Files:**
- Modify: `/tmp/tron/ollama-tests/workflow-test-v7.sh:429`

No tests required: Shell script test harness with no test framework.

**Step 1: Replace bash 4+ lowercase syntax with tr**

Change line 429 from:
```bash
    run_turn "$MESSAGE" "avatar-${ACTION,,}"
```

To:
```bash
    run_turn "$MESSAGE" "avatar-$(echo "$ACTION" | tr 'A-Z' 'a-z')"
```

**Step 2: Stage changes**

Run:
```bash
git add /tmp/tron/ollama-tests/workflow-test-v7.sh
```

Expected: Changes staged (professional mode blocks commit)
