# Brain Session Persistence Design

> **Created:** 2026-02-27
> **Status:** Design Complete

## Summary

When the Tron daemon restarts (e.g., `make run` killed and restarted), the brain currently starts a fresh conversation with no memory of prior context. This means objectives, task progress context, and conversation history are lost on every daemon restart.

This design makes the brain resume its previous conversation by default, using the Claude Agent SDK's built-in `continue_conversation` parameter. A config flag (`brain_fresh_start`) provides an escape hatch for intentionally starting clean.

## Architecture

The change is surgical — three touch points across two files:

1. **`BrainClient.start()`** — Change `continue_session` parameter default from `False` to `True`
2. **`main.py main()`** — Read `brain_fresh_start` config flag and pass `continue_session=not fresh_start` to `brain.start()`
3. **`tests/test_brain_client.py`** — Add one test verifying the new default

The SDK's `continue_conversation` parameter handles session lookup automatically — it finds the most recent session for the given `cwd` on disk under `~/.claude/projects/<hash>/`. No session ID storage, no database changes, no new persistence layer.

## Components

### BrainClient (`src/tron/brain_client.py`)

- `start()` signature change: `continue_session: bool = False` → `continue_session: bool = True`
- Method body unchanged — already passes `continue_session` through to `ClaudeAgentOptions(continue_conversation=continue_session)`
- `restart()` unchanged — already passes `continue_session=True` explicitly (now redundant with default but explicit is better for restart semantics)

### Daemon (`src/tron/main.py`)

- In `main()`, read config flag before calling `brain.start()`:
  - `fresh_start = config.get("brain_fresh_start", False)`
  - Pass `continue_session=not fresh_start` to `brain.start()`
- `check_brain()` unchanged — calls `self.brain.restart()` which hardcodes `continue_session=True`

### Config (`config.json`)

- New optional key: `brain_fresh_start` (boolean, default `false`)
- When absent or `false`: brain continues previous session (new default behavior)
- When `true`: brain starts a fresh conversation

## Data Flow

1. Daemon starts → `main()` reads `brain_fresh_start` from config (defaults to `false`)
2. `brain.start(system_prompt, cwd=brain_cwd, continue_session=True)` called
3. `ClaudeAgentOptions(continue_conversation=True, cwd=brain_cwd)` constructed
4. SDK locates most recent session for `brain_cwd` in `~/.claude/projects/<hash>/`
5. If found: brain resumes with full conversation history
6. If not found (first run): SDK starts fresh (graceful fallback, no error)

## Error Handling

- **No previous session exists:** SDK treats `continue_conversation=True` with no prior session the same as a fresh start. No error raised.
- **Corrupted session transcript:** SDK either ignores and starts fresh, or raises an error caught by `_run_event_loop`'s `except Exception`. The daemon's `check_brain()` detects the dead brain and calls `restart()` with `continue_session=True`.
- **Intentional fresh start:** Set `brain_fresh_start: true` in config and restart daemon. Manual process — Slack command descoped per YAGNI.

## Testing Strategy

- **Unit test (TDD):** One new test in `test_brain_client.py` verifying `start()` accepts `continue_session` with default `True` via `inspect.signature`
- **No new tests for `main.py`:** Daemon bootstrap code has no unit tests (consistent with brain-sdk-relay plan — integration-tested via `make run`)
- **Integration verification:** `make run` → message → kill → `make run` → message → verify brain remembers context

## Implementation Notes

- This is a 2-task plan: (1) update BrainClient default + test, (2) wire config flag into main.py
- The `restart()` method's explicit `continue_session=True` becomes redundant with the new default but should be kept — it documents intent clearly
- Future enhancement (descoped): `/tron reset-brain` Slack command for on-demand fresh starts without config editing
