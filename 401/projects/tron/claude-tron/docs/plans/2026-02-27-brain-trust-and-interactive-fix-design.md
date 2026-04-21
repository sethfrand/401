# Brain Trust & Interactive Mode Fix Design

> **Created:** 2026-02-27
> **Status:** Design Complete

## Summary

The brain still fails to start because of two bugs in `check_brain()`:

1. **`-p` flag is print-and-exit mode** — The brain spawns, responds once, then exits. The `-p` flag was misidentified as "pass prompt" but it actually means "print response and exit." The brain needs to be an interactive long-running session.

2. **Trust dialog blocks interactive sessions** — The `-p` flag happens to skip the workspace trust dialog, but switching to interactive mode (with `--system-prompt`) re-exposes the trust prompt. The claude-tron directory has never been interactively opened, so it has no trust entry in `~/.claude.json`.

## Architecture

Two targeted changes to `src/tron/main.py`:

1. **`ensure_brain_trusted(brain_cwd)`** — New standalone function called once at daemon startup. Reads `~/.claude.json`, checks if `brain_cwd` has a project entry with `hasTrustDialogAccepted: true`, adds a minimal entry if missing, writes back. Uses file locking to avoid races with concurrent Claude Code instances.

2. **Fix `check_brain()` line 141** — Replace `-p {shlex.quote(system_prompt)}` with `--system-prompt {shlex.quote(system_prompt)}`. This creates an interactive session that stays alive and can receive messages via tmux `send_keys`.

## Components

### Trust Entry Writer (`ensure_brain_trusted`)

Location: `src/tron/main.py` (module-level function)

Behavior:
1. Read `~/.claude.json` (JSON file, ~35KB)
2. Navigate to `projects[brain_cwd]`
3. If key missing or `hasTrustDialogAccepted` is not `true`, add minimal entry:
   ```json
   {
     "allowedTools": [],
     "hasTrustDialogAccepted": true
   }
   ```
4. Write back to `~/.claude.json`
5. Log whether trust was already present or newly added

Called in `main()` after config is loaded, before the daemon loop starts.

### Brain Command Fix (`check_brain`)

Change line 141 from:
```python
full_cmd = f"{brain_cmd} -p {shlex.quote(system_prompt)}"
```
to:
```python
full_cmd = f"{brain_cmd} --system-prompt {shlex.quote(system_prompt)}"
```

This makes the brain an interactive session that:
- Receives the system prompt as its initial context
- Stays alive in the tmux session
- Can receive messages via `send_keys`
- Produces log output as it works (keeping the log mtime liveness check happy)

## Testing Strategy

- No new tests for `ensure_brain_trusted`: it writes to `~/.claude.json` which is a user-global file. Mocking file I/O for this would be testing the mock, not the behavior. Integration-tested manually.
- No new tests for the `-p` → `--system-prompt` change: `check_brain()` has no unit tests and is integration-tested via `make run`.
- Existing 73 tests must still pass (import check).

## Implementation Notes

- `~/.claude.json` is Claude Code's internal state file. The format could change in future versions. The trust writer should be defensive: if the file can't be read or parsed, log a warning and continue (the brain may still work if trust was previously granted interactively).
- The `projects` dict uses absolute paths as keys. The `brain_cwd` must be resolved to an absolute path before lookup.
- File locking (`fcntl.flock`) prevents races with concurrent Claude Code processes reading/writing the same file.
