# Brain Compact-Resume Design

## Problem

When the brain session hits context limit, the `query()` async generator ends cleanly. Currently the brain dies and gets restarted fresh — losing all context.

## Solution

Use `resume=session_id` + `fork_session=True` instead of a fresh start. Forking creates a NEW session from the old transcript, and the CLI compacts during the fork, stripping old thinking blocks and their API-call-bound cryptographic signatures (which caused "Invalid signature in thinking block" errors when using `continue_conversation=True`).

## Changes

1. **`src/tron/brain_client.py`** — Capture `session_id` from `ResultMessage`; add `resume_session_id` param to `_brain_session()`; resume with compaction in `_run_event_loop()` instead of breaking; add `was_compacted()` method; reset resume state in `restart()`.
2. **`src/tron/main.py`** — Add logging in `check_brain()` to distinguish fresh restart from compaction.
3. **`src/tron/notifications.py`** — Add `format_brain_compacted()` notification function.
