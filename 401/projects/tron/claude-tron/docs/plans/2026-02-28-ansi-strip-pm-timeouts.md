# ANSI Stripping & PM Timeout Tuning Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use robertpowers:executing-plans to implement this plan task-by-task.

**Goal:** Add ANSI escape code stripping to `read_log_tail` and increase PM activation timeout defaults to accommodate slow ollama models.

**Architecture:** Defensive ANSI stripping at the `read_log_tail` level (single entry point for all tmux output), compiled regex for performance. PM timeout defaults bumped from (30s, 2 retries) to (300s, 3 retries) in both `OrchestratorTools.spawn_worker` and the MCP wrapper. Brain system prompt updated to document the new params.

**Tech Stack:** Python re module, existing test infrastructure (pytest + unittest.mock)

---

## Task 1: ANSI Stripping in TmuxManager.read_log_tail (TDD)

**Files:**
- Modify: `src/tron/tmux_manager.py`
- Create: `tests/test_tmux_manager.py`

**Step 1: Write ANSI stripping tests (RED)**

Create `tests/test_tmux_manager.py` with 3 test methods:

```python
# tests/test_tmux_manager.py
"""Tests for TmuxManager ANSI stripping in read_log_tail."""

import os
import pytest
from tron.tmux_manager import TmuxManager


@pytest.fixture
def tmux(tmp_path):
    """Create a TmuxManager with a temp log directory."""
    return TmuxManager(log_dir=str(tmp_path))


class TestReadLogTailAnsiStripping:
    def test_strips_ansi_color_codes(self, tmux):
        """ANSI CSI color codes are removed from output."""
        log_path = tmux.get_log_path("test-session")
        with open(log_path, "w") as f:
            f.write("\x1b[32mProfessional Mode: ON\x1b[0m\n")
        result = tmux.read_log_tail("test-session", lines=5)
        assert "Professional Mode: ON" in result
        assert "\x1b" not in result

    def test_strips_carriage_returns(self, tmux):
        """Carriage returns from tmux pipe-pane are removed."""
        log_path = tmux.get_log_path("test-session")
        with open(log_path, "w") as f:
            f.write("line one\r\nline two\r\n")
        result = tmux.read_log_tail("test-session", lines=5)
        assert "\r" not in result
        assert "line one" in result
        assert "line two" in result

    def test_preserves_clean_text(self, tmux):
        """Clean text without ANSI codes passes through unchanged."""
        log_path = tmux.get_log_path("test-session")
        with open(log_path, "w") as f:
            f.write("robertpowers v1.0.34 | Professional Mode: ON | Status: idle\n")
        result = tmux.read_log_tail("test-session", lines=5)
        assert result == "robertpowers v1.0.34 | Professional Mode: ON | Status: idle\n"
```

**Step 2: Run tests to verify they fail (RED)**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && python3 -m pytest tests/test_tmux_manager.py -v --tb=short
```

Expected: `test_strips_ansi_color_codes` FAILS (ANSI codes still present in output), `test_strips_carriage_returns` FAILS (`\r` still present), `test_preserves_clean_text` PASSES.

**Step 3: Implement `_strip_ansi` and apply in `read_log_tail`**

Add at module level in `src/tron/tmux_manager.py` (after the `logger` line, before the `class`):

```python
import re

_ANSI_RE = re.compile(r'\x1b\[[0-9;]*[a-zA-Z]|\x1b\].*?\x07|\r')


def _strip_ansi(text: str) -> str:
    """Remove ANSI escape codes and carriage returns from text."""
    return _ANSI_RE.sub('', text)
```

Update `read_log_tail` return line from:
```python
            return "".join(all_lines[-lines:])
```
to:
```python
            return _strip_ansi("".join(all_lines[-lines:]))
```

**Step 4: Run tests to verify they pass (GREEN)**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && python3 -m pytest tests/test_tmux_manager.py -v --tb=short
```

Expected: All 3 tests PASS.

**Step 5: Run full test suite**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && python3 -m pytest tests/ -v --tb=short
```

Expected: All tests pass (existing tests use mocked `read_log_tail`, unaffected).

**Step 6: Stage changes**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && git add src/tron/tmux_manager.py tests/test_tmux_manager.py
```

Expected: Changes staged.

---

## Task 2: Update PM Timeout Defaults (TDD)

**Files:**
- Modify: `src/tron/orchestrator_mcp.py`
- Modify: `tests/test_orchestrator_mcp.py`

**Step 1: Update default-value test (RED)**

In `tests/test_orchestrator_mcp.py`, update `test_pm_params_have_defaults` in `TestSpawnWorkerPmRetry`:

Change:
```python
    def test_pm_params_have_defaults(self):
        """spawn_worker has pm_timeout=30 and pm_max_retries=2 defaults."""
        import inspect
        sig = inspect.signature(OrchestratorTools.spawn_worker)
        assert sig.parameters["pm_timeout"].default == 30
        assert sig.parameters["pm_max_retries"].default == 2
```

To:
```python
    def test_pm_params_have_defaults(self):
        """spawn_worker has pm_timeout=300 and pm_max_retries=3 defaults."""
        import inspect
        sig = inspect.signature(OrchestratorTools.spawn_worker)
        assert sig.parameters["pm_timeout"].default == 300
        assert sig.parameters["pm_max_retries"].default == 3
```

**Step 2: Run test to verify it fails (RED)**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && python3 -m pytest tests/test_orchestrator_mcp.py::TestSpawnWorkerPmRetry::test_pm_params_have_defaults -v --tb=short
```

Expected: FAIL — `assert 30 == 300` and/or `assert 2 == 3`.

**Step 3: Update defaults in `OrchestratorTools.spawn_worker`**

In `src/tron/orchestrator_mcp.py`, change the `spawn_worker` method signature from:
```python
        pm_timeout: int = 30,
        pm_max_retries: int = 2,
```
to:
```python
        pm_timeout: int = 300,
        pm_max_retries: int = 3,
```

**Step 4: Update defaults in MCP wrapper `spawn_worker`**

In the same file, in `_create_mcp_server`, change the wrapper function signature from:
```python
        pm_timeout: int = 30,
        pm_max_retries: int = 2,
```
to:
```python
        pm_timeout: int = 300,
        pm_max_retries: int = 3,
```

**Step 5: Run test to verify it passes (GREEN)**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && python3 -m pytest tests/test_orchestrator_mcp.py::TestSpawnWorkerPmRetry::test_pm_params_have_defaults -v --tb=short
```

Expected: PASS.

**Step 6: Run full test suite**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && python3 -m pytest tests/ -v --tb=short
```

Expected: All tests pass.

**Step 7: Stage changes**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && git add src/tron/orchestrator_mcp.py tests/test_orchestrator_mcp.py
```

Expected: Changes staged.

---

## Task 3: Update Brain System Prompt

**Files:**
- Modify: `src/brain/system_prompt.md`

No tests required: pure documentation change (markdown file, no executable code).

**Step 1: Add pm_timeout and pm_max_retries to spawn_worker parameter table**

In `src/brain/system_prompt.md`, find the `spawn_worker` parameter table and add two new rows after the `model_name` row:

After:
```
| `model_name` | string | no | Required for `ollama` worker type. Specifies which model to run. |
```

Add:
```
| `pm_timeout` | int | no | Seconds to wait per PM activation attempt (default: 300) |
| `pm_max_retries` | int | no | Total PM activation attempts before returning error (default: 3) |
```

**Step 2: Stage changes**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && git add src/brain/system_prompt.md
```

Expected: Changes staged.
