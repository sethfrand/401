# Grader ANSI Log Parsing Fix Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use robertpowers:executing-plans to implement this plan task-by-task.

**Goal:** Fix `_call_grader` timeout by replacing raw file ops with `read_log_tail` baseline comparison for ANSI-clean JSON extraction.

**Architecture:** Replace `os.path.getsize` + `f.seek` + `_strip_ansi(f.read())` with `read_log_tail` baseline/delta comparison. The `read_log_tail` method already handles ANSI stripping correctly. A baseline is captured before sending the prompt, then each poll iteration computes a delta by slicing off the baseline prefix from the current output.

**Tech Stack:** Python, pytest, tmux_manager.read_log_tail

---

## Task 1: Update tests for `_call_grader` to use `read_log_tail` mocks (TDD RED)

**Files:**
- Modify: `tests/test_orchestrator_mcp.py:549-623`

**Step 1: Rewrite `test_call_grader_reads_json_from_log` (lines 549-572)**

Replace file-write mocking with `read_log_tail` mocking. The test should mock `read_log_tail` to return a baseline on the first call and baseline + JSON on subsequent calls.

```python
def test_call_grader_reads_json_from_log(self, tools, mock_tmux, tmp_path):
    """_call_grader sends prompt and reads JSON response from grader log."""
    tools._grader_ready = True
    tools._is_grader_alive = MagicMock(return_value=True)
    mock_tmux.has_session.return_value = True

    # Mock read_log_tail: first call returns baseline, subsequent calls return baseline + JSON
    baseline = "Some existing log output\n"
    json_response = '{"grade": "A", "approved": true, "feedback": "Well-specified objective"}'
    call_count = [0]
    def fake_read_log_tail(session, lines=200):
        call_count[0] += 1
        if call_count[0] <= 1:
            return baseline
        return baseline + json_response + "\n"
    mock_tmux.read_log_tail.side_effect = fake_read_log_tail

    result = tools._call_grader("system prompt", "user prompt")
    assert result["grade"] == "A"
    assert result["approved"] is True
    assert "Well-specified" in result["feedback"]
```

**Step 2: Rewrite `test_call_grader_sends_clear_after_response` (lines 574-594)**

Same `read_log_tail` mock pattern, verify `/clear` is sent after response.

```python
def test_call_grader_sends_clear_after_response(self, tools, mock_tmux, tmp_path):
    """_call_grader sends /clear after getting the grader response."""
    tools._grader_ready = True
    tools._is_grader_alive = MagicMock(return_value=True)
    mock_tmux.has_session.return_value = True

    baseline = "Existing output\n"
    json_response = '{"grade": "B", "approved": true, "feedback": "OK"}'
    call_count = [0]
    def fake_read_log_tail(session, lines=200):
        call_count[0] += 1
        if call_count[0] <= 1:
            return baseline
        return baseline + json_response + "\n"
    mock_tmux.read_log_tail.side_effect = fake_read_log_tail

    calls = []
    original_send_keys = mock_tmux.send_keys.return_value
    def track_send_keys(session, text):
        calls.append(text)
        return True
    mock_tmux.send_keys.side_effect = track_send_keys

    tools._call_grader("sys", "usr")
    assert "/clear" in calls
```

**Step 3: Rewrite `test_call_grader_returns_f_on_timeout` (lines 596-623)**

Mock `read_log_tail` to always return the same baseline (no new output), verify timeout returns grade F.

```python
def test_call_grader_returns_f_on_timeout(self, tools, mock_tmux, tmp_path):
    """_call_grader returns grade F when grader times out."""
    tools._grader_ready = True
    tools._is_grader_alive = MagicMock(return_value=True)
    mock_tmux.has_session.return_value = True

    # read_log_tail always returns same baseline — no new output
    mock_tmux.read_log_tail.return_value = "Unchanged baseline\n"
    mock_tmux.send_keys.return_value = True

    # Patch time to speed up timeout
    import unittest.mock
    original_time = time.time
    call_count = [0]
    def fast_time():
        call_count[0] += 1
        if call_count[0] > 2:
            return original_time() + 200  # Jump past deadline
        return original_time()

    with unittest.mock.patch('tron.orchestrator_mcp.time') as mock_time:
        mock_time.time = fast_time
        mock_time.sleep = lambda x: None
        result = tools._call_grader("sys", "usr")

    assert result["grade"] == "F"
    assert "timed out" in result["feedback"].lower()
```

**Step 4: Run tests to verify they fail (RED)**

