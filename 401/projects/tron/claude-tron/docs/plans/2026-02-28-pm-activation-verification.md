# PM Activation Verification Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use robertpowers:executing-plans to implement this plan task-by-task.

**Goal:** Add PM-specific readiness verification with retry logic to the worker spawn pipeline, replacing the generic `_wait_for_ready` at stage 5 with `_wait_for_pm_activation` that polls for `"Professional Mode: ON"`.

**Architecture:** New `_wait_for_pm_activation` method polls tmux for exact PM confirmation string. `spawn_worker` gains `pm_timeout` and `pm_max_retries` params. Stages 4-5 become a retry loop. Only `orchestrator_mcp.py` updated (brain uses MCP, not the legacy file-based decision path in main.py).

**Tech Stack:** Python, pytest, unittest.mock

---

## Task 1: _wait_for_pm_activation + spawn_worker Retry (TDD)

**Files:**
- Modify: `src/tron/orchestrator_mcp.py`
- Modify: `tests/test_orchestrator_mcp.py`

**Step 1: Write tests (RED)**

Add to `tests/test_orchestrator_mcp.py`:

```python
class TestWaitForPmActivation:
    def test_detects_pm_on(self, tools, mock_tmux):
        """_wait_for_pm_activation returns True when PM: ON is found."""
        mock_tmux.read_log_tail.return_value = (
            "robertpowers v1.0.34 | Professional Mode: ON | Status: idle\n"
        )
        result = tools._wait_for_pm_activation("tron-test", timeout=5)
        assert result is True

    def test_timeout_returns_false(self, tools, mock_tmux):
        """_wait_for_pm_activation returns False when PM: ON not found."""
        mock_tmux.read_log_tail.return_value = (
            "robertpowers v1.0.34 | Professional Mode: UNDECIDED | Status: idle\n"
        )
        result = tools._wait_for_pm_activation("tron-test", timeout=2)
        assert result is False


class TestSpawnWorkerPmRetry:
    def test_retries_pm_activation(self, tools, mock_tmux, registry):
        """spawn_worker retries PM activation when first attempt fails."""
        tools._wait_for_pm_activation = MagicMock(side_effect=[False, True])
        result = tools.spawn_worker(
            worker_id="w1",
            worker_type="claude-sonnet",
            repo="/tmp/repo",
            objective="Do something",
            pm_max_retries=2,
        )
        assert "w1" in result
        send_keys_calls = [call[0][1] for call in mock_tmux.send_keys.call_args_list]
        pm_sends = [k for k in send_keys_calls if k == "/activate-professional-mode"]
        assert len(pm_sends) == 2

    def test_fails_after_max_retries(self, tools, mock_tmux, registry):
        """spawn_worker returns error dict when PM activation exhausts retries."""
        tools._wait_for_pm_activation = MagicMock(return_value=False)
        result = tools.spawn_worker(
            worker_id="w1",
            worker_type="claude-sonnet",
            repo="/tmp/repo",
            objective="Do something",
            pm_max_retries=2,
        )
        assert isinstance(result, dict)
        assert "error" in result
        assert "Professional mode activation failed" in result["error"]
        assert registry.get_worker("w1") is None

    def test_pm_params_have_defaults(self):
        """spawn_worker has pm_timeout=30 and pm_max_retries=2 defaults."""
        import inspect
        sig = inspect.signature(OrchestratorTools.spawn_worker)
        assert sig.parameters["pm_timeout"].default == 30
        assert sig.parameters["pm_max_retries"].default == 2
```

Update existing tests that call `spawn_worker` to mock `_wait_for_pm_activation`:

