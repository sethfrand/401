# Re-enable Grader Enforcement in kill_worker Design

> **Created:** 2026-03-07
> **Status:** Design Complete

## Summary

The grader enforcement block in `kill_worker` (lines 733-739 of `src/tron/orchestrator_mcp.py`) was commented out during a debugging session on 2026-03-04. It needs to be restored so the test `test_kill_rejected_by_grader` passes and grader enforcement is active in production.

## Architecture

Single-file change. Uncomment 7 lines in `kill_worker` that call `_call_grader` and return an error dict when the grader rejects the kill.

## Components

- **File:** `src/tron/orchestrator_mcp.py`, lines 733-739
- **Change:** Remove `#` comment prefix from 7 lines

## Data Flow

1. `kill_worker` builds system/user prompts with objective and evidence
2. Calls `_call_grader(system_prompt, user_prompt)` → returns `{"approved": bool, "grade": int, "feedback": str}`
3. If `approved` is `False`: return error dict (do NOT kill session)
4. If `approved` is `True`: log approval and proceed to kill session

## Error Handling

No new error handling needed — existing `_call_grader` error handling is unchanged.

## Testing Strategy

Run `python -m pytest tests/test_orchestrator_mcp.py -v` — all 55 tests must pass.

## Implementation Notes

- Only modify `src/tron/orchestrator_mcp.py`
- No other files touched
- Commit message: "Re-enable grader enforcement in kill_worker"
