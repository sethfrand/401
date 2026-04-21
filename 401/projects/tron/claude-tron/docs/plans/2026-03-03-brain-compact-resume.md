# Brain Compact-Resume Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use robertpowers:executing-plans to implement this plan task-by-task.

**Goal:** Replace brain restart-on-context-limit with resume+compact, preserving context across session boundaries by using `resume=session_id` + `fork_session=True` instead of a fresh start.

**Architecture:** `_brain_session()` captures the `session_id` from `ResultMessage` when the generator ends. `_run_event_loop()` detects a clean exit and, if a `session_id` was captured, resumes with `fork_session=True` (which compacts old thinking blocks) instead of breaking. Fresh `restart()` calls reset all resume state.

**Tech Stack:** claude_agent_sdk (ClaudeAgentOptions, ResultMessage), Python threading

---

## Task 1: Add `_session_id` and `_resume_session_id` to `__init__`

**Files:**
- Modify: `src/tron/brain_client.py`

**No tests required:** tests explicitly deferred per spec.

**Step 1: Add two new instance variables to `BrainClient.__init__`**

In `src/tron/brain_client.py`, locate the `__init__` method. After line 84 (`self._stop_event = threading.Event()`), add:

```python
self._session_id: str | None = None
self._resume_session_id: str | None = None
```

The final block of `__init__` instance vars (lines 84–98) should read:

```python
self._stop_event = threading.Event()
self._session_id: str | None = None
self._resume_session_id: str | None = None
self._last_response_time = 0.0
...
```

**Step 2: Stage**

```bash
git add src/tron/brain_client.py
```

Expected: `src/tron/brain_client.py` staged.

---

## Task 2: Modify `_brain_session()` — add resume params and capture ResultMessage

**Files:**
- Modify: `src/tron/brain_client.py`

**No tests required:** tests explicitly deferred per spec.

**Step 1: Update `_brain_session` signature**

Change line 202 from:

```python
async def _brain_session(self, system_prompt: str, cwd: str | None) -> None:
```

To:

```python
async def _brain_session(self, system_prompt: str, cwd: str | None, resume_session_id: str | None = None) -> None:
```

**Step 2: Add `ResultMessage` to the SDK import inside `_brain_session`**

Change line 204 from:

```python
from claude_agent_sdk.types import TextBlock
```

To:

```python
from claude_agent_sdk.types import TextBlock, ResultMessage
```

**Step 3: Make `ClaudeAgentOptions` construction conditional on resume**

Replace the current single `options = ClaudeAgentOptions(...)` block (lines 236–245) with a conditional construction:

```python
if resume_session_id:
    options = ClaudeAgentOptions(
        permission_mode="bypassPermissions",
        include_partial_messages=False,
        allowed_tools=self.ALLOWED_TOOLS,
        can_use_tool=_tool_guard,
        cwd=cwd,
        max_buffer_size=self.MAX_BUFFER_SIZE,
        mcp_servers=mcp_servers,
        resume=resume_session_id,
        fork_session=True,
    )
else:
    options = ClaudeAgentOptions(
        system_prompt=system_prompt,
        permission_mode="bypassPermissions",
        include_partial_messages=False,
        allowed_tools=self.ALLOWED_TOOLS,
        can_use_tool=_tool_guard,
        cwd=cwd,
        max_buffer_size=self.MAX_BUFFER_SIZE,
        mcp_servers=mcp_servers,
    )
```

**Step 4: Capture `session_id` from `ResultMessage` in the async for loop**

In the `async for message in query(...)` loop (line 263), add a `ResultMessage` check before the existing `AssistantMessage` check:

```python
async for message in query(prompt=message_generator(), options=options):
    if isinstance(message, ResultMessage):
        self._session_id = message.session_id
    if isinstance(message, AssistantMessage):
        text_parts = []
        for block in message.content:
            if isinstance(block, TextBlock):
                text_parts.append(block.text)
        if text_parts:
            full_text = "\n\n".join(text_parts)
            self._response_queue.put(full_text)
            self._last_response_time = time.time()
            logger.info(f"Brain response received ({len(full_text)} chars)")
```

