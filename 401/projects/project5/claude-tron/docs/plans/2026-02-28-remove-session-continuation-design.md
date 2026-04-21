# Remove Session Continuation — Always Fresh Sessions Design

> **Created:** 2026-02-28
> **Status:** Design Complete

## Summary

Remove `continue_conversation=True` (the `--continue` flag) from the brain's session management. The brain will always start fresh sessions and rely entirely on episodic memory for cross-session context recovery.

This fixes the `"Invalid signature in thinking block"` API error that occurs when `--continue` replays a previous session containing extended thinking blocks — their cryptographic signatures are API-call-bound and become invalid when replayed in a new request.

## Architecture

The brain's design philosophy is memory-first: every action requires an episodic memory search. Session continuation via `--continue` contradicts this by trying to replay raw conversation history instead of using the memory system. Removing it simplifies the architecture and eliminates a class of stale-session bugs.

**Changes:**
1. `BrainClient.start()` — remove `continue_session` parameter entirely
2. `BrainClient.restart()` — no longer passes continuation flag
3. `BrainClient._run_event_loop()` / `_brain_session()` — remove `continue_session` parameter from call chain
4. `ClaudeAgentOptions` — `continue_conversation` defaults to `False` (which is the SDK default), so we simply stop setting it
5. `main.py` — remove `brain_fresh_start` config flag (now meaningless)
6. Tests — remove `test_start_defaults_to_continue_session`, update any tests referencing continuation

## Components

### BrainClient (src/tron/brain_client.py)

- `start()`: Remove `continue_session` parameter. No longer passes it to thread.
- `_run_event_loop()`: Remove `continue_session` from args tuple.
- `_brain_session()`: Remove `continue_session` parameter. Remove `continue_conversation` from `ClaudeAgentOptions`.
- `restart()`: Simplify — just calls `start()` without continuation flag.

### Daemon (src/tron/main.py)

- Remove `brain_fresh_start` config read at line 350.
- `brain.start()` call simplifies to `brain.start(system_prompt, cwd=brain_cwd)`.

### Tests (tests/test_brain_client.py)

- Remove `test_start_defaults_to_continue_session` (no longer has the parameter).
- Update `_run_event_loop` / `_brain_session` parameter expectations if tested.

## Data Flow

1. Daemon starts → `brain.start(system_prompt, cwd)` → fresh session always
2. Brain crashes/times out → `brain.restart(system_prompt, cwd)` → fresh session always
3. Brain receives first message → searches episodic memory → recovers context
4. No thinking block signatures are replayed → no API errors

## Error Handling

The root cause error (`"Invalid signature in thinking block"`) is eliminated entirely — there are no thinking blocks from previous sessions to replay.

If the brain needs context from a previous interaction, the system prompt directs it to search episodic memory. This is the same recovery path used after context compaction.

## Testing Strategy

- TDD: Remove the existing continuation test, verify removal doesn't break other tests
- Verify `start()` signature no longer accepts `continue_session`
- Verify `ClaudeAgentOptions` is created without `continue_conversation`
- Full regression suite (120 tests)

## Implementation Notes

- This is a removal/simplification, not an addition. Net lines of code should decrease.
- The `resume` option on ClaudeAgentOptions (which takes a specific session ID) is not affected — it's a separate mechanism we're not currently using.
- The system prompt already instructs the brain to search episodic memory before every action, so no prompt changes are needed.
