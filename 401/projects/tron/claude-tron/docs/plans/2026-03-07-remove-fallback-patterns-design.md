# Remove Fallback Patterns Design

> **Created:** 2026-03-07
> **Status:** Design Complete

## Summary

Three functions in `src/tron/` silently swallow errors and return fake success data instead of crashing. This violates the hard-fail mandate: every fallback hides a bug. Remove all three fallback paths and let failures crash hard with clear error messages.

## Architecture

Replace error-swallowing catch blocks and fallback returns with either `raise RuntimeError(...)` or exception propagation. No new abstractions — just remove the lies.

## Components

### 1. `SlackBot.search_robert_messages` (`slack_interface.py:64-82`)

**Current:** Two fallback paths:
- Missing `_user_client` or `_robert_user_id` → falls back to `get_recent_messages` (the broken method this was designed to replace)
- `search_messages` API exception → catches, logs warning, falls back to `get_recent_messages`

**Fix:**
- Missing config → `raise RuntimeError("search_robert_messages requires user_token and robert_user_id")`
- API exception → remove try/except, let it propagate
- Remove the word "fallback" from the docstring

### 2. `SlackBot.get_recent_messages` (`slack_interface.py:49-62`)

**Current:** Catches all exceptions from `conversations_history`, logs warning, returns `[]`.

**Fix:** Remove try/except. Let `conversations_history` exceptions propagate. Callers will see the real error instead of getting an empty list that looks like "no messages."

### 3. `_load_avatar_skill` (`orchestrator_mcp.py:38-52`)

**Current:** If `avatar_skill.md` is missing, returns a hardcoded fallback string and logs a warning.

**Fix:** Remove try/except. Let `FileNotFoundError` propagate. If the file doesn't exist, that's a deployment bug — the operator needs to know immediately, not get a degraded avatar skill silently.

## Data Flow

No data flow changes. Same inputs, same outputs on the happy path. The only difference is failure behavior: crash instead of lie.

## Error Handling

All three functions switch from "catch and return fake data" to "let it crash." The error messages will be the native Python exceptions:
- `RuntimeError` for missing search config (explicit, added by us)
- `SlackApiError` for Slack API failures (from slack_sdk)
- `FileNotFoundError` for missing avatar skill file (from Python)

## Testing Strategy

- Update `test_search_robert_messages_fallback_without_user_token` → assert `RuntimeError` raised (was: assert fallback to `get_recent_messages`)
- Update `test_get_robert_messages_returns_empty_when_slack_unavailable` → no change needed (tests `self._slack is None`, not API failure)
- Add test for `get_recent_messages` exception propagation
- Add test for `_load_avatar_skill` exception propagation
- Remove any test that validates fallback behavior

## Implementation Notes

- `get_recent_messages` is still used by `debug_slack_connection` (via `conversations_history` directly, not via `get_recent_messages`). No callers depend on the `return []` fallback.
- `search_robert_messages` is the only path for `get_robert_messages` now. If it crashes, the brain sees the error and can report it — which is the correct behavior.
- The `is_reachable()` method returning False is NOT a fallback — it's a boolean probe. Leave it alone.
