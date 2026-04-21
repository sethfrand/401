# Brain SDK Relay Design

> **Created:** 2026-02-27
> **Status:** Design Complete

## Summary

The brain runs as an interactive Claude Code session in tmux. The daemon can send messages to it via `tmux send-keys`, but there is no mechanism to read the brain's responses back — they appear in the tmux pane but are never relayed to Slack. The pipe-pane log file contains the output but is full of ANSI escape sequences and TUI chrome that make parsing fragile.

Replace the tmux-based brain with the Claude Agent SDK Python package (`claude_agent_sdk`). The SDK manages a persistent Claude Code subprocess with structured JSON I/O over stdin/stdout. The daemon sends user messages via an async generator and receives typed `AssistantMessage` objects. Text blocks from responses are posted to Slack. This eliminates ANSI parsing entirely and gives clean, structured brain output.

Workers remain on tmux — they need the full interactive Claude Code TUI for the professional mode workflow (hooks, skills, plan execution). Only the brain moves to the SDK.

## Architecture

### Before (tmux-based)

```
Slack → daemon → tmux send-keys → brain pane
brain pane → pipe-pane → log file (ANSI garbage)
brain → decision files → daemon reads
```

No brain→Slack text relay exists.

### After (SDK-based)

```
Slack → daemon → BrainClient.send_message(text)
  → async generator yields user message
  → ClaudeSDKClient processes via Claude API
  → AssistantMessage with TextBlock(s) returned
  → response collector thread → response_queue
  → daemon poll_brain_responses() → slack.post_message()

brain → decision files → daemon reads (unchanged)
```

## Components

### `BrainClient` (new class, replaces `BrainMonitor`)

Location: `src/tron/brain_client.py`

Manages the `ClaudeSDKClient` lifecycle with the same external interface as `BrainMonitor`:

- `start(system_prompt, cwd)` — creates the SDK client with options
- `send_message(text)` — yields a user message into the async generator
- `get_pending_responses()` — drains the response queue (thread-safe)
- `is_alive()` — checks if the SDK subprocess is running
- `restart(system_prompt, cwd)` — kills and restarts with `--continue` for context recovery
- `shutdown()` — cleanly closes the client
- `restart_count` — integer, incremented on each restart (same as BrainMonitor)

SDK client options:
- `system_prompt` from `src/brain/system_prompt.md`
- `permission_mode="bypassPermissions"`
- `include_partial_messages=False` (complete responses only)
- `allowed_tools=["Read", "Grep", "Glob", "Write", "Bash"]` (brain needs file access for decisions)
- `cwd` set to the brain's working directory

### Async/Sync Bridge

The SDK is async (`async for message in query(...)`). The daemon loop is synchronous. Bridge via:

1. A background thread running an asyncio event loop
2. An `asyncio.Queue` for inbound messages (daemon → brain)
3. A `queue.Queue` for outbound responses (brain → daemon)
4. `send_message()` puts onto the asyncio queue from the sync side
5. The async generator yields from the asyncio queue
6. Response handler puts `AssistantMessage` text onto the sync queue

### Changes to `main.py`

- Import `BrainClient` instead of `BrainMonitor`
- Replace `brain_monitor` with `brain_client` in `TronDaemon.__init__`
- `send_message()` calls remain the same (same method name)
- Add `poll_brain_responses()` to the main loop (after `poll_slack_commands()`)
- `check_brain()` uses `brain_client.is_alive()` + `brain_client.restart()` (same interface)
- Remove tmux `pipe-pane` log capture for brain (no longer needed)
- Remove `BrainMonitor` import

### Changes to `main.py:main()` startup

- Replace `BrainMonitor(tmux_manager=tmux)` with `BrainClient()`
- Start the brain client after config is loaded: `brain.start(system_prompt, cwd=brain_cwd)`
- Remove the brain system prompt file reading from `check_brain()` — it's done once at startup

## Data Flow

### User message → Brain → Slack

1. User types "Hello" in Slack
2. Socket Mode event → `SlackSocketHandler._queue`
3. `poll_slack_commands()` drains queue, sees `cmd_type == "message"`
4. Calls `self.brain.send_message("Hello")`
5. `BrainClient` puts message onto asyncio queue
6. Async generator yields `{"type": "user", "message": {"role": "user", "content": "Hello"}}`
7. SDK processes through Claude API (brain thinks, uses tools, etc.)
8. SDK returns `AssistantMessage` with content blocks
9. Response handler extracts `TextBlock.text` values
10. Puts concatenated text onto `response_queue`
11. `poll_brain_responses()` drains `response_queue`
12. Posts `f"*Brain:* {text}"` to Slack

### Brain decisions (unchanged)

Brain uses `Write` tool to create JSON files in `/tmp/tron-brain-decisions/`.
`process_brain_decisions()` reads them as before. No change to this path.

## Error Handling

1. **Brain subprocess dies** — `is_alive()` detects dead process. `check_brain()` calls `restart()` which creates a new client with `continue_conversation=True`. Posts `format_brain_restarted()` to Slack.

2. **Context exhaustion** — SDK emits `CompactBoundaryMessage` on compaction. Log it but don't restart — compaction is normal. If brain becomes unresponsive (no response within `timeout_seconds`), restart with `continue_conversation=True`.

3. **Slack unreachable** — Brain responses queue in `response_queue` until Slack reconnects. No change from current behavior.

4. **Brain response too long for Slack** — Slack messages have a 40,000 character limit. If response exceeds this, split into multiple messages at paragraph boundaries.

5. **SDK import failure** — If `claude_agent_sdk` isn't installed, fail at daemon startup with: `"claude_agent_sdk required. Install: pip install claude-agent-sdk"`.

## Testing Strategy

- **`BrainClient` unit tests:** Mock `ClaudeSDKClient` to verify `send_message` yields correct user message format, `get_pending_responses` extracts text blocks, `is_alive` checks subprocess state.
- **`poll_brain_responses` unit tests:** Mock the response queue, verify text gets posted to Slack with `"*Brain:*"` prefix.
- **No tests for SDK internals:** The SDK manages its own subprocess.
- **Existing 73 tests must still pass:** `BrainMonitor` is not referenced in any test fixtures that create real brain sessions. `test_brain_monitor.py` tests will be updated to test `BrainClient` instead.
- **Integration test:** Manual via `make run`.

## Implementation Notes

- `claude_agent_sdk` is a pip package. Add to `pyproject.toml` dependencies.
- The brain's tmux session (`tron-brain`) is no longer needed. Workers still use tmux.
- `tmux_manager.py` stays unchanged — still used for workers.
- The `ensure_brain_trusted()` function in `main.py` is still needed — the SDK subprocess runs in the brain's working directory and may need trust.
- The brain's system prompt (`src/brain/system_prompt.md`) stays unchanged.
- `BRAIN_SESSION_NAME = "tron-brain"` constant moves from `brain_monitor.py` to `brain_client.py` (or is removed if no tmux session is needed).

## Dependencies

- `claude-agent-sdk` Python package (new dependency)
- Python 3.10+ (already satisfied)
- `asyncio` (stdlib)
- `queue` (stdlib)
- `threading` (stdlib)