**Step 5: Stage**

```bash
git add src/tron/brain_client.py
```

Expected: `src/tron/brain_client.py` staged.

---

## Task 3: Modify `_run_event_loop()` to resume instead of break on clean exit

**Files:**
- Modify: `src/tron/brain_client.py`

**No tests required:** tests explicitly deferred per spec.

**Step 1: Pass `resume_session_id` to `_brain_session` and replace `break` with resume logic**

In `_run_event_loop()` (lines 183–187), replace:

```python
                    self._loop.run_until_complete(
                        self._brain_session(system_prompt, cwd)
                    )
                    break  # Clean exit
```

With:

```python
                    self._loop.run_until_complete(
                        self._brain_session(system_prompt, cwd, resume_session_id=self._resume_session_id)
                    )
                    if self._stop_event.is_set():
                        break  # Intentional shutdown
                    # Session ended cleanly (likely context limit) — try to resume with compaction
                    if self._session_id:
                        self._resume_session_id = self._session_id
                        self._session_id = None  # Clear for next capture
                        attempt = 0  # Reset backoff for resume
                        logger.info(f"Brain session ended, resuming with compaction (session: {self._resume_session_id})")
                        continue  # Re-enter loop, _brain_session will use resume params
                    # No session_id captured — fall back to fresh restart behavior
                    break
```

**Step 2: Stage**

```bash
git add src/tron/brain_client.py
```

Expected: `src/tron/brain_client.py` staged.

---

## Task 4: Add `was_compacted()` method and update `restart()` to reset resume state

**Files:**
- Modify: `src/tron/brain_client.py`

**No tests required:** tests explicitly deferred per spec.

**Step 1: Add `was_compacted()` method**

After the `needs_restart()` method (line 313), add:

```python
    def was_compacted(self) -> bool:
        """Check if the last restart was a compaction resume (not a fresh start)."""
        return self._resume_session_id is not None
```

**Step 2: Reset resume state at the top of `restart()`**

In `restart()` (line 324), after the docstring and before `self.shutdown()`, add:

```python
        self._resume_session_id = None
        self._session_id = None
```

So the beginning of `restart()` reads:

```python
    def restart(self, system_prompt: str, cwd: str | None = None) -> bool:
        """Restart the brain session."""
        self._resume_session_id = None
        self._session_id = None
        self.shutdown()
        ...
```

**Step 3: Stage**

```bash
git add src/tron/brain_client.py
```

Expected: `src/tron/brain_client.py` staged.

---

## Task 5: Add restart logging to `check_brain()` in `main.py`

**Files:**
- Modify: `src/tron/main.py`

**No tests required:** tests explicitly deferred per spec.

**Step 1: Add `logger.info` after successful restart in `check_brain()`**

In `check_brain()` (lines 218–220), change:

```python
        success = self.brain.restart(system_prompt, cwd=brain_cwd)
        if success:
            self.slack.post_message(format_brain_restarted(self.brain.restart_count))
```

To:

```python
        success = self.brain.restart(system_prompt, cwd=brain_cwd)
        if success:
            self.slack.post_message(format_brain_restarted(self.brain.restart_count))
            logger.info("Brain restarted fresh (compaction not possible)")
```

**Step 2: Stage**

```bash
git add src/tron/main.py
```

Expected: `src/tron/main.py` staged.

---

## Task 6: Add `format_brain_compacted()` to `notifications.py`

**Files:**
- Modify: `src/tron/notifications.py`

**No tests required:** tests explicitly deferred per spec.

**Step 1: Add `format_brain_compacted()` after `format_brain_restarted()`**

In `src/tron/notifications.py`, after `format_brain_restarted()` (lines 46–49), add:

```python
def format_brain_compacted() -> str:
    return (
        "*Brain Compacted*\n"
        "Context limit approached — session compacted and resumed. No context lost."
    )
```

**Step 2: Stage**

```bash
git add src/tron/notifications.py
```

Expected: `src/tron/notifications.py` staged.