Run:
```bash
python -m pytest tests/test_orchestrator_mcp.py::TestPersistentGrader::test_call_grader_reads_json_from_log tests/test_orchestrator_mcp.py::TestPersistentGrader::test_call_grader_sends_clear_after_response tests/test_orchestrator_mcp.py::TestPersistentGrader::test_call_grader_returns_f_on_timeout -v
```

Expected: FAIL — tests mock `read_log_tail` but implementation still uses raw file ops (`os.path.getsize`, `f.seek`, `f.read`).

**Step 5: Stage changes**

Run:
```bash
git add tests/test_orchestrator_mcp.py
```

Expected: Changes staged.

---

## Task 2: Refactor `_call_grader` to use `read_log_tail` baseline comparison (TDD GREEN)

**Files:**
- Modify: `src/tron/orchestrator_mcp.py:134-194`

**Step 1: Replace `_call_grader` implementation (lines 134-194)**

Replace the raw file operations with `read_log_tail` baseline/delta comparison:

```python
def _call_grader(self, system_prompt: str, user_prompt: str) -> dict:
    """Send grading prompt to persistent grader worker, read response.

    Sends the prompt to the tron-grader tmux session, polls the log
    for a JSON response, then sends /clear to reset context.

    Returns {"grade": str, "approved": bool, "feedback": str}.
    Falls back to grade F on any error or timeout.
    """
    import re

    if not self._ensure_grader():
        return {"grade": "F", "approved": False, "feedback": "Grader session failed to start"}

    # Capture baseline log output before sending prompt
    baseline = self.tmux.read_log_tail(self._grader_session, lines=200)

    # Send the combined prompt
    combined = f"{system_prompt}\n\n---\n\n{user_prompt}\n\nRespond with ONLY valid JSON, no markdown fences: {{\"grade\": \"A|B|C|D|F\", \"approved\": true|false, \"feedback\": \"...\"}}"
    self.tmux.send_keys(self._grader_session, combined)

    # Poll for JSON response in new log output (120s timeout)
    deadline = time.time() + 120
    while time.time() < deadline:
        current = self.tmux.read_log_tail(self._grader_session, lines=200)

        # Compute delta: new output since baseline
        if current.startswith(baseline):
            delta = current[len(baseline):]
        else:
            # Log was truncated or rotated — search full current output
            delta = current

        # Look for JSON with grade/approved/feedback fields
        json_match = re.search(
            r'\{[^{}]*"grade"\s*:\s*"[ABCDF]"[^{}]*"approved"\s*:\s*(?:true|false)[^{}]*"feedback"\s*:\s*"[^"]*"[^{}]*\}',
            delta,
        )
        if json_match:
            try:
                result = json.loads(json_match.group())
                # Send /clear to reset context for next use
                self.tmux.send_keys(self._grader_session, "/clear")
                time.sleep(1)
                return {
                    "grade": result.get("grade", "F"),
                    "approved": result.get("approved", False),
                    "feedback": result.get("feedback", ""),
                }
            except json.JSONDecodeError:
                pass

        time.sleep(2)

    # Timeout — send /clear anyway to avoid stale context
    self.tmux.send_keys(self._grader_session, "/clear")
    logger.warning("Grader timed out after 120s")
    return {"grade": "F", "approved": False, "feedback": "Grader timed out after 120s"}
```

**Step 2: Remove unused imports**

Check if `os.path.getsize` and `get_log_path` are still used elsewhere in `_call_grader`. Since we removed `os.path.getsize(log_path)` and `open(log_path)`, we no longer need `get_log_path` in `_call_grader`. The `_strip_ansi` import at line 24 is still used at line 663, so keep it.

No import changes needed — `os` is used elsewhere in the file.

**Step 3: Run the three tests to verify they pass (GREEN)**

Run:
```bash
python -m pytest tests/test_orchestrator_mcp.py::TestPersistentGrader::test_call_grader_reads_json_from_log tests/test_orchestrator_mcp.py::TestPersistentGrader::test_call_grader_sends_clear_after_response tests/test_orchestrator_mcp.py::TestPersistentGrader::test_call_grader_returns_f_on_timeout -v
```

Expected: All 3 PASS.

**Step 4: Run full test suite**

Run:
```bash
python -m pytest tests/ -v
```

Expected: All tests pass (156+).

**Step 5: Stage changes**

Run:
```bash
git add src/tron/orchestrator_mcp.py
```

Expected: Changes staged.
