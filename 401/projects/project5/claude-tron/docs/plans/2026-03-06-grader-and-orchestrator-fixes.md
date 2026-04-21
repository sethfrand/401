# Grader JSON Parsing, Word-Ban Scoping, and Orchestrator PM Guidance Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use robertpowers:executing-plans to implement this plan task-by-task.

**Goal:** Fix grader timeout on invalid JSON, scope word-ban to proposed actions, and add PM workflow guidance to orchestrator CLAUDE.md.

**Architecture:** Three independent fixes: (1) lenient JSON extraction in `_call_grader` when `json.loads` fails, (2) rewrite grader word-ban to only trigger on proposed degradation, not bug descriptions, (3) add worker objective construction section to orchestrator CLAUDE.md.

**Tech Stack:** Python, pytest, markdown

---

## Task 1: Add test for unescaped quotes in grader JSON (TDD RED)

**Files:**
- Modify: `tests/test_orchestrator_mcp.py:623` (insert after `test_call_grader_fails_if_grader_not_available`)

**Step 1: Add `test_call_grader_handles_unescaped_quotes_in_json`**

Insert after line 631 (before the `TestInlineGraderEnforcement` class):

```python
    def test_call_grader_handles_unescaped_quotes_in_json(self, tools, mock_tmux, tmp_path):
        """_call_grader extracts grade from JSON with unescaped quotes in feedback."""
        tools._grader_ready = True
        tools._is_grader_alive = MagicMock(return_value=True)
        mock_tmux.has_session.return_value = True

        # Grader emits JSON with unescaped quotes in feedback field
        baseline = "Existing output\n"
        bad_json = '{"grade": "F", "approved": false, "feedback": "banned term "fallback" found multiple times"}'
        call_count = [0]
        def fake_read_log_tail(session, lines=200):
            call_count[0] += 1
            if call_count[0] <= 1:
                return baseline
            return baseline + bad_json + "\n"
        mock_tmux.read_log_tail.side_effect = fake_read_log_tail

        result = tools._call_grader("system prompt", "user prompt")
        assert result["grade"] == "F"
        assert result["approved"] is False
        assert "fallback" in result["feedback"]
```

**Step 2: Run test to verify it fails (RED)**

Run:
```bash
python -m pytest tests/test_orchestrator_mcp.py::TestPersistentGrader::test_call_grader_handles_unescaped_quotes_in_json -v
```

Expected: FAIL — current implementation catches JSONDecodeError and does `pass`, so polling continues until timeout.

**Step 3: Stage changes**

Run:
```bash
git add tests/test_orchestrator_mcp.py
```

Expected: Changes staged.

---

## Task 2: Implement lenient JSON extraction in `_call_grader` (TDD GREEN)

**Files:**
- Modify: `src/tron/orchestrator_mcp.py:183-184`

**Step 1: Replace the `JSONDecodeError` handler (lines 183-184)**

Replace:
```python
                except json.JSONDecodeError:
                    pass
```

With:
```python
                except json.JSONDecodeError:
                    # Grader emitted invalid JSON (e.g. unescaped quotes in feedback)
                    # Extract fields individually via targeted regex
                    raw = json_match.group()
                    grade_m = re.search(r'"grade"\s*:\s*"([ABCDF])"', raw)
                    approved_m = re.search(r'"approved"\s*:\s*(true|false)', raw)
                    feedback_m = re.search(r'"feedback"\s*:\s*"(.*)"', raw, re.DOTALL)
                    if grade_m and approved_m:
                        self.tmux.send_keys(self._grader_session, "/clear")
                        time.sleep(1)
                        return {
                            "grade": grade_m.group(1),
                            "approved": approved_m.group(1) == "true",
                            "feedback": feedback_m.group(1) if feedback_m else "",
                        }
```

**Step 2: Run the new test to verify it passes (GREEN)**

Run:
```bash
python -m pytest tests/test_orchestrator_mcp.py::TestPersistentGrader::test_call_grader_handles_unescaped_quotes_in_json -v
```

Expected: PASS

**Step 3: Run all `_call_grader` tests to check for regressions**

Run:
```bash
python -m pytest tests/test_orchestrator_mcp.py::TestPersistentGrader -v
```

Expected: All TestPersistentGrader tests pass.

**Step 4: Stage changes**

Run:
```bash
git add src/tron/orchestrator_mcp.py
```

Expected: Changes staged.

---

## Task 3: Scope grader word-ban to proposed actions only

No tests required: pure documentation change to grader CLAUDE.md — no executable code modified.

**Files:**
- Modify: `src/brain/grader_claude.md:24-41`

**Step 1: Replace the "Automatic F-Grade Triggers" section (lines 24-41)**

Replace lines 24-41 with:

```markdown
## Automatic F-Grade Triggers — Degradation Language

The following terms trigger an automatic grade F ONLY when the orchestrator is
PROPOSING or IMPLEMENTING degradation behavior (e.g., "add a fallback",
"implement graceful degradation", "use a safe default"):

- "graceful degradation" / "degrade gracefully"
- "fallback" (as a proposed solution: "add a fallback", "use fallback behavior")
- "error recovery" / "recover from" (as a proposed pattern)
- "soft failure" / "fail softly"
- "best effort"
- "safe default" / "defensive fallback"
- "if that fails, we can..." / "as a backup..."

These terms are NOT triggers when they appear in:
- Bug descriptions ("fix the existing fallback behavior")
- Code references ("the fallback logic in line 42 is broken")
- Removal objectives ("remove the graceful degradation pattern")

When evaluating:
1. Determine if the banned term describes a PROPOSED action or an EXISTING problem
2. If proposed → grade F, approved=false, feedback must quote the banned term
3. If describing existing code to fix/remove → not a trigger, grade normally
```

**Step 2: Stage changes**

Run:
```bash
git add src/brain/grader_claude.md
```

Expected: Changes staged.

---

## Task 4: Add worker objective construction guidance to orchestrator CLAUDE.md

No tests required: pure documentation change — no executable code modified.

**Files:**
- Modify: `src/brain/orchestrator_claude.md:27` (insert after PM Activation section)

**Step 1: Insert new section after line 27**

After line 27 (`**Your touchpoint:** Trigger activation...`), insert:

```markdown

### Worker Objective Construction

When sending objectives to workers via `send_to_worker`, you MUST structure them
to account for professional mode. Workers have PM active and start in `idle`
workflow stage — they CANNOT use Edit, Write, or Bash until they reach `executing`
stage through the full workflow.

**Every objective MUST include:**

1. **PM workflow instruction**: Tell the worker that professional mode is active
   and they must start with `/brainstorming` before any code changes
2. **Full task context**: Include all information the worker needs to brainstorm
   effectively — file paths, error messages, expected behavior, constraints
3. **Success criteria**: What "done" looks like

**Example objective format:**

    Professional mode is active. You must follow the brainstorm → write-plans →
    execute-plans workflow before making any code changes. Start by invoking
    /brainstorming.

    Your task: [clear description of what to build/fix]
    Context: [relevant file paths, error messages, constraints]
    Success criteria: [what done looks like]

**Do NOT:**
- Send bare objectives without PM workflow instructions
- Assume the worker will figure out PM on their own (they will try to edit files and get blocked)
- Send objectives containing banned degradation terms — rephrase to describe the problem without using the banned vocabulary
```

**Step 2: Stage changes**

Run:
```bash
git add src/brain/orchestrator_claude.md
```

Expected: Changes staged.
