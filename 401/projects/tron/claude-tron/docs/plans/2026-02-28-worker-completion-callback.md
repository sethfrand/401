# Worker Completion Callback Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use robertpowers:executing-plans to implement this plan task-by-task.

**Goal:** Push a completion notification from the daemon to the brain when a worker finishes, and add system prompt instructions telling the brain to wait instead of polling.

**Architecture:** One line added to `check_workers()` in `main.py` to call `brain.send_message()` alongside the existing `slack.post_message()`. New "Worker Monitoring" section appended to `system_prompt.md` with explicit wait-for-notification instructions.

**Tech Stack:** Python, Markdown

---

## Task 1: Daemon Worker Completion Notification

**Files:**
- Modify: `src/tron/main.py:331` (after existing `slack.post_message` in `check_workers()`)

**No tests required:** `main.py` has no test file. This is integration wiring — `brain.send_message()` is already tested in `test_brain_client.py`, and `check_workers()` detection logic is unchanged.

**Step 1: Add brain notification to check_workers()**

In `src/tron/main.py`, after line 331 (`self.slack.post_message(...)`), add the brain notification:

```python
                self.brain.send_message(
                    f"Worker {worker['id']} has completed. "
                    f"Use get_worker_log to review its output."
                )
```

The indentation must match the surrounding code (4 levels = 16 spaces, inside the `if not self.tmux.has_session(...)` block).

After this change, `check_workers()` should read:

```python
def check_workers(self):
    """Check running workers, mark dead ones as failed."""
    for worker in self.registry.get_running_workers():
        session_name = worker["tmux_session"]
        if not self.tmux.has_session(session_name):
            self.registry.update_worker_status(worker["id"], "completed")
            self.registry.log_event("worker_finished", worker_id=worker["id"])
            self.slack.post_message(format_worker_completed(worker["id"], "Session ended"))
            self.brain.send_message(
                f"Worker {worker['id']} has completed. "
                f"Use get_worker_log to review its output."
            )
```

**Step 2: Run full test suite**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && python3 -m pytest tests/ -v
```

Expected: All 169 tests pass (no regressions — `check_workers()` is not directly tested).

**Step 3: Stage changes**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && git add src/tron/main.py
```

Expected: Changes staged.

---

## Task 2: System Prompt Worker Monitoring Section

**Files:**
- Modify: `src/brain/system_prompt.md` (append new section after line 208, end of Safety Rules)

**No tests required:** Documentation/prompt change. No executable code.

**Step 1: Add Worker Monitoring section**

After line 208 (end of section 6, Safety Rules), append:

```markdown
## 7. Worker Monitoring

After spawning a worker, **do NOT poll its status in a loop.** The daemon monitors
workers automatically and will send you a message when the worker completes:

> "Worker {id} has completed. Use get_worker_log to review its output."

**Correct pattern:**
1. Spawn worker with `spawn_worker`
2. Acknowledge to Slack: "Worker spawned, waiting for completion."
3. **WAIT.** Do nothing until the daemon sends you a completion message.
4. When notified, call `get_worker_log` to read results.
5. Decide next steps based on results.

**Prohibited:**
- Calling `get_worker_status` or `get_worker_log` in a loop while waiting
- Posting "still running" or "checking status" messages to Slack
- Sending messages to a worker that is still executing

**Why:** Each status check generates a Slack message and inflates your context window.
Polling 20 times in 10 minutes wastes ~40k tokens of context on "still running" messages
and can trigger API errors.

**Exception:** If you receive a message from Robert asking about worker status, you may
check once with `get_worker_status` and report back.
```

**Step 2: Stage changes**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && git add src/brain/system_prompt.md
```

Expected: Changes staged.
