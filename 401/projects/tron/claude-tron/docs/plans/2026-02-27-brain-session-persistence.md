# Brain Session Persistence Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use robertpowers:executing-plans to implement this plan task-by-task.

**Goal:** Make the brain resume its previous conversation by default after daemon restarts, with a config flag to force fresh starts.

**Architecture:** Change `BrainClient.start()` default from `continue_session=False` to `True`, leveraging the SDK's built-in `continue_conversation` parameter. Add a `brain_fresh_start` config flag in `main.py` to override when needed.

**Tech Stack:** Claude Agent SDK (`continue_conversation` parameter), Python

---

## Task 1: Update BrainClient Default with Test (TDD)

**Files:**
- Modify: `tests/test_brain_client.py` (add test)
- Modify: `src/tron/brain_client.py:35` (change default)

**Step 1: Add test for continue_session default**

Add a new test to `tests/test_brain_client.py` after the existing `test_shutdown_when_not_started` test:

```python
    def test_start_defaults_to_continue_session(self):
        """start() defaults to continue_session=True for session persistence."""
        import inspect
        sig = inspect.signature(BrainClient.start)
        default = sig.parameters["continue_session"].default
        assert default is True
```

**Step 2: Run test to verify it fails (RED)**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && python3 -m pytest tests/test_brain_client.py::TestBrainClient::test_start_defaults_to_continue_session -v
```

Expected: FAIL — `assert False is True` (current default is `False`)

**Step 3: Change the default in BrainClient.start()**

In `src/tron/brain_client.py` line 35, change:
```python
    def start(self, system_prompt: str, cwd: str | None = None, continue_session: bool = False) -> None:
```
to:
```python
    def start(self, system_prompt: str, cwd: str | None = None, continue_session: bool = True) -> None:
```

**Step 4: Run test to verify it passes (GREEN)**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && python3 -m pytest tests/test_brain_client.py -v
```

Expected: 8 passed (7 existing + 1 new)

**Step 5: Run full test suite to verify no regressions**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && python3 -m pytest tests/ -v
```

Expected: 81 passed (80 existing + 1 new)

**Step 6: Stage changes**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && git add tests/test_brain_client.py src/tron/brain_client.py
```

Expected: Changes staged

---

## Task 2: Wire Config Flag into main.py

**Files:**
- Modify: `src/tron/main.py:322` (pass config flag to brain.start)

No tests required: daemon bootstrap code has no unit tests (consistent with brain-sdk-relay plan Task 3 — integration-tested via `make run`).

**Step 1: Update brain.start() call in main() to read config flag**

In `src/tron/main.py`, replace line 322:
```python
        brain.start(system_prompt, cwd=brain_cwd)
```
with:
```python
        fresh_start = config.get("brain_fresh_start", False)
        brain.start(system_prompt, cwd=brain_cwd, continue_session=not fresh_start)
```

**Step 2: Run full test suite to verify no regressions**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && python3 -m pytest tests/ -v
```

Expected: 81 passed

**Step 3: Stage changes**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && git add src/tron/main.py
```

Expected: Changes staged
