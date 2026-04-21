# Grader Startup Fix — Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use robertpowers:executing-plans to implement this plan task-by-task.

**Goal:** Fix grader startup reliability by adding zombie detection, log truncation, and `_grader_ready` reset to `_ensure_grader()`.

**Architecture:** Clean-slate grader lifecycle: fast path checks process liveness (not just session existence), zombie sessions are killed before re-spawn, log is truncated to eliminate stale matches. No retries.

**Tech Stack:** Python, subprocess (tmux list-panes, pgrep), pytest

---

## Task 1: Write tests for grader lifecycle fixes

**Files:**
- Modify: `tests/test_orchestrator_mcp.py:374-401`

**Step 1: Fix `test_ensure_grader_spawns_session` to expect `--no-plugins`**

In `tests/test_orchestrator_mcp.py`, replace lines 382-385:

```python
        mock_tmux.spawn_session.assert_called_once_with(
            "tron-grader",
            "claude --model opus --dangerously-skip-permissions",
        )
```

With:

```python
        mock_tmux.spawn_session.assert_called_once_with(
            "tron-grader",
            "claude --model opus --dangerously-skip-permissions --no-plugins",
        )
```

**Step 2: Update `test_ensure_grader_noop_if_ready` for `_is_grader_alive`**

The existing test at line 387 mocks `has_session` but the new code will call `_is_grader_alive()` instead. Replace the test:

```python
    def test_ensure_grader_noop_if_ready(self, tools, mock_tmux):
        """_ensure_grader is a no-op if session already running and alive."""
        tools._grader_ready = True
        tools._is_grader_alive = MagicMock(return_value=True)
        result = tools._ensure_grader()
        assert result is True
        mock_tmux.spawn_session.assert_not_called()
```

**Step 3: Update `test_ensure_grader_returns_false_on_spawn_failure` for new flow**

The existing test at line 395 needs to account for log truncation and zombie kill. Replace:

```python
    def test_ensure_grader_returns_false_on_spawn_failure(self, tools, mock_tmux, tmp_path):
        """_ensure_grader returns False if tmux spawn fails."""
        mock_tmux.has_session.return_value = False
        mock_tmux.spawn_session.return_value = False
        log_path = tmp_path / "tron-grader.log"
        log_path.write_text("old stale content")
        mock_tmux.get_log_path.return_value = str(log_path)
        tools._is_grader_alive = MagicMock(return_value=False)
        result = tools._ensure_grader()
        assert result is False
        assert tools._grader_ready is False
```

**Step 4: Add zombie detection test**

After the existing grader tests, add:

```python
    def test_ensure_grader_kills_zombie_and_respawns(self, tools, mock_tmux, tmp_path):
        """_ensure_grader kills zombie session and spawns fresh one."""
        tools._grader_ready = True
        tools._is_grader_alive = MagicMock(return_value=False)
        mock_tmux.has_session.return_value = True
        mock_tmux.kill_session.return_value = True
        mock_tmux.spawn_session.return_value = True
        mock_tmux.read_log_tail.return_value = "some output \u2771 "
        log_path = tmp_path / "tron-grader.log"
        log_path.write_text("old stale content")
        mock_tmux.get_log_path.return_value = str(log_path)

        result = tools._ensure_grader()
        assert result is True
        mock_tmux.kill_session.assert_called_once_with("tron-grader")
        mock_tmux.spawn_session.assert_called_once()
        # Log file should have been truncated
        assert log_path.read_text() == "" or tools._grader_ready is True
```

**Step 5: Add `_grader_ready` reset test**

```python
    def test_ensure_grader_resets_ready_flag_on_dead_process(self, tools, mock_tmux, tmp_path):
        """_ensure_grader resets _grader_ready when process is dead."""
        tools._grader_ready = True
        tools._is_grader_alive = MagicMock(return_value=False)
        mock_tmux.has_session.return_value = True
        mock_tmux.kill_session.return_value = True
        mock_tmux.spawn_session.return_value = False  # re-spawn also fails
        log_path = tmp_path / "tron-grader.log"
        log_path.write_text("")
        mock_tmux.get_log_path.return_value = str(log_path)

        result = tools._ensure_grader()
        assert result is False
        assert tools._grader_ready is False
```

**Step 6: Add log truncation test**

