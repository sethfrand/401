# Worker Lifecycle Redesign Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use robertpowers:executing-plans to implement this plan task-by-task.

**Goal:** Change the `.done` marker from a kill signal to an idle notification, give the brain lifecycle control via a new `kill_worker` MCP tool, fix ANSI stripping in `get_worker_log`, and update the brain system prompt.

**Architecture:** Daemon detects `.done` → notifies brain "worker idle" → brain reviews log → brain decides to kill or send more work. Daemon never auto-kills on `.done`. ANSI codes stripped from all brain-bound log content.

**Tech Stack:** Python, pytest, FastMCP, tmux

---

## Task 1: Fix ANSI stripping in get_worker_log

**Files:**
- Modify: `src/tron/orchestrator_mcp.py:297-306`
- Modify: `tests/test_orchestrator_mcp.py`

This is an independent bug fix — `get_worker_log()` reads log files directly without stripping ANSI codes, while `TmuxManager.read_log_tail()` does strip them. The brain receives garbled output.

**Step 1: Write failing test for ANSI stripping**

Add test to `tests/test_orchestrator_mcp.py` after the existing `test_get_worker_log_reads_file` test (around line 146):

```python
def test_get_worker_log_strips_ansi(self, tools, tmp_path):
    """get_worker_log strips ANSI escape codes from output."""
    log_path = tmp_path / "tron-w1.log"
    log_path.write_text("normal\n\x1b[32mgreen text\x1b[0m\n\x1b[1;31mbold red\x1b[0m\n")
    tools.tmux.get_log_path.return_value = str(log_path)
    result = tools.get_worker_log("w1", lines=10)
    assert "\x1b[" not in result
    assert "green text" in result
    assert "bold red" in result
```

**Step 2: Run test — verify it fails**

```bash
cd /Users/roberthyatt/Code/claude-tron && python3 -m pytest tests/test_orchestrator_mcp.py::TestOrchestratorTools::test_get_worker_log_strips_ansi -v
```

Expected: FAIL — `\x1b[` found in result because ANSI codes are not stripped.

**Step 3: Import `_strip_ansi` and apply in `get_worker_log()`**

In `src/tron/orchestrator_mcp.py`, add import at top (after existing imports, around line 20):

```python
from tron.tmux_manager import _strip_ansi
```

Then modify `get_worker_log` method (lines 297-306) to apply stripping:

```python
def get_worker_log(self, worker_id: str, lines: int = 50) -> str:
    """Read the last N lines of a worker's log."""
    session_name = f"tron-{worker_id}"
    log_path = self.tmux.get_log_path(session_name)
    try:
        with open(log_path) as f:
            all_lines = f.readlines()
        return _strip_ansi("".join(all_lines[-lines:]))
    except FileNotFoundError:
        raise ValueError(f"No log file found for worker '{worker_id}'")
```

**Step 4: Run test — verify it passes**

```bash
cd /Users/roberthyatt/Code/claude-tron && python3 -m pytest tests/test_orchestrator_mcp.py::TestOrchestratorTools::test_get_worker_log_strips_ansi -v
```

Expected: PASS

**Step 5: Run all orchestrator tests to verify no regressions**

```bash
cd /Users/roberthyatt/Code/claude-tron && python3 -m pytest tests/test_orchestrator_mcp.py -v
```

Expected: All tests PASS

**Step 6: Stage changes**

```bash
cd /Users/roberthyatt/Code/claude-tron && git add src/tron/orchestrator_mcp.py tests/test_orchestrator_mcp.py
```

---

## Task 2: Add kill_worker MCP tool

**Files:**
- Modify: `src/tron/orchestrator_mcp.py` (OrchestratorTools class + MCP wrapper)
- Modify: `tests/test_orchestrator_mcp.py`

New MCP tool that the brain calls to explicitly kill a worker and mark it completed.

**Step 1: Write tests for kill_worker**

Add a new test class to `tests/test_orchestrator_mcp.py`:

```python
class TestKillWorker:
    def test_kill_worker_kills_session_and_updates_registry(self, tools, registry, mock_tmux):
        """kill_worker kills tmux session and marks worker completed."""
        registry.register_worker("w1", "claude-sonnet", "tron-w1", repo="/tmp")
        result = tools.kill_worker("w1")
        mock_tmux.kill_session.assert_called_once_with("tron-w1")
        assert registry.get_worker("w1")["status"] == "completed"
        events = registry.get_recent_events(limit=1)
        assert events[0]["event_type"] == "worker_finished"
        assert "killed" in result.lower() or "completed" in result.lower()

    def test_kill_worker_unknown_id_raises(self, tools):
        """kill_worker with unknown worker_id raises ValueError."""
        with pytest.raises((ValueError, KeyError)):
            tools.kill_worker("nonexistent")
```

**Step 2: Run tests — verify they fail**

```bash
cd /Users/roberthyatt/Code/claude-tron && python3 -m pytest tests/test_orchestrator_mcp.py::TestKillWorker -v
```

Expected: FAIL — `kill_worker` method does not exist.

