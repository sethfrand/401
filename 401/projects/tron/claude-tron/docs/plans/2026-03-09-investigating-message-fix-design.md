# Investigating Message Fix Design

> **Created:** 2026-03-09
> **Status:** Design Complete

## Summary

The daemon's `check_workers()` method has a special-case block (lines 478-483) that fires when a worker reaches `execution_complete` but no `.done` marker has been written yet. This block posts "Worker X reached execution_complete but no idle notification received. Investigating." to Slack on every 15-second poll cycle with no dedup, cooldown, or actual investigative action.

The fix removes this special case and lets `execution_complete` fall through to the existing check-in system, which already handles cadence-based dedup, log tail capture, prompt-waiting detection, and elapsed time reporting.

## Architecture

The daemon already has a robust check-in system (lines 485-519) that:
- Uses `CHECKIN_CADENCE` dict for per-stage intervals
- Deduplicates via `_last_checkin_sent` tracking
- Captures log tail via `capture_pane`
- Detects prompt-waiting patterns
- Formats via `format_worker_checkin`

The `execution_complete` stage is already listed in `CHECKIN_CADENCE` (value `0`), but the special-case block at 478-483 intercepts it before the cadence system runs. Removing the special case and setting the cadence to `120` seconds lets the existing system handle it.

## Components

### Change 1: `CHECKIN_CADENCE` dict (line 54)
- Change `"execution_complete": 0` to `"execution_complete": 120`

### Change 2: `check_workers()` method (lines 478-483)
- Delete the `if stage == "execution_complete":` block entirely

## Data Flow

After the fix:
1. Poll detects running worker with no `.done` marker and live tmux session
2. `_get_worker_workflow_stage()` returns `"execution_complete"`
3. Falls through to cadence check at line 485 — gets 120s cadence
4. If 120s since last check-in: captures log tail, detects prompt state, sends `format_worker_checkin` to brain
5. Brain receives actionable info (output, elapsed time, stage) and can decide what to do

## Error Handling

No changes needed. The existing check-in flow already handles:
- `capture_pane` failures (falls back to "(could not capture output)")
- Missing/malformed timestamps (falls back to elapsed=0)

## Testing Strategy

- Test that `execution_complete` workers receive normal check-in messages (not "Investigating")
- Test that cadence dedup prevents every-cycle spam
- Test that the check-in includes log tail and stage info

## Implementation Notes

- This is a 2-line change (1 value edit, 1 block deletion)
- `format_worker_checkin` already formats `execution_complete` stage correctly
- The brain already knows how to handle check-in messages
