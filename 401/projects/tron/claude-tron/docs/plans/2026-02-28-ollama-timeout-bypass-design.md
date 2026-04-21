# Ollama Timeout Bypass Strategies Design

> **Created:** 2026-02-28
> **Status:** Design Complete

## Summary

The workflow test harness (`workflow-test-v7.sh`) runs Claude Code against local Ollama models to evaluate their ability to navigate the robertpowers professional mode workflow. Slow models (especially 27B parameter models) time out because: (1) Ollama's default 5-minute model load timeout is too short, and (2) Claude Code's HTTP client kills connections before Ollama finishes generating.

This design adds two complementary timeout bypass strategies to the harness, plus fixes a bash 3.2 compatibility bug that crashes the harness on macOS.

## Architecture

Two strategies work at different layers:

- **Strategy A (OLLAMA_LOAD_TIMEOUT):** Configures Ollama's server-side model load timeout to 30 minutes via `launchctl setenv`, then restarts the Ollama.app process so it picks up the new value. This prevents Ollama from giving up while loading large models into GPU memory.

- **Strategy B (Keepalive Proxy):** A Python proxy (`keepalive-proxy.py`) sits between Claude Code and Ollama on port 11435. It immediately returns HTTP 200 with SSE headers, then sends keepalive comments (`: keepalive\n\n`) every 15 seconds while waiting for Ollama's response. This prevents Claude Code's HTTP timeout from firing. The proxy is already written and integrated into the harness.

The two strategies are complementary — A gives Ollama more time to load models, B prevents the HTTP client from timing out during generation.

A third change fixes a bash 3.2 compatibility bug: line 429 uses `${ACTION,,}` (bash 4+ lowercase syntax) which crashes on macOS's default bash 3.2.

## Components

### 1. `setup_ollama_timeout()` function (NEW)

Inserted in the harness after the proxy management section, before utility functions.

```bash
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

Called in SETUP section before `start_proxy`.

### 2. Keepalive Proxy (EXISTING — no changes)

`keepalive-proxy.py` is already functional:
- Listens on port 11435, forwards to localhost:11434
- SSE keepalive comments every 15 seconds
- 20min total timeout, 10min read timeout
- Health endpoint at `/health`
- Already integrated into harness (start_proxy/stop_proxy, routing logic)

### 3. Bash Fix (line 429)

**Before:**
```bash
run_turn "$MESSAGE" "avatar-${ACTION,,}"
```

**After:**
```bash
run_turn "$MESSAGE" "avatar-$(echo "$ACTION" | tr 'A-Z' 'a-z')"
```

This replaces bash 4+ `${VAR,,}` syntax with POSIX-compatible `tr` for macOS bash 3.2 compatibility.

## Data Flow

```
Claude Code  →  Keepalive Proxy (:11435)  →  Ollama (:11434)
                    ↓
              SSE keepalives every 15s
              while waiting for Ollama
```

Ollama's internal model load timeout is extended from 5min to 30min via OLLAMA_LOAD_TIMEOUT.

## Error Handling

- `setup_ollama_timeout()`: Warns but does not abort if Ollama fails to restart (harness can still try direct connection)
- Proxy: Falls back to direct Ollama connection if proxy fails to start (existing behavior)
- Both strategies are best-effort — the harness continues even if they fail

## Testing Strategy

- **Strategy A:** Verify `launchctl getenv OLLAMA_LOAD_TIMEOUT` returns `30m` after setup; verify Ollama responds to `curl localhost:11434/api/tags`
- **Strategy B:** Proxy logs startup status; health check at `http://localhost:11435/health`
- **Bash fix:** Run harness on macOS bash 3.2 — line 429 no longer crashes

## Implementation Notes

- `setup_ollama_timeout()` must run before `start_proxy` since the proxy connects to Ollama
- The `pkill -f "Ollama"` targets Ollama.app; macOS will auto-restart it
- The retry loop (15 attempts x 2s = 30s max wait) accounts for large model unload/reload time
- No changes needed to `keepalive-proxy.py` — it's ready to use as-is