**Step 3: Implement kill_worker in OrchestratorTools**

Add method to `OrchestratorTools` class in `src/tron/orchestrator_mcp.py` (after `get_worker_log`, around line 306):

```python
def kill_worker(self, worker_id: str) -> str:
    """Kill a worker's tmux session and mark it completed."""
    session_name = f"tron-{worker_id}"
    self.tmux.kill_session(session_name)
    self.registry.update_worker_status(worker_id, "completed")
    self.registry.log_event("worker_finished", worker_id=worker_id)
    return f"Worker {worker_id} killed and marked completed."
```

**Step 4: Add FastMCP wrapper**

In `_create_mcp_server()` function, after the existing `get_worker_log` wrapper (around line 370):

```python
@mcp.tool()
def kill_worker(worker_id: str) -> str:
    """Kill a worker's tmux session and mark it completed. Use after reviewing worker log."""
    return tools.kill_worker(worker_id)
```

**Step 5: Run tests — verify they pass**

```bash
cd /Users/roberthyatt/Code/claude-tron && python3 -m pytest tests/test_orchestrator_mcp.py::TestKillWorker -v
```

Expected: PASS

**Step 6: Run all orchestrator tests**

```bash
cd /Users/roberthyatt/Code/claude-tron && python3 -m pytest tests/test_orchestrator_mcp.py -v
```

Expected: All tests PASS

**Step 7: Stage changes**

```bash
cd /Users/roberthyatt/Code/claude-tron && git add src/tron/orchestrator_mcp.py tests/test_orchestrator_mcp.py
```

---

## Task 3: Rewrite check_workers() to idle-notification and update daemon tests

**Files:**
- Modify: `src/tron/main.py:22-27,327-355`
- Modify: `src/tron/notifications.py`
- Modify: `tests/test_daemon.py`

Changes `.done` marker path from auto-kill to idle notification. Adds `format_worker_idle` helper.

**Step 1: Add format_worker_idle to notifications.py**

Add to `src/tron/notifications.py` after `format_worker_completed` (after line 22):

```python
def format_worker_idle(worker_id: str) -> str:
    return f"*Worker Idle:* `{worker_id}` went idle (stop hook fired). Brain notified."
```

**Step 2: Update import in main.py**

In `src/tron/main.py`, update the `from tron.notifications import` block (lines 22-27) to include `format_worker_idle`:

```python
from tron.notifications import (
    format_worker_spawned, format_worker_completed, format_worker_failed,
    format_worker_idle,
    format_heartbeat, format_brain_restarted, format_brain_circuit_breaker,
    format_objective_received,
    format_task_progress, format_plan_ready, format_blocked,
)
```

**Step 3: Rewrite tests in test_daemon.py**

Replace the entire `TestCheckWorkersDoneMarker` class with updated tests:

```python
class TestCheckWorkersDoneMarker:
    def test_done_marker_notifies_brain_idle(self, daemon):
        """Worker with .done marker triggers idle notification, NOT completion."""
        worker = {"id": "w1", "tmux_session": "tron-w1"}
        daemon.registry.get_running_workers.return_value = [worker]
        marker = os.path.join(daemon.tmux.log_dir, "tron-w1.done")
        with open(marker, "w") as f:
            f.write("2026-03-01T00:00:00Z")
        daemon.check_workers()
        # Brain should be notified with "went idle", not "completed"
        daemon.brain.send_message.assert_called_once()
        msg = daemon.brain.send_message.call_args[0][0]
        assert "went idle" in msg
        assert "kill_worker" in msg
        # Marker should be cleaned up
        assert not os.path.exists(marker)

    def test_done_marker_does_not_kill_session(self, daemon):
        """Worker idle via .done marker does NOT kill tmux session."""
        worker = {"id": "w1", "tmux_session": "tron-w1"}
        daemon.registry.get_running_workers.return_value = [worker]
        marker = os.path.join(daemon.tmux.log_dir, "tron-w1.done")
        with open(marker, "w") as f:
            f.write("2026-03-01T00:00:00Z")
        daemon.check_workers()
        daemon.tmux.kill_session.assert_not_called()

    def test_done_marker_does_not_update_registry(self, daemon):
        """Worker idle via .done marker does NOT change registry status."""
        worker = {"id": "w1", "tmux_session": "tron-w1"}
        daemon.registry.get_running_workers.return_value = [worker]
        marker = os.path.join(daemon.tmux.log_dir, "tron-w1.done")
        with open(marker, "w") as f:
            f.write("2026-03-01T00:00:00Z")
        daemon.check_workers()
        daemon.registry.update_worker_status.assert_not_called()

    def test_dead_session_still_detected(self, daemon):
        """Worker whose tmux session died is still detected (fallback)."""
        worker = {"id": "w2", "tmux_session": "tron-w2"}
        daemon.registry.get_running_workers.return_value = [worker]
        daemon.tmux.has_session.return_value = False
        daemon.check_workers()
        daemon.registry.update_worker_status.assert_called_once_with("w2", "completed")

    def test_live_worker_not_touched(self, daemon):
        """Worker with live session and no .done marker is left alone."""
        worker = {"id": "w3", "tmux_session": "tron-w3"}
        daemon.registry.get_running_workers.return_value = [worker]
        daemon.tmux.has_session.return_value = True
        daemon.check_workers()
        daemon.registry.update_worker_status.assert_not_called()
```

