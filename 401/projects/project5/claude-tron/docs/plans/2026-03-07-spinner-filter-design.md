# Spinner Frame Filter Design

> **Created:** 2026-03-07
> **Status:** Design Complete

## Summary

Claude Code renders terminal spinner frames (e.g., `✶Gallivanting…`, `·Thinking…`) while thinking. Workers run in tmux sessions, so `get_worker_log` and `read_log_tail` capture every rendered frame. This floods logs with noise — the brain reported 90% of a 500-line log was spinner frames, with actual work buried at the end.

Fix: Add a line-level regex filter to `_strip_ansi` in `tmux_manager.py` that removes lines consisting of only a short phrase ending with `…` (U+2026), optionally prefixed by unicode decoration characters.

## Architecture

Single change to the existing `_strip_ansi` function in `src/tron/tmux_manager.py`. This is the chokepoint — both `read_log_tail` (used by grader, brain) and `get_worker_log` (used by orchestrator MCP) flow through it.

After ANSI codes are stripped and blank lines collapsed, apply a `re.sub` with `re.MULTILINE` to remove spinner lines.

```
_strip_ansi pipeline:
  1. Strip ANSI escape codes (existing)
  2. Strip spinner lines (NEW)
  3. Collapse blank lines (existing)
```

## Components

### 1. Spinner regex in `_strip_ansi` (`src/tron/tmux_manager.py:18-22`)

Add a compiled regex at module level:

```python
_SPINNER_RE = re.compile(r'^\s*[^\w\s]{0,3}\w[\w\s]{0,28}…\s*$', re.MULTILINE)
```

Pattern breakdown:
- `^\s*` — optional leading whitespace
- `[^\w\s]{0,3}` — up to 3 unicode decoration chars (✶, ·, ✳, ✢, ✻, ✽)
- `\w[\w\s]{0,28}` — a word of 1-29 chars (the verb like "Gallivanting", "Thinking")
- `…` — literal ellipsis (U+2026)
- `\s*$` — optional trailing whitespace

Apply between ANSI stripping and blank-line collapsing:

```python
def _strip_ansi(text: str) -> str:
    cleaned = _ANSI_RE.sub('', text)
    cleaned = _SPINNER_RE.sub('', cleaned)
    cleaned = re.sub(r'\n{3,}', '\n\n', cleaned)
    return cleaned
```

## Error Handling

| Failure | Behavior |
|---------|----------|
| Regex doesn't match a new spinner verb | Line passes through unfiltered — no harm, just noise |
| Regex accidentally matches a legitimate line | Unlikely — legitimate output lines are longer than 30 chars or don't end with `…` |

## Testing Strategy

### New test

**`test_strip_ansi_removes_spinner_lines`** in `tests/test_tmux_manager.py`: Feed `_strip_ansi` a string containing spinner frames mixed with real tool output. Assert spinner lines are removed and real output is preserved.

### No existing test changes

The new regex is additive — existing `_strip_ansi` behavior (ANSI stripping, blank line collapsing) is unchanged.

## Files Changed

| File | Change |
|------|--------|
| `src/tron/tmux_manager.py` | Add `_SPINNER_RE` and apply in `_strip_ansi` |
| `tests/test_tmux_manager.py` | Add `test_strip_ansi_removes_spinner_lines` |

## Not Changed

- `src/tron/orchestrator_mcp.py` — `get_worker_log` already calls `_strip_ansi`, benefits automatically
- `src/tron/orchestrator_mcp.py` `_call_grader` — uses `read_log_tail` which calls `_strip_ansi`, benefits automatically
