# Investigating Message Fix Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use robertpowers:executing-plans to implement this plan task-by-task.

**Goal:** Remove the spammy "Investigating" special-case block for `execution_complete` workers and let them use the existing check-in system with a 120s cadence.

**Architecture:** Delete the special-case block at `main.py:478-483` that short-circuits the check-in flow, and change the `execution_complete` cadence from `0` to `120`. The existing check-in system already provides dedup, log tail capture, prompt detection, and brain notification.

**Tech Stack:** Python, pytest

---

## Task 1: Update tests for execution_complete check-in behavior

**Files:**
- Modify: `tests/test_daemon.py:324-343`

**Step 1: Rewrite test_execution_complete_without_done_flags_slack**

Replace the existing test at line 324-343 with two new tests that verify:
1. `execution_complete` workers get normal check-in treatment (brain notification with `[CHECK-IN]`, not Slack "Investigating" message)
2. `execution_complete` workers respect cadence dedup (no spam)

Replace the test `test_execution_complete_without_done_flags_slack` (lines 324-343) with:

```python
    def test_execution_complete_uses_normal_checkin(self, daemon, tmp_path):
        """Worker at execution_complete gets normal check-in, not 'Investigating' spam."""
        worker = {
            "id": "w1", "tmux_session": "tron-w1",
            "spawned_at": "2026-03-08 00:00:00",
        }
        daemon.registry.get_running_workers.return_value = [worker]
        daemon.tmux.has_session.return_value = True
        daemon.tmux.capture_pane.return_value = "Plan complete."
        daemon.tmux.list_pane_pid.return_value = "12345"

        claude_dir = tmp_path / ".claude"
        claude_dir.mkdir()
        session_id = "abcdef01-2345-6789-abcd-ef0123456789"
        _setup_robertpowers_db(claude_dir, "12345", session_id, "execution_complete")

        daemon._claude_dir = claude_dir
        daemon.brain.send_message.return_value = True
        daemon.check_workers()

        # Should send check-in to brain, NOT "Investigating" to Slack
        daemon.brain.send_message.assert_called_once()
        msg = daemon.brain.send_message.call_args[0][0]
        assert "[CHECK-IN]" in msg
        assert "execution_complete" in msg
        assert "Investigating" not in msg

    def test_execution_complete_respects_cadence(self, daemon, tmp_path):
        """execution_complete check-in is not sent again within cadence window."""
        worker = {
            "id": "w1", "tmux_session": "tron-w1",
            "spawned_at": "2026-03-08 00:00:00",
        }
        daemon.registry.get_running_workers.return_value = [worker]
        daemon.tmux.has_session.return_value = True
        daemon.tmux.capture_pane.return_value = "Plan complete."
        daemon.tmux.list_pane_pid.return_value = "12345"

        claude_dir = tmp_path / ".claude"
        claude_dir.mkdir()
        session_id = "abcdef01-2345-6789-abcd-ef0123456789"
        _setup_robertpowers_db(claude_dir, "12345", session_id, "execution_complete")

        daemon._claude_dir = claude_dir
        daemon.brain.send_message.return_value = True

        # First call sends check-in
        daemon.check_workers()
        assert daemon.brain.send_message.call_count == 1

        # Second call should NOT send — cadence not elapsed
        daemon.brain.send_message.reset_mock()
        daemon.check_workers()
        daemon.brain.send_message.assert_not_called()
```

**Step 2: Run tests to verify RED (failure)**

Run:
```bash
python -m pytest tests/test_daemon.py::TestProactiveCheckin::test_execution_complete_uses_normal_checkin tests/test_daemon.py::TestProactiveCheckin::test_execution_complete_respects_cadence -v
```

Expected: FAIL — the current code still has the "Investigating" special case, so brain.send_message won't be called and Slack will get the old message.

**Step 3: Stage test changes**

Run:
```bash
git add tests/test_daemon.py
```

Expected: Changes staged

---

## Task 2: Remove special-case block and fix cadence value

**Files:**
- Modify: `src/tron/main.py:54` (cadence value)
- Modify: `src/tron/main.py:478-483` (delete special-case block)

**Step 1: Change execution_complete cadence from 0 to 120**

In `src/tron/main.py` line 54, change:
```python
    "execution_complete": 0,
```
to:
```python
    "execution_complete": 120,
```

**Step 2: Delete the special-case block**

Delete lines 478-483 entirely:
```python
            if stage == "execution_complete":
                self.slack.post_message(
                    f"Worker {worker_id} reached execution_complete "
                    f"but no idle notification received. Investigating."
                )
                continue
```

After deletion, line 478 should be `cadence = CHECKIN_CADENCE.get(...)`.

**Step 3: Run tests to verify GREEN**

Run:
```bash
python -m pytest tests/test_daemon.py::TestProactiveCheckin -v
```

Expected: All tests in TestProactiveCheckin pass, including the two new ones.

**Step 4: Run full daemon test suite**

Run:
```bash
python -m pytest tests/test_daemon.py -v
```

Expected: All tests pass.

**Step 5: Stage implementation changes**

Run:
```bash
git add src/tron/main.py
```

Expected: Changes staged
