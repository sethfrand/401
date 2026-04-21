# Heartbeat Worker Listing Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use robertpowers:executing-plans to implement this plan task-by-task.

**Goal:** Replace the useless aggregate heartbeat message with per-worker detail lines showing each active worker's name, task description, and workflow stage.

**Architecture:** Two-function change. `format_heartbeat()` gets a new signature accepting a worker info list. `post_heartbeat()` builds that list from DB + workflow stage lookup. New `get_task_description()` registry method provides task text.

**Tech Stack:** Python, pytest, SQLite

---

## Task 1: Add `get_task_description` to WorkerRegistry

**Files:**
- Modify: `tests/test_worker_registry.py`
- Modify: `src/tron/worker_registry.py`

**Step 1: Write tests for `get_task_description`**

In `tests/test_worker_registry.py`, add a new test class after `TestTasks` (after line 51):

```python
class TestGetTaskDescription:
    def test_returns_description_for_valid_task(self, registry):
        obj_id = registry.create_objective("Test")
        task_id = registry.create_task(obj_id, "Implement auth flow", order_index=0)
        assert registry.get_task_description(task_id) == "Implement auth flow"

    def test_returns_none_for_missing_task(self, registry):
        assert registry.get_task_description(999) is None

    def test_returns_none_for_none_task_id(self, registry):
        assert registry.get_task_description(None) is None
```

Run:
```bash
python -m pytest tests/test_worker_registry.py::TestGetTaskDescription -v
```

Expected: 3 FAIL — `get_task_description` does not exist yet.

**Step 2: Implement `get_task_description`**

In `src/tron/worker_registry.py`, add after `update_task_status` (after line 72):

```python
    def get_task_description(self, task_id: int | None) -> str | None:
        if task_id is None:
            return None
        row = self._conn.execute(
            "SELECT description FROM tasks WHERE id = ?", (task_id,)
        ).fetchone()
        return row[0] if row else None
```

Run:
```bash
python -m pytest tests/test_worker_registry.py::TestGetTaskDescription -v
```

Expected: All 3 tests pass.

**Step 3: Run full registry test suite**

```bash
python -m pytest tests/test_worker_registry.py -v
```

Expected: All existing tests pass — no regressions.

**Step 4: Stage changes**

```bash
git add src/tron/worker_registry.py tests/test_worker_registry.py
```

---

## Task 2: Rewrite `format_heartbeat` and update tests

**Files:**
- Modify: `src/tron/notifications.py`
- Modify: `tests/test_notifications.py`

**Step 1: Update tests for new `format_heartbeat` signature**

In `tests/test_notifications.py`, replace the existing `test_heartbeat` test (line 35-39) and add new tests. Replace the `TestSystemNotifications` class's `test_heartbeat` method and add new test methods:

Replace:
```python
    def test_heartbeat(self):
        msg = format_heartbeat(workers_active=2, objective="Process D&D", task_progress="3/5")
        assert "2 active" in msg
        assert "Process D&D" in msg
        assert "3/5" in msg
```

With:
```python
    def test_heartbeat_with_workers(self):
        workers = [
            {"id": "worker-abc", "description": "Implement auth flow", "workflow_stage": "executing"},
            {"id": "worker-def", "description": "Fix CSS layout", "workflow_stage": "brainstorming"},
        ]
        msg = format_heartbeat(workers)
        assert "worker-abc" in msg
        assert "Implement auth flow" in msg
        assert "executing" in msg
        assert "worker-def" in msg
        assert "Fix CSS layout" in msg
        assert "brainstorming" in msg

    def test_heartbeat_no_workers(self):
        msg = format_heartbeat([])
        assert "No active workers" in msg

    def test_heartbeat_truncates_long_description(self):
        workers = [{"id": "w1", "description": "A" * 80, "workflow_stage": "executing"}]
        msg = format_heartbeat(workers)
        assert "A" * 60 in msg
        assert "..." in msg
        assert "A" * 80 not in msg

    def test_heartbeat_none_description(self):
        workers = [{"id": "w1", "description": None, "workflow_stage": "executing"}]
        msg = format_heartbeat(workers)
        assert "no task" in msg

    def test_heartbeat_none_stage(self):
        workers = [{"id": "w1", "description": "Do stuff", "workflow_stage": None}]
        msg = format_heartbeat(workers)
        assert "unknown" in msg
```

Run:
```bash
python -m pytest tests/test_notifications.py::TestSystemNotifications -v
```

Expected: 5 new tests FAIL (old signature), 2 existing brain tests still pass.

**Step 2: Implement new `format_heartbeat`**

In `src/tron/notifications.py`, replace the existing `format_heartbeat` function (lines 37-43):

