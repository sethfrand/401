# Grader ANSI Log Parsing Fix Design

> **Created:** 2026-03-06
> **Status:** Design Complete

## Summary

The grader produces valid JSON responses but `_call_grader` times out because its raw file read approach (`f.seek(byte_offset)` in text mode) doesn't properly handle ANSI escape codes. The tmux log contains cursor movement sequences (`\x1b[1C`, `\x1b[1B`) interleaved with the JSON, and the byte-offset seek in text mode can misalign on multi-byte UTF-8 characters, producing garbled text that the JSON regex can't match.

The fix replaces the raw file operations with `read_log_tail()` which already handles ANSI stripping correctly. A baseline/delta comparison distinguishes new output from old.

## Architecture

```
Before (broken):
  _call_grader:
    pre_size = os.path.getsize(log_path)     # byte offset
    send prompt
    poll:
      f.seek(pre_size)                        # text mode + byte offset = undefined
      new_text = _strip_ansi(f.read())        # ANSI still garbled
      regex match JSON                        # fails

After (fixed):
  _call_grader:
    baseline = self.tmux.read_log_tail(session, lines=200)  # clean stripped text
    send prompt
    poll:
      current = self.tmux.read_log_tail(session, lines=200) # clean stripped text
      delta = current[len(baseline):] if prefix matches, else current
      regex match JSON in delta               # works
```

## Components

### 1. `_call_grader` method (`src/tron/orchestrator_mcp.py:134-196`)

Replace the file-based polling with `read_log_tail` baseline comparison:

- **Remove:** `os.path.getsize(log_path)`, `open(log_path)`, `f.seek(pre_size)`, `_strip_ansi(f.read())`
- **Add before prompt:** `baseline = self.tmux.read_log_tail(self._grader_session, lines=200)`
- **Replace poll body:** `current = self.tmux.read_log_tail(...)`, compute delta by slicing off baseline prefix
- **Keep unchanged:** JSON regex on line 172, `json.loads`, `/clear` send, 120s timeout, grade F fallback

### 2. Import cleanup

Check if `_strip_ansi` import at line 24 is still used elsewhere. If only usage was in `_call_grader`, remove the import.

## Error Handling

- `read_log_tail` returns `"No log file found for {name}"` on missing file — JSON regex won't match, poll continues (same as current `except FileNotFoundError: continue`)
- If log was truncated between baseline and poll (baseline not a prefix of current), fall back to searching full `current` text — no data lost
- Timeout unchanged — 120s, returns grade F

## Testing Strategy

Update 3 existing tests in `TestPersistentGrader`:

- `test_call_grader_reads_json_from_log`: Mock `read_log_tail` to return baseline then baseline + JSON instead of writing to file
- `test_call_grader_sends_clear_after_response`: Same mock pattern
- `test_call_grader_returns_f_on_timeout`: Mock `read_log_tail` to return unchanged baseline

No new tests needed — same behavior, different implementation.

## Files Changed

| File | Change |
|------|--------|
| `src/tron/orchestrator_mcp.py` | Refactor `_call_grader` to use `read_log_tail` instead of raw file ops; possibly remove `_strip_ansi` import |
| `tests/test_orchestrator_mcp.py` | Update 3 `_call_grader` tests to mock `read_log_tail` instead of file writes |

## Not Changed

- `src/tron/tmux_manager.py` — `read_log_tail` and `_strip_ansi` work correctly as-is
- `_ensure_grader` — readiness detection uses `read_log_tail` already
- JSON regex — the pattern itself is correct; the input was garbled
