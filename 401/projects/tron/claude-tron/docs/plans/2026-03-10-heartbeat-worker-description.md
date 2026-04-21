# Heartbeat Worker Description Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use robertpowers:executing-plans to implement this plan task-by-task.

**Goal:** Show worker objective in heartbeat instead of "no task" by storing description on worker row.

**Architecture:** Add `description TEXT` column to workers table, populate from objective at spawn time, read directly in `post_heartbeat()` instead of joining through tasks table.

**Tech Stack:** Python, SQLite, pytest

---

## Task 1: DB schema + worker_registry — Add description column and pass-through

**Files:**
- Modify: `src/tron/db.py:32-42`
- Modify: `src/tron/worker_registry.py:84-92`
- Modify: `tests/test_worker_registry.py`

**Step 1: Write tests for description in register_worker and get_running_workers**

Add to `tests/test_worker_registry.py` at the end of `class TestWorkers`:

```python
    def test_register_worker_stores_description(self, registry):
        registry.register_worker("w-1", "claude-max", "tron-w-1", description="Fix auth bug")
        w = registry.get_worker("w-1")
        assert w["description"] == "Fix auth bug"

    def test_register_worker_description_defaults_empty(self, registry):
        registry.register_worker("w-1", "claude-max", "tron-w-1")
        w = registry.get_worker("w-1")
        assert w["description"] == ""

    def test_get_running_workers_includes_description(self, registry):
        registry.register_worker("w-1", "claude-max", "tron-w-1", description="Deploy service")
        running = registry.get_running_workers()
        assert len(running) == 1
        assert running[0]["description"] == "Deploy service"
```

Run:
```bash
python -m pytest tests/test_worker_registry.py -v -k "description"
```

Expected: FAIL — `description` column does not exist yet.

**Step 2: Add description column to DB schema**

In `src/tron/db.py`, modify the workers CREATE TABLE (line 32-42) to add `description TEXT NOT NULL DEFAULT ''` after the `repo` column:

```sql
CREATE TABLE IF NOT EXISTS workers (
    id TEXT PRIMARY KEY,
    type TEXT NOT NULL,
    machine TEXT,
    repo TEXT,
    description TEXT NOT NULL DEFAULT '',
    tmux_session TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'running',
    task_id INTEGER REFERENCES tasks(id),
    spawned_at TEXT NOT NULL DEFAULT (datetime('now')),
    finished_at TEXT
);
```

**Step 3: Add description parameter to register_worker**

In `src/tron/worker_registry.py`, modify `register_worker` (lines 84-92):

```python
    def register_worker(
        self, worker_id: str, worker_type: str, tmux_session: str,
        machine: str | None = None, repo: str | None = None, task_id: int | None = None,
        description: str = "",
    ) -> None:
        self._conn.execute(
            "INSERT INTO workers (id, type, machine, repo, tmux_session, task_id, description) VALUES (?, ?, ?, ?, ?, ?, ?)",
            (worker_id, worker_type, machine, repo, tmux_session, task_id, description),
        )
        self._conn.commit()
```

Run:
```bash
python -m pytest tests/test_worker_registry.py -v
```

Expected: All tests pass including new description tests.

**Step 4: Stage changes**

```bash
git add src/tron/db.py src/tron/worker_registry.py tests/test_worker_registry.py
```

Expected: Changes staged.

---

## Task 2: main.py — Wire description through spawn and simplify heartbeat

**Files:**
- Modify: `src/tron/main.py:394,550-569`
- Modify: `tests/test_daemon.py`

**Step 1: Update heartbeat tests**

In `tests/test_daemon.py`, update `TestHeartbeatWorkerListing`:

Replace `test_post_heartbeat_passes_worker_details`:
```python
    def test_post_heartbeat_passes_worker_details(self, daemon):
        """post_heartbeat builds worker detail list from registry + workflow stage."""
        daemon.registry.get_running_workers.return_value = [
            {"id": "w-1", "tmux_session": "tron-w-1", "description": "Fix auth bug"},
        ]
        daemon._last_heartbeat = 0
        with patch.object(daemon, '_get_worker_workflow_stage', return_value='executing'):
            daemon.post_heartbeat()
        msg = daemon.slack.post_message.call_args[0][0]
        assert "w-1" in msg
        assert "executing" in msg
        assert "Fix auth bug" in msg
```

Replace `test_post_heartbeat_includes_task_description`:
```python
    def test_post_heartbeat_includes_worker_description(self, daemon):
        """post_heartbeat reads description directly from worker row."""
        daemon.registry.get_running_workers.return_value = [
            {"id": "w-1", "tmux_session": "tron-w-1", "description": "Fix the bug"},
        ]
        daemon._last_heartbeat = 0
        with patch.object(daemon, '_get_worker_workflow_stage', return_value='brainstorming'):
            daemon.post_heartbeat()
        msg = daemon.slack.post_message.call_args[0][0]
        assert "Fix the bug" in msg
```

Run:
```bash
python -m pytest tests/test_daemon.py::TestHeartbeatWorkerListing -v
```

Expected: FAIL — `post_heartbeat()` still calls `get_task_description`.

**Step 2: Simplify post_heartbeat and wire description at spawn**

In `src/tron/main.py`, replace `post_heartbeat` (lines 550-569):

```python
    def post_heartbeat(self):
        """Post heartbeat to Slack at configured interval."""
        heartbeat_interval = self.config.get("heartbeat_interval_seconds", 900)
        now = time.time()
        if now - self._last_heartbeat < heartbeat_interval:
            return
        self._last_heartbeat = now

        running = self.registry.get_running_workers()
        worker_details = []
        for w in running:
            stage = self._get_worker_workflow_stage(w["tmux_session"])
            worker_details.append({
                "id": w["id"],
                "description": w.get("description"),
                "workflow_stage": stage,
            })

        self.slack.post_message(format_heartbeat(worker_details))
```

Also in `src/tron/main.py`, update `_handle_spawn_worker` at line 394 to pass description:

Change:
```python
        self.registry.register_worker(worker_id, worker_type, session_name, repo=repo)
```

To:
```python
        self.registry.register_worker(worker_id, worker_type, session_name, repo=repo, description=objective)
```

Run:
```bash
python -m pytest tests/test_daemon.py -v
```

Expected: All tests pass.

**Step 3: Stage changes**

```bash
git add src/tron/main.py tests/test_daemon.py
```

Expected: Changes staged.

---

## Task 3: orchestrator_mcp.py — Wire description at MCP spawn path

**Files:**
- Modify: `src/tron/orchestrator_mcp.py:680`

**Step 1: Update register_worker call in spawn_worker**

No tests required: the orchestrator_mcp spawn path uses the same `register_worker()` method already tested in Task 1. The change is a single keyword argument addition to an existing call.

In `src/tron/orchestrator_mcp.py` at line 680, change:

```python
        self.registry.register_worker(worker_id, worker_type, session_name, repo=repo)
```

To:
```python
        self.registry.register_worker(worker_id, worker_type, session_name, repo=repo, description=objective)
```

Run:
```bash
python -m pytest tests/test_orchestrator_mcp.py -v 2>&1 | tail -5
```

Expected: All 82 tests pass (no breakage from adding keyword arg).

**Step 2: Stage changes**

```bash
git add src/tron/orchestrator_mcp.py
```

Expected: Changes staged.
