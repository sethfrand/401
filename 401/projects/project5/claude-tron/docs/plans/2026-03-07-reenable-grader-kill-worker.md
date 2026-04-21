# Re-enable Grader Enforcement in kill_worker Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use robertpowers:executing-plans to implement this plan task-by-task.

**Goal:** Uncomment the 7-line grader enforcement block in `kill_worker` (lines 733-739) so `test_kill_rejected_by_grader` passes and grader enforcement is active.

**Architecture:** Remove `#` comment prefix from 7 lines in `src/tron/orchestrator_mcp.py`. The structure already matches the working `spawn_worker` grader block — no logic changes needed.

**Tech Stack:** Python, pytest

---

## Task 1: Uncomment kill_worker grader enforcement block

**Files:**
- Modify: `src/tron/orchestrator_mcp.py:733-739`

No new tests required: the test `test_kill_rejected_by_grader` already exists and is the success criterion. The task is to restore disabled code so the existing test passes.

**Step 1: Read the current commented block**

File: `src/tron/orchestrator_mcp.py`, lines 733-739

Current content (all 7 lines are `#`-commented):
```python
            # grade_result = self._call_grader(system_prompt, user_prompt)
            # if not grade_result["approved"]:
            #     return {
            #         "error": f"Kill rejected by grader (grade {grade_result['grade']}). {grade_result['feedback']}",
            #         "action": "send worker back to finish, then try again with updated evidence",
            #     }
            # logger.info(f"Grader approved kill for '{worker_id}' (grade {grade_result['grade']})")
```

**Step 2: Uncomment lines 733-739**

Replace the commented block with:
```python
            grade_result = self._call_grader(system_prompt, user_prompt)
            if not grade_result["approved"]:
                return {
                    "error": f"Kill rejected by grader (grade {grade_result['grade']}). {grade_result['feedback']}",
                    "action": "send worker back to finish, then try again with updated evidence",
                }
            logger.info(f"Grader approved kill for '{worker_id}' (grade {grade_result['grade']})")
```

Verify structural alignment with `spawn_worker` block (lines 533-539):
- Both call `self._call_grader(system_prompt, user_prompt)` ✓
- Both check `grade_result["approved"]` ✓
- Both return dict with "error" and "action" keys on rejection ✓
- Both call `logger.info(...)` on approval ✓

**Step 3: Run all tests**

```bash
python -m pytest tests/test_orchestrator_mcp.py -v
```

Expected: 55 passed, 0 failed. `test_kill_rejected_by_grader` must pass.

**Step 4: Stage changes**

```bash
git add src/tron/orchestrator_mcp.py
```

Expected: Changes staged.

**Step 5: Commit**

```bash
git commit -m "Re-enable grader enforcement in kill_worker"
```

Expected: Commit created successfully.

---
