# Brain Startup Fixes Design

> **Created:** 2026-02-26
> **Status:** Design Complete

## Summary

Three fixes to make the brain actually start and stay running. The brain currently launches as an interactive Claude Code session that hits the "trust this folder" prompt and idles, producing no output, causing the log mtime liveness check to kill it after 60 seconds. Additionally, the system prompt contains stale heartbeat instructions.

## Architecture

Four targeted changes across four files:

1. **`main.py`** — Change brain command to include `-p` with the system prompt so Claude Code starts immediately instead of sitting at the trust prompt
2. **`brain_monitor.py`** — Change `timeout_seconds` default from 60 to 300 (5 minutes), since LLM responses can take minutes between output bursts
3. **`tmux_manager.py`** — Change `cat >` to `cat >>` in the `pipe-pane` command so log history survives session restarts for debugging
4. **`system_prompt.md`** — Remove the stale `## Heartbeat` section that tells the brain to write a heartbeat file (no longer used since the log mtime fix)

## Components

### Brain Command (`main.py`)

Current: `claude --dangerously-skip-permissions`
New: `claude --dangerously-skip-permissions -p "$(cat src/brain/system_prompt.md)"`

The `-p` flag passes the system prompt as the initial message, causing Claude Code to start processing immediately. The `brain_cwd` config value should default to the claude-tron repo root so the system prompt path resolves correctly.

Note: The `check_brain` method reads `brain_command` from config with the default. The change is to the default value in `check_brain()`, not a config file change.

### Timeout (`brain_monitor.py`)

Change `timeout_seconds: int = 60` to `timeout_seconds: int = 300` in the constructor default. Existing tests use `timeout_seconds=5` in the fixture and are unaffected.

### Log Append (`tmux_manager.py`)

Change `cat > {log_path}` to `cat >> {log_path}` in `spawn_session()`. This preserves log history across restarts for debugging. The `get_log_mtime` liveness check is unaffected — append still updates mtime.

### System Prompt Cleanup (`system_prompt.md`)

Remove lines 82-84 (the `## Heartbeat` section). The brain no longer needs to write heartbeat files — liveness is detected via log mtime.

## Testing Strategy

- Existing tests are unaffected (fixture overrides `timeout_seconds` default)
- No new tests needed for `cat >>` change (tmux tests mock subprocess)
- No new tests needed for main.py command change (integration-tested manually)
- No tests for system_prompt.md (documentation file)

## Implementation Notes

- The brain command uses shell interpolation (`$(cat ...)`), so the command string in `check_brain()` must be constructed carefully — the system prompt path must resolve relative to `brain_cwd`
- Consider reading the system prompt file in Python and passing it directly rather than relying on shell `$(cat ...)` in the tmux command
- Grace period (30s) from the previous fix remains important since Claude Code still takes several seconds to initialize even with `-p`
