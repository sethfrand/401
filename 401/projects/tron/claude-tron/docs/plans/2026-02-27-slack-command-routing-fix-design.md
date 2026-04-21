# Slack Command Routing Fix Design

> **Created:** 2026-02-27
> **Status:** Design Complete

## Summary

Slack slash commands and free text messages are not being processed correctly. Two issues:

1. **`/tronstatus` not recognized:** The `parse_inbound_command()` function expects `"status"` but receives `"tronstatus"` because Slack's `/status` is reserved and the command was registered as `/tronstatus`. The `tron` prefix needs to be stripped before parsing.

2. **Free text not forwarded to brain:** The `message` command type handler in `main.py` echoes the text back instead of forwarding it to the brain via `send_message()`. The design doc specifies free text should be forwarded to the brain for interpretation.

## Architecture

Two targeted changes:

1. **`src/tron/slack_commands.py`** — In `handle_command()`, strip the `tron` prefix from `cmd_name` using `str.removeprefix("tron")` before constructing `full_text`. This maps `"tronstatus"` → `"status"` while leaving unprefixed commands unchanged.

2. **`src/tron/main.py`** — In `poll_slack_commands()`, change the `message` handler to forward text to the brain via `self.brain.send_message(text)` and post a confirmation to Slack, instead of just echoing.

## Components

### Prefix Stripping (`slack_commands.py:52`)

Current:
```python
cmd_name = command.get("command", "").lstrip("/")
```

After fix:
```python
cmd_name = command.get("command", "").lstrip("/").removeprefix("tron")
```

`str.removeprefix()` is a no-op if the string doesn't start with `"tron"`, so unprefixed commands pass through unchanged. This handles the case where only some commands have the `tron` prefix.

### Free Text Forwarding (`main.py:77-78`)

Current:
```python
elif cmd_type == "message":
    self.slack.post_message(f"Received: {parsed.get('text', '')}")
```

After fix:
```python
elif cmd_type == "message":
    text = parsed.get("text", "")
    self.brain.send_message(text)
    self.slack.post_message(f"Forwarded to brain: {text}")
```

## Testing Strategy

- No new tests for prefix stripping: the `handle_command` function is a Socket Mode callback that can't be unit tested without mocking the full Slack bolt framework. The existing `parse_inbound_command` tests already cover the parsing logic. Integration-tested via `make run`.
- No new tests for free text forwarding: `poll_slack_commands()` has no unit tests. Integration-tested via `make run`.
- Existing 73 tests must still pass.

## Implementation Notes

- `str.removeprefix()` requires Python 3.9+ (already satisfied by the project's use of `X | Y` union syntax which requires 3.10+).
- The prefix strip is applied in the slash command handler only (line 52), not in the message event handler (line 64). Message events arrive as raw text and go through `parse_inbound_command()` directly, which already handles both `/status` and `STATUS` formats.
