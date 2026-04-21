# Heartbeat Worker Listing Design

> **Created:** 2026-03-09
> **Status:** Design Complete

## Summary

The current heartbeat message (`[TRON] *Heartbeat* | Workers: 0 active | Objective: none | Progress: 0/0`) shows only aggregate counts, which is useless for understanding what's actually happening. Replace it with per-worker detail lines showing each active worker's name, task description, and professional mode workflow stage.

When no workers are active, show a simple default: `[TRON] *Heartbeat* | No active workers`.

## Architecture

Two-function change across two files. `format_heartbeat()` in `notifications.py` gets a new signature accepting a list of worker info dicts. `post_heartbeat()` in `main.py` builds that list by joining `workers.task_id → tasks.description` and calling `_get_worker_workflow_stage()` per running worker. The global objective and progress fields are removed — they're redundant once each worker's task and stage are visible.

## Components

### Modified: `format_heartbeat()` (`src/tron/notifications.py`)

**Current signature:**
```python
def format_heartbeat(workers_active: int, objective: str | None, task_progress: str | None) -> str
```

**New signature:**
```python
def format_heartbeat(workers: list[dict]) -> str
```

Each dict in `workers` has:
- `id` (str): worker name
- `description` (str | None): task description from `tasks` table
- `workflow_stage` (str | None): from robertpowers.db

**Output when workers present:**
```
*Heartbeat*
• worker-abc — "Implement auth flow" (executing)
• worker-def — "Fix CSS layout" (brainstorming)
```

**Output when no workers (default):**
```
*Heartbeat* | No active workers
```

Truncate task descriptions longer than 60 characters with ellipsis to keep Slack messages readable. If `description` is None, show "no task". If `workflow_stage` is None, show "unknown".

### Modified: `post_heartbeat()` (`src/tron/main.py`)

Replace the current logic that passes aggregate count/objective/progress with:

1. Get running workers via `self.registry.get_running_workers()` (existing)
2. For each running worker:
   - Get task description: query `tasks` table by `worker.task_id` (new registry method needed)
   - Get workflow stage: call `self._get_worker_workflow_stage(worker["tmux_session"])` (existing)
3. Build list of `{id, description, workflow_stage}` dicts
4. Call `format_heartbeat(worker_list)`

### Modified: `WorkerRegistry` (`src/tron/worker_registry.py`)

Add a method to get task description by ID:

```python
def get_task_description(self, task_id: int) -> str | None
```

Simple `SELECT description FROM tasks WHERE id = ?`. Returns None if task_id is None or not found.

## Data Flow

```
TronDaemon.post_heartbeat()
  ├─ WorkerRegistry.get_running_workers()
  │  └─ SQL: SELECT * FROM workers WHERE status = 'running'
  ├─ For each worker:
  │  ├─ WorkerRegistry.get_task_description(worker["task_id"])
  │  │  └─ SQL: SELECT description FROM tasks WHERE id = ?
  │  └─ TronDaemon._get_worker_workflow_stage(worker["tmux_session"])
  │     └─ pane_pid → session_id file → robertpowers.db query
  └─ format_heartbeat(worker_list)
     └─ SlackBot.post_message()
```

## Error Handling

- `task_id` is None (worker spawned without a task): show "no task" in the description slot
- `_get_worker_workflow_stage()` returns None (pane gone, DB missing, etc.): show "unknown" in the stage slot
- `get_task_description()` returns None (task deleted or ID invalid): show "no task"
- No running workers: format returns the default single-line message

All error paths produce valid output — no crashes, just degraded detail.

## Testing Strategy

- **`test_format_heartbeat_with_workers`**: Two workers → verify bullet format with names, descriptions, stages
- **`test_format_heartbeat_no_workers`**: Empty list → verify "No active workers" default
- **`test_format_heartbeat_truncates_long_description`**: 80-char description → verify truncated to 60 + ellipsis
- **`test_format_heartbeat_none_description`**: None description → verify "no task" shown
- **`test_format_heartbeat_none_stage`**: None workflow_stage → verify "unknown" shown
- **`test_get_task_description`**: Valid task_id → returns description string
- **`test_get_task_description_none`**: None task_id → returns None
- **`test_post_heartbeat_builds_worker_list`**: Mock registry + workflow stage, verify format_heartbeat called with correct dicts

## Implementation Notes

- The `_get_worker_workflow_stage()` call per worker involves file I/O + SQLite query. With typical worker counts (1-3), this is negligible. If worker counts grow, consider caching, but YAGNI for now.
- The old `format_heartbeat` signature is not used anywhere else — safe to change without backwards compatibility.
- `read_task_ledger()` and `get_active_objective()` calls in `post_heartbeat()` can be removed entirely.
