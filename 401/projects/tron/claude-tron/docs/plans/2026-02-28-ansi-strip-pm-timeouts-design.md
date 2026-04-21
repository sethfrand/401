# ANSI Stripping & PM Timeout Tuning Design

> **Created:** 2026-02-28
> **Status:** Design Complete

## Summary

Worker spawn pipeline PM activation verification fails for ollama models due to two compounding issues: (1) ANSI escape codes in tmux logs could potentially corrupt string matching in `_wait_for_ready` and `_wait_for_pm_activation`, and (2) smaller ollama models take 14+ minutes to complete the PM activation skill, far exceeding the 30s timeout x 2 retries = 60s budget.

Investigation of live tmux logs confirmed that ANSI codes don't currently break the PM string match (the codes wrap the text, not interrupt it), but this is fragile — any cursor-movement codes interleaved with the text would break it. The timeout is the immediate blocker.

This design adds ANSI stripping at the `read_log_tail` level (defensive, benefits all consumers) and increases PM timeout defaults to accommodate slow models.

## Architecture

### ANSI Stripping in `TmuxManager.read_log_tail`

Add a regex-based ANSI escape code stripper applied to the return value of `read_log_tail`. This is the single entry point for all tmux output into the system — stripping here means `_wait_for_ready`, `_wait_for_pm_activation`, `get_worker_log`, and any future consumers all get clean text.

**Regex pattern:** Strips CSI sequences (`\x1b\[[0-9;]*[a-zA-Z]`), OSC sequences (`\x1b\].*?\x07`), and carriage returns (`\r`). Compiled once at module level for performance.

### PM Timeout Default Changes

Update `pm_timeout` from 30 to 300 (5 minutes per attempt) and `pm_max_retries` from 2 to 3 (3 total attempts). This gives a 15-minute budget by default — enough for ollama models that take 14+ minutes for PM activation. The brain can still override via params for faster models.

Changes in two locations:
- `OrchestratorTools.spawn_worker` signature defaults
- `_create_mcp_server` wrapper signature defaults

### Brain System Prompt Update

Add `pm_timeout` and `pm_max_retries` to the `spawn_worker` parameter table in `system_prompt.md` so the brain knows these params exist and can tune them per model.

## Components

### `_strip_ansi(text: str) -> str`

Module-level function in `tmux_manager.py`:
```python
import re

_ANSI_RE = re.compile(r'\x1b\[[0-9;]*[a-zA-Z]|\x1b\].*?\x07|\r')

def _strip_ansi(text: str) -> str:
    return _ANSI_RE.sub('', text)
```

Called in `read_log_tail` before returning:
```python
return _strip_ansi("".join(all_lines[-lines:]))
```

### Updated `spawn_worker` defaults

```python
def spawn_worker(
    self,
    ...
    pm_timeout: int = 300,
    pm_max_retries: int = 3,
) -> str | dict:
```

Same defaults in the MCP wrapper.

### Updated system prompt table

Add two rows to the `spawn_worker` parameter table:
| `pm_timeout` | int | no | Seconds to wait per PM activation attempt (default: 300) |
| `pm_max_retries` | int | no | Total PM activation attempts before returning error (default: 3) |

## Data Flow

1. Worker spawned → tmux session created → `pipe-pane` captures raw terminal output to log file
2. `read_log_tail` reads last N lines from log → `_strip_ansi` removes ANSI codes → clean text returned
3. `_wait_for_pm_activation` polls clean text for `"Professional Mode: ON"` every 1s for up to 300s
4. If not confirmed after 300s, retry (up to 3 times) → if all fail, return error dict

## Error Handling

- ANSI stripping is defensive — if regex misses an edge case, the worst outcome is the same as before (match fails, retry kicks in)
- Higher timeouts mean failed PM activation takes longer to report, but this is acceptable — 15 minutes for an ollama model is reasonable

## Testing Strategy

**ANSI stripping tests (new):**
1. `test_read_log_tail_strips_ansi` — Verify ANSI codes are removed from output
2. `test_read_log_tail_strips_carriage_returns` — Verify `\r` is removed
3. `test_read_log_tail_preserves_clean_text` — Verify clean text passes through unchanged

**Default value test (update):**
- Update `test_pm_params_have_defaults` to assert `pm_timeout=300` and `pm_max_retries=3`

**Existing tests:** All pass without changes — they use mocked `read_log_tail` that returns clean strings, which is now consistent with the real behavior (stripping happens in `read_log_tail` before tests see it).

## Implementation Notes

- The ANSI regex is compiled once at module level (`_ANSI_RE`) for performance — it's called on every poll cycle (every 1s)
- `\r` stripping is included because tmux pipe-pane output includes carriage returns that could affect string matching
- The `_strip_ansi` function is intentionally module-level (not a method) because it's a pure function with no state
- OSC sequences (`\x1b]...\x07`) are stripped because tmux logs contain terminal title sequences and hyperlink sequences
