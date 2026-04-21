# Heartbeat Worker Description Design

> **Created:** 2026-03-10
> **Status:** Design Complete

## Summary

The heartbeat currently shows "no task" for every worker because `workers.task_id` is never populated at spawn time. The objective string exists at both spawn paths (daemon and MCP) but is never stored on the worker row. This design adds a `description` column to the `workers` table, populates it from the objective at registration time, and reads it directly in `post_heartbeat()` — eliminating the dead `get_task_description()` join.

## Architecture

Add a `description TEXT` column to the `workers` table. Both spawn paths already have the objective string; they pass it through `register_worker()` which stores it. `post_heartbeat()` reads `w["description"]` directly from the worker row returned by `get_running_workers()`, replacing the current `get_task_description(task_id)` call that always returns `None`.

## Components

### 1. DB Schema (`src/tron/db.py`)
- Add `description TEXT` to the `workers` CREATE TABLE statement.

### 2. Worker Registry (`src/tron/worker_registry.py`)
- Add `description: str = ""` parameter to `register_worker()`.
- Include `description` in the INSERT statement.
- Ensure `get_running_workers()` returns the `description` column in its result dicts.

### 3. Daemon Spawn Path (`src/tron/main.py`)
- In `_handle_spawn_worker()`, pass `description=objective` to `register_worker()`.

### 4. MCP Spawn Path (`src/tron/orchestrator_mcp.py`)
- In `spawn_worker()`, pass `description=objective` to `register_worker()`.

### 5. Heartbeat Assembly (`src/tron/main.py`)
- In `post_heartbeat()`, read `w.get("description")` directly from the worker dict instead of calling `self.registry.get_task_description(w.get("task_id"))`.
- Remove the `get_task_description()` call from `post_heartbeat()` entirely.

## Data Flow

```
Brain spawn decision (objective string)
  → daemon _handle_spawn_worker() OR orchestrator spawn_worker()
    → registry.register_worker(description=objective)
      → workers table: description column populated
        → post_heartbeat() → get_running_workers() → w["description"]
          → format_heartbeat() → Slack message
```

## Error Handling

- If `description` is not provided (legacy callers), it defaults to empty string, and `format_heartbeat()` renders it as `"no task"` via the existing `or "no task"` fallback.
- No migration needed for existing DB rows — SQLite `ALTER TABLE ADD COLUMN` sets NULL for existing rows, which the formatter handles.

## Testing Strategy

1. **DB schema test** — verify `description` column exists after `init_db`.
2. **`register_worker` test** — verify description is stored and retrievable.
3. **`get_running_workers` test** — verify description is included in returned dicts.
4. **`post_heartbeat` test** — update existing `TestHeartbeatWorkerListing` tests to verify worker description appears in Slack message instead of "no task".

## Implementation Notes

- `get_task_description()` method remains on WorkerRegistry (tested, harmless) — just no longer called by heartbeat.
- The `workers.task_id` FK remains in schema for potential future task-decomposition workflow.
- Both spawn paths (daemon in main.py and MCP in orchestrator_mcp.py) must be updated to pass description.
