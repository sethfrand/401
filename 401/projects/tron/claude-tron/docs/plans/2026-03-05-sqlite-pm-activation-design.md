# SQLite-Direct Professional Mode Activation Design

> **Created:** 2026-03-05
> **Status:** Design Complete

## Summary

Replace the current professional mode (PM) activation mechanism in `spawn_worker` — which sends `/activate-professional-mode` via tmux and polls the log for confirmation (up to 3 retries × 300s timeout) — with a direct SQLite write to `~/.claude/robertpowers.db`. This eliminates the slow, brittle tmux-poll loop and replaces it with a near-instantaneous, deterministic DB write.

The key insight is that the robertpowers state-manager plugin stores `professional_mode` in a `sessions` table keyed by `terminal_session` (a UUID). The UUID is written to `~/.claude/robertpowers-session-{pane_pid}.id` when the worker session starts. We can read that file and write directly to the DB.

## Architecture

Single new method `_activate_pm_via_sqlite(session_name, timeout=30)` on `OrchestratorTools` replaces the retry loop in `spawn_worker` stages 4-5. The method:

1. Gets the tmux pane PID via `tmux list-panes`
2. Polls for the session ID file (Claude CLI writes it during init)
3. Reads the UUID
4. Writes `professional_mode='on'` to the DB

The existing `_wait_for_pm_activation` method is preserved (not deleted) but no longer called from `spawn_worker`.

## Components

### `_activate_pm_via_sqlite(session_name, timeout=30) -> bool`

Location: `src/tron/orchestrator_mcp.py`, method on `OrchestratorTools`

Steps:
1. `subprocess.run(["tmux", "list-panes", "-t", session_name, "-F", "#{pane_pid}"])` → capture stdout, strip whitespace
2. Poll `Path(f"~/.claude/robertpowers-session-{pane_pid}.id").expanduser()` every 1s up to `timeout` seconds
3. Read UUID from file (36-char string)
4. Open `~/.claude/robertpowers.db` with `sqlite3.connect(..., timeout=5)` + WAL mode pragma
5. Execute: `INSERT OR IGNORE INTO sessions (terminal_session, professional_mode) VALUES (?, 'on')`
6. Execute: `UPDATE sessions SET professional_mode='on', updated_at=datetime('now') WHERE terminal_session=?`
7. Commit, close, log INFO, return True
8. On any failure: log WARNING with reason, return False

### Modified `spawn_worker` (stages 4-5)

Before (current):
```python
pm_confirmed = False
for attempt in range(1, pm_max_retries + 1):
    self.tmux.send_keys(session_name, "/activate-professional-mode")
    if self._wait_for_pm_activation(session_name, timeout=pm_timeout):
        pm_confirmed = True
        break

if not pm_confirmed:
    return {"error": "..."}
```

After:
```python
if not self._activate_pm_via_sqlite(session_name, timeout=30):
    return {"error": f"Professional mode activation failed (SQLite write) for worker '{worker_id}'"}
```

### Parameter removal

Remove `pm_timeout: int = 300` and `pm_max_retries: int = 3` from:
- `OrchestratorTools.spawn_worker` signature
- `_create_mcp_server` inner `spawn_worker` function signature and call

## Data Flow

```
spawn_worker()
  → tmux.spawn_session()          # Stage 2: creates tmux session
  → _wait_for_ready()             # Stage 3: waits for Claude CLI ready
  → _activate_pm_via_sqlite()     # Stages 4-5: direct DB write
      → tmux list-panes           # get pane PID
      → poll session ID file      # wait for ~/.claude/robertpowers-session-{pid}.id
      → sqlite3.connect()         # open DB with WAL + busy_timeout
      → INSERT OR IGNORE          # create row if missing
      → UPDATE                    # set professional_mode='on'
  → registry.register_worker()   # Stage 6: register
  → tmux.send_keys(objective)    # Stage 6: send work
```

## Error Handling

| Failure | Behavior |
|---------|----------|
| `tmux list-panes` fails (non-zero exit) | log WARNING, return False |
| `tmux list-panes` returns empty/non-numeric PID | log WARNING, return False |
| Session ID file not found after timeout | log WARNING with "timed out waiting for session ID file", return False |
| `sqlite3.OperationalError` (locked, corrupt) | log WARNING with error, return False |
| `sqlite3.Error` (any other) | log WARNING with error, return False |

All failures cause `spawn_worker` to return `{"error": "..."}` (same pattern as current failure path).

## Testing Strategy

### Updated existing tests

**`TestSpawnWorker.test_spawn_worker_valid`** (line 58-85):
- Remove: assertion that `/activate-professional-mode` in `send_keys` calls
- Add: mock `_activate_pm_via_sqlite` to return True
- Assert: only objective is sent via `send_keys` (no PM command)

**`TestSpawnWorker.test_spawn_worker_ollama_singleton`** (line 98-116):
- Replace `_wait_for_pm_activation` mock with `_activate_pm_via_sqlite` mock

**`TestSpawnWorker.test_spawn_calls_ensure_claude_md_before_tmux`** (line 118-133):
- Replace `_wait_for_pm_activation` mock with `_activate_pm_via_sqlite` mock

**`TestSpawnWorkerModelName.test_ollama_uses_dynamic_command`** (line 201-215):
- Replace `_wait_for_pm_activation` mock with `_activate_pm_via_sqlite` mock

**`TestSpawnWorkerPmRetry`** class (lines 295-333):
- `test_retries_pm_activation` → Replace with: verify `_activate_pm_via_sqlite` called exactly once (no retry)
- `test_fails_after_max_retries` → Replace with: mock `_activate_pm_via_sqlite` returning False, verify error dict returned and worker not registered
- `test_pm_params_have_defaults` → Remove entirely (params are gone)

**`TestSpawnWorkerEnvVar`** (lines 336-362):
- Replace `_wait_for_pm_activation` mocks with `_activate_pm_via_sqlite` mocks

### New test class `TestActivatePmViaSqlite`

Tests use `tmp_path` fixture for temp DB and `unittest.mock.patch` for subprocess:

| Test | What it verifies |
|------|-----------------|
| `test_gets_pane_pid_via_tmux` | subprocess called with `["tmux", "list-panes", ...]` |
| `test_reads_session_id_file` | reads `~/.claude/robertpowers-session-{pid}.id` |
| `test_writes_professional_mode_on` | DB has `professional_mode='on'` after call |
| `test_returns_false_when_file_not_found` | returns False when session file never appears |
| `test_handles_missing_db_gracefully` | returns False (not exception) on sqlite error |
| `test_insert_or_ignore_creates_row` | row created when none exists before call |
| `test_update_overwrites_existing_row` | existing row updated to 'on' |

## Implementation Notes

- Use `subprocess.run(..., capture_output=True, text=True)` for tmux pane PID call (consistent with `TmuxManager` pattern)
- `Path("~/.claude/robertpowers.db").expanduser()` for DB path — hardcoded to match the plugin's convention
- `sqlite3.connect(str(db_path), timeout=5)` — `timeout` parameter sets busy_timeout in seconds
- Enable WAL: `conn.execute("PRAGMA journal_mode=WAL")` immediately after connect
- The two-statement upsert (`INSERT OR IGNORE` + `UPDATE`) is safe in WAL mode — no TOCTOU race because both run in the same connection
- `_wait_for_pm_activation` stays intact, just no longer called from `spawn_worker`
