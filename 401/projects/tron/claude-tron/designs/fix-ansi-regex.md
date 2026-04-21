# Fix ANSI Escape Code Stripping Regex

## Problem
The current regex in `src/tron/tmux_manager.py` line 15 doesn't strip DEC private mode sequences
like `\x1b[?2026l` and `\x1b[?2026h` (bracket paste mode). These appear as garbled `[?2026l[?2026h`
in log output. The regex also doesn't handle `~` terminated sequences.

## Solution
1. Update `_ANSI_RE` to add optional DEC private mode prefix chars (`[?!>]*`) and `~` terminator.
2. Update `_strip_ansi` to collapse 3+ consecutive newlines to 2.

## Files Modified
- `src/tron/tmux_manager.py` (lines 15 and 18-20 only)
