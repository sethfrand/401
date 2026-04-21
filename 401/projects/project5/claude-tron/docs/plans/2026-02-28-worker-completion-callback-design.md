# Worker Completion Callback Design

> **Created:** 2026-02-28
> **Status:** Design Complete

## Summary

The brain enters a polling death spiral when monitoring workers — checking `get_worker_status` and `get_worker_log` every few seconds, generating 20+ Slack messages in 10 minutes, inflating its context window, and eventually hitting an API error. Root cause: the brain has no way to know when a worker finishes except by polling, and the system prompt gives zero guidance on waiting.

Fix: push a completion notification from the daemon to the brain when a worker finishes, and add system prompt instructions telling the brain to wait for notifications instead of polling.

## Architecture

**Current flow (broken):**
```
Brain spawns worker → Brain polls get_worker_status every 5-10s →
Each poll generates a Slack message → Context bloats → API error
```

**New flow:**
```
Brain spawns worker → Brain waits (does nothing) →
Daemon's check_workers() detects tmux session ended →
Daemon calls brain.send_message("Worker X completed") →
Brain receives notification, calls get_worker_log for results
```

No new tools, no new files. One line added to `check_workers()` in `main.py`, one new section in `system_prompt.md`.

## Components

### 1. Daemon Change (main.py)

In `check_workers()`, after the existing `self.slack.post_message(...)` call, add:

```python
self.brain.send_message(
    f"Worker {worker['id']} has completed. "
    f"Use get_worker_log to review its output."
)
```

This uses the existing `brain.send_message()` method which is thread-safe and queues the message for the brain's async event loop.

### 2. System Prompt Change (system_prompt.md)

Add new section **"7. Worker Monitoring"** after the existing Safety Rules section:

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

## Data Flow

```
Worker tmux session exits
  ↓ (detected by check_workers(), runs every 15s)
registry.update_worker_status(id, "completed")  ← existing
registry.log_event("worker_finished")            ← existing
slack.post_message(worker_completed)             ← existing
brain.send_message(worker_completed)             ← NEW
  ↓ (brain's message queue)
Brain receives "Worker X completed" message
  ↓ (brain decides next action)
Brain calls get_worker_log(worker_id) to read results
  ↓
Brain decides: spawn fixer worker, report success, or escalate
```

## Error Handling

- If `brain.send_message()` returns `False` (brain not running), the notification is silently dropped. The Slack notification still goes through, and Robert can manually direct the brain.
- If the brain's context is full when the notification arrives, the Claude Agent SDK handles context management (compaction). The notification is a short message (~15 words) so it won't be the cause of context issues.

## Testing Strategy

**Task 1 (main.py):** No test file exists for `main.py`. This is integration wiring — `brain.send_message()` is already tested in `test_brain_client.py`, and `check_workers()` detection logic is unchanged. Plan documents "No tests required" with rationale.

**Task 2 (system_prompt.md):** Documentation change. No executable tests apply.

**Manual verification:** After deployment, confirm by spawning a test worker and verifying:
1. Brain receives the completion notification
2. Brain does NOT poll in a loop
3. Brain uses `get_worker_log` to review results after notification

## Implementation Notes

- The `brain.send_message()` call must come AFTER `slack.post_message()` to maintain the existing notification order (Slack first, brain second).
- The notification text should be short and actionable — just enough for the brain to know what to do next.
- The system prompt section uses explicit "Prohibited" language because softer guidance ("try not to poll") is insufficient for LLM instruction following.