Replace:
```python
def format_heartbeat(workers_active: int, objective: str | None, task_progress: str | None) -> str:
    obj_str = objective or "none"
    prog_str = task_progress or "N/A"
    return (
        f"*Heartbeat* | Workers: {workers_active} active | "
        f"Objective: {obj_str} | Progress: {prog_str}"
    )
```

With:
```python
def format_heartbeat(workers: list[dict]) -> str:
    if not workers:
        return "*Heartbeat* | No active workers"
    lines = ["*Heartbeat*"]
    for w in workers:
        desc = w.get("description") or "no task"
        if len(desc) > 60:
            desc = desc[:60] + "..."
        stage = w.get("workflow_stage") or "unknown"
        lines.append(f'• {w["id"]} — "{desc}" ({stage})')
    return "\n".join(lines)
```

Run:
```bash
python -m pytest tests/test_notifications.py::TestSystemNotifications -v
```

Expected: All 7 tests pass.

**Step 3: Run full notifications test suite**

```bash
python -m pytest tests/test_notifications.py -v
```

Expected: All tests pass — no regressions.

**Step 4: Stage changes**

```bash
git add src/tron/notifications.py tests/test_notifications.py
```

---

## Task 3: Update `post_heartbeat` in daemon to build worker detail list

**Files:**
- Modify: `src/tron/main.py`
- Modify: `tests/test_daemon.py`

**Step 1: Write test for new post_heartbeat behavior**

In `tests/test_daemon.py`, add a new test class for the heartbeat. First, add `format_heartbeat` to the existing imports from `tron.notifications` (if not already imported), and add `patch` from `unittest.mock` if not already imported.

Add new test class:

```python
class TestHeartbeatWorkerListing:
    def test_post_heartbeat_passes_worker_details(self, daemon):
        """post_heartbeat builds worker detail list from registry + workflow stage."""
        daemon.registry.register_worker("w-1", "claude-max", "tron-w-1", repo="/tmp", task_id=None)
        daemon._last_heartbeat = 0  # force heartbeat to fire
        with patch.object(daemon, '_get_worker_workflow_stage', return_value='executing'):
            daemon.post_heartbeat()
        msg = daemon.slack.post_message.call_args[0][0]
        assert "w-1" in msg
        assert "executing" in msg

    def test_post_heartbeat_no_workers_shows_default(self, daemon):
        """post_heartbeat shows default message when no workers running."""
        daemon._last_heartbeat = 0
        daemon.post_heartbeat()
        msg = daemon.slack.post_message.call_args[0][0]
        assert "No active workers" in msg

    def test_post_heartbeat_includes_task_description(self, daemon):
        """post_heartbeat includes task description from registry."""
        obj_id = daemon.registry.create_objective("Test objective")
        task_id = daemon.registry.create_task(obj_id, "Fix the bug", order_index=0)
        daemon.registry.register_worker("w-1", "claude-max", "tron-w-1", repo="/tmp", task_id=task_id)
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

Expected: 3 FAIL — `post_heartbeat` still uses old `format_heartbeat` signature.

**Step 2: Update `post_heartbeat` in `main.py`**

In `src/tron/main.py`, replace the `post_heartbeat` method (lines 550-567):

Replace:
```python
    def post_heartbeat(self):
        """Post heartbeat to Slack at configured interval."""
        heartbeat_interval = self.config.get("heartbeat_interval_seconds", 900)
        now = time.time()
        if now - self._last_heartbeat < heartbeat_interval:
            return
        self._last_heartbeat = now

        obj = self.registry.get_active_objective()
        objective_text = obj["text"] if obj else None
        running = self.registry.get_running_workers()

        ledger = read_task_ledger(self._ledger_path)
        progress = None
        if ledger:
            progress = f"{ledger.get('current_task', 0)}/{ledger.get('total_tasks', 0)}"

        self.slack.post_message(format_heartbeat(len(running), objective_text, progress))
```

With:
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
            desc = self.registry.get_task_description(w.get("task_id"))
            stage = self._get_worker_workflow_stage(w["tmux_session"])
            worker_details.append({
                "id": w["id"],
                "description": desc,
                "workflow_stage": stage,
            })

        self.slack.post_message(format_heartbeat(worker_details))
```

Also remove `read_task_ledger` from the imports in `main.py` if it is no longer used elsewhere. Check first:

```bash
grep -n "read_task_ledger" src/tron/main.py
```

If only used in `post_heartbeat`, remove it from the import line.

**Step 3: Run the new tests**

```bash
python -m pytest tests/test_daemon.py::TestHeartbeatWorkerListing -v
```

Expected: All 3 tests pass.

**Step 4: Run full daemon test suite**

```bash
python -m pytest tests/test_daemon.py -v
```

Expected: All tests pass — no regressions.

**Step 5: Stage changes**

```bash
git add src/tron/main.py tests/test_daemon.py
```