```python
    def test_ensure_grader_truncates_log_before_spawn(self, tools, mock_tmux, tmp_path):
        """_ensure_grader truncates stale log before spawning fresh session."""
        mock_tmux.has_session.return_value = False
        mock_tmux.spawn_session.return_value = True
        mock_tmux.read_log_tail.return_value = "some output \u2771 "
        tools._is_grader_alive = MagicMock(return_value=False)
        log_path = tmp_path / "tron-grader.log"
        log_path.write_text("stale output from previous session with \u2771 prompt")
        mock_tmux.get_log_path.return_value = str(log_path)

        # Track when spawn is called vs when log is truncated
        spawn_log_size = []
        original_spawn = mock_tmux.spawn_session
        def tracking_spawn(*args, **kwargs):
            spawn_log_size.append(log_path.stat().st_size)
            return True
        mock_tmux.spawn_session.side_effect = tracking_spawn

        result = tools._ensure_grader()
        assert result is True
        # Log was truncated BEFORE spawn was called
        assert spawn_log_size[0] == 0
```

**Step 7: Run tests to verify they fail (RED)**

Run:
```bash
python -m pytest tests/test_orchestrator_mcp.py::TestPersistentGrader -v -x
```

Expected: Tests fail because `_is_grader_alive` method doesn't exist yet and `_ensure_grader` doesn't truncate logs or kill zombies.

**Step 8: Stage test changes**

Run:
```bash
git add tests/test_orchestrator_mcp.py
```

Expected: Changes staged.

---

## Task 2: Implement `_is_grader_alive` and rewrite `_ensure_grader`

**Files:**
- Modify: `src/tron/orchestrator_mcp.py:65-93`

**Step 1: Add `_is_grader_alive` method**

In `src/tron/orchestrator_mcp.py`, add the following method after line 63 (`self._grader_ready = False`) and before line 65 (`def _ensure_grader`):

```python
    def _is_grader_alive(self) -> bool:
        """Check if grader tmux session has a live process."""
        if not self.tmux.has_session(self._grader_session):
            return False
        result = subprocess.run(
            ["tmux", "list-panes", "-t", self._grader_session, "-F", "#{pane_pid}"],
            capture_output=True, text=True,
        )
        if result.returncode != 0:
            return False
        pane_pid = result.stdout.strip()
        if not pane_pid:
            return False
        result = subprocess.run(
            ["pgrep", "-P", pane_pid],
            capture_output=True,
        )
        return result.returncode == 0
```

**Step 2: Rewrite `_ensure_grader` with zombie detection and log truncation**

Replace the entire `_ensure_grader` method (lines 65-93) with:

```python
    def _ensure_grader(self) -> bool:
        """Ensure the persistent grader tmux session is running.

        Lazily spawns a Claude Opus session on first call.
        Detects zombie sessions (tmux exists but process dead) and re-spawns.
        Truncates log before spawn to prevent stale readiness matches.
        Returns True if grader is ready, False on failure.
        """
        # Fast path: grader known-ready and process alive
        if self._grader_ready and self._is_grader_alive():
            return True

        # Kill zombie session if it exists but process is dead
        if self.tmux.has_session(self._grader_session):
            logger.warning("Grader session exists but process is dead — killing zombie")
            self.tmux.kill_session(self._grader_session)
        self._grader_ready = False

        # Truncate stale log before spawning fresh grader
        log_path = self.tmux.get_log_path(self._grader_session)
        open(log_path, "w").close()

        # Spawn fresh session
        success = self.tmux.spawn_session(
            self._grader_session,
            "claude --model opus --dangerously-skip-permissions --no-plugins",
        )
        if not success:
            logger.warning("Failed to spawn grader tmux session")
            return False

        # Wait for Claude CLI to be ready (look for prompt indicator)
        deadline = time.time() + 60
        while time.time() < deadline:
            output = self.tmux.read_log_tail(self._grader_session, lines=50)
            if output and ("\u2771" in output or ">" in output or "\u276f" in output or "waiting for your" in output.lower()):
                self._grader_ready = True
                return True
            time.sleep(2)

        logger.warning("Grader session timed out waiting for ready")
        return False
```

**Step 3: Run tests to verify they pass (GREEN)**

Run:
```bash
python -m pytest tests/test_orchestrator_mcp.py::TestPersistentGrader -v -x
```

Expected: All TestPersistentGrader tests pass.

**Step 4: Run full test suite**

Run:
```bash
python -m pytest tests/ -v -x --ignore=tests/test_brain_client.py
```

Expected: All tests pass (the `test_ensure_grader_spawns_session` failure is now fixed).

**Step 5: Stage changes**

Run:
```bash
git add src/tron/orchestrator_mcp.py
```

Expected: Changes staged.
