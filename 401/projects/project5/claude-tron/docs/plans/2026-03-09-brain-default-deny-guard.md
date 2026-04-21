# Brain Default-Deny Tool Guard Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use robertpowers:executing-plans to implement this plan task-by-task.

**Goal:** Flip the brain's `_tool_guard_logic` catch-all from default-allow to default-deny, preventing the brain from using Edit/Write/Agent or any other mutation tools directly.

**Architecture:** Single-method refactor of `BrainClient._tool_guard_logic`. Add explicit allow for Read/Grep/Glob before the catch-all, then change the catch-all from `return (True, None)` to `return (False, "...")` with a worker-redirect message.

**Tech Stack:** Python, pytest

---

## Task 1: Add default-deny tests and implement guard change (TDD)

**Files:**
- Modify: `tests/test_brain_client.py`
- Modify: `src/tron/brain_client.py`

**Step 1: Write TestDefaultDenyGuard test class**

In `tests/test_brain_client.py`, add a new test class after `TestResearchOllamaToolGuard` (after line 456):

```python
class TestDefaultDenyGuard:
    """Default-deny: unknown/mutation tools blocked, brain redirected to workers."""

    def test_edit_denied_with_worker_redirect(self):
        """Edit tool denied — brain must use workers for file changes."""
        client = BrainClient()
        allowed, msg = client._tool_guard_logic("Edit", {"file_path": "/tmp/foo.py", "old_string": "a", "new_string": "b"})
        assert allowed is False
        assert "spawn_worker" in msg

    def test_write_denied_with_worker_redirect(self):
        """Write tool denied — brain must use workers for file creation."""
        client = BrainClient()
        allowed, msg = client._tool_guard_logic("Write", {"file_path": "/tmp/foo.py", "content": "hello"})
        assert allowed is False
        assert "spawn_worker" in msg

    def test_notebook_edit_denied(self):
        """NotebookEdit denied."""
        client = BrainClient()
        allowed, msg = client._tool_guard_logic("NotebookEdit", {})
        assert allowed is False

    def test_agent_denied(self):
        """Agent tool denied — brain cannot spawn subagents."""
        client = BrainClient()
        allowed, msg = client._tool_guard_logic("Agent", {"prompt": "do stuff"})
        assert allowed is False
        assert "spawn_worker" in msg

    def test_unknown_tool_denied(self):
        """Any unknown tool name is denied by default."""
        client = BrainClient()
        allowed, msg = client._tool_guard_logic("SomeRandomTool", {})
        assert allowed is False

    def test_read_still_allowed(self):
        """Read remains allowed after default-deny change."""
        client = BrainClient()
        allowed, msg = client._tool_guard_logic("Read", {"file_path": "/tmp/foo.py"})
        assert allowed is True
        assert msg is None

    def test_grep_still_allowed(self):
        """Grep remains allowed after default-deny change."""
        client = BrainClient()
        allowed, msg = client._tool_guard_logic("Grep", {"pattern": "foo"})
        assert allowed is True
        assert msg is None

    def test_glob_still_allowed(self):
        """Glob remains allowed after default-deny change."""
        client = BrainClient()
        allowed, msg = client._tool_guard_logic("Glob", {"pattern": "*.py"})
        assert allowed is True
        assert msg is None
```

Run:
```bash
python -m pytest tests/test_brain_client.py::TestDefaultDenyGuard -v
```

Expected: 5 FAIL (Edit/Write/NotebookEdit/Agent/unknown denied tests fail because catch-all currently allows), 3 PASS (Read/Grep/Glob already allowed by catch-all).

**Step 2: Implement default-deny in `_tool_guard_logic`**

In `src/tron/brain_client.py`, modify `_tool_guard_logic` (lines 133-175). Replace the catch-all at lines 174-175:

Change from:
```python
        # All other tools (Read, Grep, Glob, orchestrator query tools) — allow
        return (True, None)
```

To:
```python
        # Read-only investigation tools — allow
        if tool_name in ("Read", "Grep", "Glob"):
            return (True, None)

        # Default deny — brain is read-only, must delegate mutations to workers
        return (False,
            f"Brain cannot use {tool_name} directly. "
            f"To make changes, spawn a worker via spawn_worker."
        )
```

Run:
```bash
python -m pytest tests/test_brain_client.py::TestDefaultDenyGuard -v
```

Expected: All 8 tests pass.

**Step 3: Run full brain_client test suite for regressions**

Run:
```bash
python -m pytest tests/test_brain_client.py -v
```

Expected: All existing tests pass. The `test_non_orchestrator_tools_bypass_toggle` test (line 311) already tests Read/Grep/Glob — these still pass because the explicit allow precedes the catch-all deny. All MCP tool tests still pass because MCP routing happens before the catch-all.

**Step 4: Stage changes**

```bash
git add tests/test_brain_client.py src/tron/brain_client.py
```