**Step 4: Run tests — verify 3 new tests fail, 2 existing pass**

```bash
cd /Users/roberthyatt/Code/claude-tron && python3 -m pytest tests/test_daemon.py -v
```

Expected: `test_done_marker_notifies_brain_idle` FAIL (message says "completed" not "went idle"), `test_done_marker_does_not_kill_session` FAIL (kill_session IS called), `test_done_marker_does_not_update_registry` FAIL (registry IS updated). The two unchanged tests should pass.

**Step 5: Rewrite check_workers() .done marker path in main.py**

Replace the `.done` marker block in `check_workers()` (lines 333-345):

```python
    def check_workers(self):
        """Check running workers for completion signals."""
        for worker in self.registry.get_running_workers():
            worker_id = worker["id"]
            session_name = worker["tmux_session"]

            # Primary: check for .done marker from stop hook
            marker_path = os.path.join(self.tmux.log_dir, f"{session_name}.done")
            if os.path.exists(marker_path):
                os.remove(marker_path)
                # Do NOT kill session or update registry — brain controls lifecycle
                self.slack.post_message(format_worker_idle(worker_id))
                self.brain.send_message(
                    f"Worker {worker_id} went idle (stop hook fired). "
                    f"Use get_worker_log to review its output, then either "
                    f"kill_worker to release it or send_to_worker to give it more work."
                )
                continue

            # Fallback: session died (crash, OOM, etc.)
            if not self.tmux.has_session(session_name):
                self.registry.update_worker_status(worker_id, "completed")
                self.registry.log_event("worker_finished", worker_id=worker_id)
                self.slack.post_message(format_worker_completed(worker_id, "Session ended"))
                self.brain.send_message(
                    f"Worker {worker_id} has completed. "
                    f"Use get_worker_log to review its output."
                )
```

**Step 6: Run tests — verify all pass**

```bash
cd /Users/roberthyatt/Code/claude-tron && python3 -m pytest tests/test_daemon.py -v
```

Expected: All 5 tests PASS

**Step 7: Stage changes**

```bash
cd /Users/roberthyatt/Code/claude-tron && git add src/tron/main.py src/tron/notifications.py tests/test_daemon.py
```

---

## Task 4: Rewrite brain system prompt Section 7

**Files:**
- Modify: `src/brain/system_prompt.md:209-234`

No tests required: pure documentation change to an LLM system prompt. No executable code.

**Step 1: Replace Section 7 content**

Replace lines 209-234 of `src/brain/system_prompt.md` with:

```markdown
## 7. Worker Lifecycle Management

You control the lifecycle of workers. The daemon monitors workers and notifies you
when they go idle — **you** decide whether to kill them or send more work.

### Idle Notifications

The daemon sends you an idle notification when a worker's stop hook fires:

> "Worker {id} went idle (stop hook fired). Use get_worker_log to review its output,
> then either kill_worker to release it or send_to_worker to give it more work."

**When you receive an idle notification:**
1. Call `get_worker_log` to review the worker's output.
2. **If the worker completed its objective:** Call `kill_worker` to release it.
3. **If the worker went idle prematurely** (e.g., after PM activation, before receiving
   its objective): **Do nothing.** The daemon's spawn pipeline will deliver the objective
   automatically. Wait for the next idle notification.
4. **If the worker needs more work:** Call `send_to_worker` with the next instruction.

### Worker Readiness

A worker is only **ready** when its professional mode is set to "ON". Before PM is on:
- The **only** action you should take is sending `/activate-professional-mode`
- Then **wait** for the idle notification confirming PM activation completed
- The daemon's spawn pipeline handles this automatically — you rarely need to intervene

### Dead Session Fallback

If a worker's tmux session crashes (OOM, process killed, etc.), the daemon detects it
and sends a different notification:

> "Worker {id} has completed. Use get_worker_log to review its output."

This is a terminal event — the session is already gone. Review the log and decide
whether to respawn a new worker for the objective.

### Prohibited

- Calling `get_worker_status` or `get_worker_log` in a polling loop while waiting
- Posting "still running" or "checking status" messages to Slack
- Killing workers directly via bash/tmux commands — always use `kill_worker`

**Why:** Each status check inflates your context window. Polling 20 times in 10 minutes
wastes ~40k tokens on "still running" messages and can trigger API errors.

**Exception:** If Robert asks about worker status, you may check once with
`get_worker_status` and report back.
```

**Step 2: Verify the prompt reads correctly**

```bash
cd /Users/roberthyatt/Code/claude-tron && head -250 src/brain/system_prompt.md | tail -60
```

Expected: Section 7 shows "Worker Lifecycle Management" with the new content.

**Step 3: Stage changes**

```bash
cd /Users/roberthyatt/Code/claude-tron && git add src/brain/system_prompt.md
```
