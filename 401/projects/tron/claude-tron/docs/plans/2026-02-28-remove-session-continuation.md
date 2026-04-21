# Remove Session Continuation Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use robertpowers:executing-plans to implement this plan task-by-task.

**Goal:** Remove `continue_conversation` / `--continue` from the brain's session management so it always starts fresh, relying on episodic memory for cross-session context.

**Architecture:** Strip the `continue_session` parameter from the entire BrainClient call chain (`start` → `_run_event_loop` → `_brain_session`), remove the `brain_fresh_start` config flag from main.py, and update tests. This eliminates the "Invalid signature in thinking block" API error caused by replaying stale thinking blocks.

**Tech Stack:** Python, Claude Agent SDK, pytest

---

## Task 1: Remove Session Continuation (TDD)

**Files:**
- Modify: `tests/test_brain_client.py:50-55` (remove continuation test, add no-parameter test)
- Modify: `src/tron/brain_client.py:86,100,145,152,160,191,264-267`
- Modify: `src/tron/main.py:350-351`

**Step 1: Update test — replace continuation test with no-parameter test (RED)**

In `tests/test_brain_client.py`, replace `test_start_defaults_to_continue_session` (lines 50-55) with a test verifying `start()` does NOT accept `continue_session`:

```python
    def test_start_has_no_continue_session_param(self):
        """start() no longer accepts continue_session — always fresh sessions."""
        import inspect
        sig = inspect.signature(BrainClient.start)
        assert "continue_session" not in sig.parameters
```

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && python3 -m pytest tests/test_brain_client.py::TestBrainClient::test_start_has_no_continue_session_param -v
```

Expected: FAIL — `continue_session` is still in the signature

**Step 2: Remove `continue_session` from BrainClient (GREEN)**

In `src/tron/brain_client.py`, make these changes:

(a) Line 86: Remove `continue_session` parameter from `start()`:
```python
    def start(self, system_prompt: str, cwd: str | None = None) -> None:
```

(b) Line 100: Remove `continue_session` from thread args tuple:
```python
            args=(system_prompt, cwd),
```

(c) Line 145: Remove `continue_session` from `_run_event_loop()` signature:
```python
    def _run_event_loop(self, system_prompt: str, cwd: str | None) -> None:
```

(d) Line 152: Remove `continue_session` from `_brain_session()` call:
```python
                self._brain_session(system_prompt, cwd)
```

(e) Line 160: Remove `continue_session` from `_brain_session()` signature:
```python
    async def _brain_session(self, system_prompt: str, cwd: str | None) -> None:
```

(f) Line 191: Remove `continue_conversation=continue_session` from `ClaudeAgentOptions`:
Delete the line entirely (SDK defaults to `False`).

(g) Lines 264-267: Simplify `restart()` — remove continuation flag:
```python
    def restart(self, system_prompt: str, cwd: str | None = None) -> bool:
        """Restart the brain session."""
        self.shutdown()
        self.start(system_prompt, cwd)
```

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && python3 -m pytest tests/test_brain_client.py -v
```

Expected: 35 passed (old test replaced, new test passes), 1 warning

**Step 3: Remove `brain_fresh_start` config from main.py**

In `src/tron/main.py`, replace lines 350-351:
```python
        fresh_start = config.get("brain_fresh_start", False)
        brain.start(system_prompt, cwd=brain_cwd, continue_session=not fresh_start)
```

With:
```python
        brain.start(system_prompt, cwd=brain_cwd)
```

**Step 4: Run full test suite**

```bash
cd /Users/roberthyatt/Code/claude-tron && python3 -m pytest tests/ -v
```

Expected: 120 passed, 1 warning (no regressions)

**Step 5: Stage changes**

```bash
cd /Users/roberthyatt/Code/claude-tron && git add src/tron/brain_client.py tests/test_brain_client.py src/tron/main.py
```

Expected: Changes staged