In `test_spawn_worker_valid`, `test_spawn_worker_ollama_singleton`, and `test_ollama_uses_dynamic_command`, add at the top of each test:
```python
tools._wait_for_pm_activation = MagicMock(return_value=True)
```

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && python3 -m pytest tests/test_orchestrator_mcp.py -v --tb=short 2>&1 | tail -40
```

Expected: New tests FAIL (AttributeError: '_wait_for_pm_activation'), existing tests may also fail.

**Step 2: Implement _wait_for_pm_activation (GREEN)**

Add to `OrchestratorTools` in `src/tron/orchestrator_mcp.py` after `_wait_for_ready`:

```python
def _wait_for_pm_activation(self, session_name: str, timeout: int = 30) -> bool:
    """Poll tmux log until Professional Mode: ON is confirmed or timeout.

    Returns True if PM activation confirmed, False on timeout.
    Dismisses trust dialogs by sending Enter if detected.
    Logs each poll cycle at DEBUG level for post-mortem analysis.
    """
    deadline = time.time() + timeout
    while time.time() < deadline:
        output = self.tmux.read_log_tail(session_name, lines=20)
        if output:
            lower = output.lower()
            if "trust this folder" in lower:
                self.tmux.send_keys(session_name, "")
            if "Professional Mode: ON" in output:
                logger.info(f"PM activation confirmed for {session_name}")
                return True
            logger.debug(f"PM poll [{session_name}]: {output[-80:].strip()}")
        time.sleep(1)
    return False
```

**Step 3: Update spawn_worker signature and stages 4-5**

Modify `spawn_worker` in `src/tron/orchestrator_mcp.py`:

1. Add params to signature:
```python
def spawn_worker(
    self,
    worker_id: str,
    worker_type: str,
    repo: str,
    objective: str,
    allowed_paths: list[str] | None = None,
    model_name: str = "",
    pm_timeout: int = 30,
    pm_max_retries: int = 2,
) -> str | dict:
```

2. Replace stages 4-5 with retry loop:
```python
# Stages 4-5: activate professional mode with retry
pm_confirmed = False
for attempt in range(1, pm_max_retries + 1):
    logger.info(f"PM activation attempt {attempt}/{pm_max_retries} for {session_name}")
    self.tmux.send_keys(session_name, "/activate-professional-mode")
    if self._wait_for_pm_activation(session_name, timeout=pm_timeout):
        pm_confirmed = True
        logger.info(f"PM activation confirmed for {session_name} on attempt {attempt}")
        break
    logger.warning(f"PM activation not confirmed for {session_name} after attempt {attempt}")

if not pm_confirmed:
    return {"error": f"Professional mode activation failed after {pm_max_retries} attempts for worker '{worker_id}'"}
```

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && python3 -m pytest tests/test_orchestrator_mcp.py -v --tb=short 2>&1 | tail -40
```

Expected: All tests pass.

**Step 4: Run full test suite**
```bash
cd /Users/roberthyatt/Code/claude-tron && python3 -m pytest tests/ -v --tb=short 2>&1 | tail -40
```

Expected: All tests pass, no regressions.

**Step 5: Stage changes**
```bash
cd /Users/roberthyatt/Code/claude-tron && git add src/tron/orchestrator_mcp.py tests/test_orchestrator_mcp.py
```

---

## Task 2: Update MCP Wrapper Signature

**Files:**
- Modify: `src/tron/orchestrator_mcp.py` (MCP wrapper function only)

No tests required: This is a passthrough wrapper — the business logic is tested in Task 1. The FastMCP framework handles parameter parsing.

**Step 1: Update FastMCP spawn_worker wrapper**

In `_create_mcp_server`, update the `spawn_worker` tool to include new params:

```python
@mcp.tool()
def spawn_worker(
    worker_id: str,
    worker_type: str,
    repo: str,
    objective: str,
    allowed_paths: list[str] | None = None,
    model_name: str = "",
    pm_timeout: int = 30,
    pm_max_retries: int = 2,
) -> str:
    """Spawn a new worker with the given objective."""
    result = tools.spawn_worker(
        worker_id, worker_type, repo, objective,
        allowed_paths, model_name, pm_timeout, pm_max_retries,
    )
    if isinstance(result, dict):
        return json.dumps(result)
    return result
```

**Step 2: Run full test suite**
```bash
cd /Users/roberthyatt/Code/claude-tron && python3 -m pytest tests/ -v --tb=short 2>&1 | tail -40
```

Expected: All tests pass.

**Step 3: Stage changes**
```bash
cd /Users/roberthyatt/Code/claude-tron && git add src/tron/orchestrator_mcp.py
```
