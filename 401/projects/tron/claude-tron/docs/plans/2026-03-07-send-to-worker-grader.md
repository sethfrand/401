# Send-to-Worker Grader Validation Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use robertpowers:executing-plans to implement this plan task-by-task.

**Goal:** Add grader validation to `send_to_worker` so the brain cannot send messages that contradict the robertpowers workflow (e.g., "no need for a design doc").

**Architecture:** Reuse `_call_grader` infrastructure with a workflow-specific system prompt. Rejected messages return an error dict instead of being delivered. Hard-fail when grader is unavailable.

**Tech Stack:** Python, pytest, unittest.mock

---

## Task 1: Add grader validation tests for send_to_worker

**Files:**
- Modify: `tests/test_orchestrator_mcp.py`

**Step 1: Add TestSendToWorkerGrader class**

In `tests/test_orchestrator_mcp.py`, add a new test class after `TestInlineGraderEnforcement` (after line ~715). Find the class boundary with `class TestKillWorker` or similar.

```python
class TestSendToWorkerGrader:
    """Tests for grader enforcement on send_to_worker messages."""

    def test_send_approved_by_grader(self, tools, registry, mock_tmux):
        """send_to_worker delivers message when grader approves."""
        registry.register_worker("w1", "claude-sonnet", "tron-w1", repo="/tmp")
        tools._call_grader = MagicMock(return_value={
            "grade": "A", "approved": True, "feedback": "Appropriate guidance"
        })
        result = tools.send_to_worker("w1", "The design looks good, proceed to planning.")
        assert isinstance(result, str)
        assert "w1" in result
        mock_tmux.send_keys.assert_called_once()

    def test_send_rejected_by_grader(self, tools, registry, mock_tmux):
        """send_to_worker blocks message when grader rejects."""
        registry.register_worker("w1", "claude-sonnet", "tron-w1", repo="/tmp")
        tools._call_grader = MagicMock(return_value={
            "grade": "F", "approved": False, "feedback": "Tells worker to skip design docs"
        })
        result = tools.send_to_worker("w1", "No need for a design doc, just make the change.")
        assert isinstance(result, dict)
        assert "error" in result
        assert "rejected" in result["error"].lower() or "grade F" in result["error"]
        mock_tmux.send_keys.assert_not_called()

    def test_send_grader_failure_blocks_message(self, tools, registry, mock_tmux):
        """send_to_worker blocks message when grader is unavailable."""
        registry.register_worker("w1", "claude-sonnet", "tron-w1", repo="/tmp")
        tools._call_grader = MagicMock(side_effect=RuntimeError("Grader session dead"))
        with pytest.raises(RuntimeError, match="Grader session dead"):
            tools.send_to_worker("w1", "Some message")
        mock_tmux.send_keys.assert_not_called()

    def test_send_grader_prompt_includes_workflow_rules(self, tools, registry, mock_tmux):
        """send_to_worker passes workflow-specific rubric to grader."""
        registry.register_worker("w1", "claude-sonnet", "tron-w1", repo="/tmp")
        tools._call_grader = MagicMock(return_value={
            "grade": "A", "approved": True, "feedback": "OK"
        })
        tools.send_to_worker("w1", "Approach B looks right.")
        call_args = tools._call_grader.call_args
        system_prompt = call_args[0][0]
        user_prompt = call_args[0][1]
        assert "send_to_worker" in system_prompt.lower()
        assert "skip brainstorming" in system_prompt.lower()
        assert "design doc" in system_prompt.lower()
        assert "professional mode" in system_prompt.lower()
        assert "Approach B looks right" in user_prompt
```

**Step 2: Run tests to verify RED**

```bash
python -m pytest tests/test_orchestrator_mcp.py::TestSendToWorkerGrader -v 2>&1 | tail -15
```

Expected: FAIL — `send_to_worker` doesn't call `_call_grader`, returns `str` not `dict` on rejection, no workflow terms in any prompt.

**Step 3: Stage changes**

```bash
git add tests/test_orchestrator_mcp.py
```

---

## Task 2: Add grader validation to send_to_worker implementation

**Files:**
- Modify: `src/tron/orchestrator_mcp.py`

**Step 1: Update send_to_worker with grader check**

In `src/tron/orchestrator_mcp.py`, replace `send_to_worker` method (lines 721-739):

```python
    def send_to_worker(self, worker_id: str, message: str) -> str | dict:
        """Send a message to a running worker."""
        worker = self.registry.get_worker(worker_id)
        if not worker:
            raise ValueError(f"Worker '{worker_id}' not found")

        session_name = f"tron-{worker_id}"
        if not self.tmux.has_session(session_name):
            self.registry.update_worker_status(worker_id, "failed")
            raise RuntimeError(f"Worker '{worker_id}' tmux session is dead")

        # Inline grader enforcement — MCP grades automatically
        avatar_skill = _load_avatar_skill()
        system_prompt = f"""{avatar_skill}

You are grading a send_to_worker message. Respond with valid JSON only — no markdown, no explanation:
{{"grade": "A|B|C|D|F", "approved": true|false, "feedback": "specific feedback"}}

Grading criteria:
- A: Message answers the worker's question appropriately within the robertpowers workflow. approved=true
- B: Minor issues but does not contradict the workflow. approved=true
- C: Vague or unhelpful guidance but not harmful. approved=false
- D: Micromanages implementation (provides code) instead of answering at the right workflow level. approved=false
- F: Contradicts the robertpowers workflow — tells worker to skip stages, bypass professional mode, or avoid design/planning. approved=false

Automatic F-grade triggers (in addition to avatar_skill banned terms):
- Telling a worker to skip brainstorming, design, or planning
- Telling a worker a design doc is not needed
- Telling a worker to "just make the change" or edit files directly
- Providing implementation code instead of answering design/planning questions
- Any instruction that would cause the worker to bypass professional mode hooks"""

        user_prompt = f"""Evaluate this message being sent to worker '{worker_id}':

{message}

Does this message respect the robertpowers workflow? Would it block or misdirect the worker?"""

        grade_result = self._call_grader(system_prompt, user_prompt)
        if not grade_result["approved"]:
            return {
                "error": f"Message rejected by grader (grade {grade_result['grade']}). {grade_result['feedback']}",
                "action": "revise message and try again",
            }
        logger.info(f"Grader approved message to '{worker_id}' (grade {grade_result['grade']})")

        self.tmux.send_keys(session_name, message)
        self.registry.log_event(
            "message_sent",
            worker_id=worker_id,
            details={"message": message},
        )

        return f"Message sent to '{worker_id}'"
```

**Step 2: Update MCP wrapper return type**

In `src/tron/orchestrator_mcp.py`, update the MCP wrapper function (line ~865):

Change:
```python
    def send_to_worker(worker_id: str, message: str) -> str:
```
To:
```python
    def send_to_worker(worker_id: str, message: str) -> str | dict:
```

**Step 3: Run tests to verify GREEN**

```bash
python -m pytest tests/test_orchestrator_mcp.py::TestSendToWorkerGrader -v
```

Expected: All 4 tests pass.

**Step 4: Run full test suite**

```bash
python -m pytest tests/test_orchestrator_mcp.py -v
```

Expected: All tests pass. Existing tests that call `send_to_worker` (if any) should still pass because `_mock_grader_approve` is already called in their setup.

**Step 5: Stage changes**

```bash
git add src/tron/orchestrator_mcp.py
```

---
