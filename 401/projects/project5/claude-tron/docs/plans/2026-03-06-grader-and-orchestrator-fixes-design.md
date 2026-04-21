# Grader JSON Parsing, Word-Ban Scoping, and Orchestrator PM Guidance Design

> **Created:** 2026-03-06
> **Status:** Design Complete

## Summary

Three fixes for actively failing production behavior:

1. **Grader JSON parse failure**: The grader emits unescaped double quotes in its JSON feedback field (e.g., `"feedback": "banned term "fallback" found"`). The regex matches but `json.loads()` fails silently, causing a 120s timeout. Fix: add targeted field extraction as a secondary parse path when `json.loads` fails.

2. **Grader word-ban too rigid**: The grader's CLAUDE.md word-ban (line 26-27: "No exceptions, no context matters") rejects legitimate objectives that describe existing code using banned terms. Fix: scope the ban to orchestrator-proposed actions, not descriptions of existing code or bug reports.

3. **Orchestrator doesn't guide workers through PM workflow**: Workers have PM activated via SQLite (`professional_mode='on'`) but `workflow_stage` defaults to `idle`. Workers can't use Edit/Write/Bash until they reach `executing` stage. The brain's objectives don't instruct workers to start with `/brainstorming`. Fix: add objective construction guidance to the orchestrator CLAUDE.md.

## Architecture

Three targeted fixes across three files. No cross-file dependencies — each fix is independent.

```
Component 1: orchestrator_mcp.py  — lenient JSON extraction in _call_grader
Component 2: grader_claude.md     — scope word-ban to proposed actions only
Component 3: orchestrator_claude.md — add worker objective construction guidance
```

## Components

### 1. Lenient JSON extraction in `_call_grader` (`src/tron/orchestrator_mcp.py:172-184`)

When the regex matches but `json.loads()` fails (JSONDecodeError on line 183), instead of `pass`, attempt targeted field extraction:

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

Happy path (`json.loads` succeeds) is unchanged. The secondary path only fires on `JSONDecodeError`.

### 2. Scoped word-ban in grader CLAUDE.md (`src/brain/grader_claude.md:24-41`)

Replace the "Automatic F-Grade Triggers" section. Key change: banned terms trigger F only when the orchestrator is **proposing or implementing** degradation, not when **describing existing code** to fix or remove.

New text:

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

### 3. Worker objective construction guidance (`src/brain/orchestrator_claude.md`)

Add a new section after the "1. PM Activation" subsection (after line 27). This instructs the brain that every worker objective must include PM workflow instructions.

New section:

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

## Error Handling

| Failure | Behavior |
|---------|----------|
| `json.loads` fails AND targeted extraction fails (no grade/approved match) | `pass` — polling continues, existing timeout behavior |
| Grader still emits F for scoped word usage | Brain can rephrase objective — but false positives should be rare with the scoped check |
| Worker ignores PM instructions in objective | Guard hook blocks them anyway — the instructions prevent wasted turns, not bypass |

## Testing Strategy

### New test

**`test_call_grader_handles_unescaped_quotes_in_json`**: Mock `read_log_tail` to return JSON with embedded unescaped quotes in the feedback field. Verify grade and approved are extracted correctly via the targeted extraction path.

### Updated tests

No existing tests need changes — the happy path is unchanged. The new test covers the secondary parse path.

### No-code changes (CLAUDE.md files)

Components 2 and 3 are documentation changes. They are tested by running the system — the grader should stop rejecting legitimate objectives, and workers should follow PM workflow when given properly constructed objectives.

## Files Changed

| File | Change |
|------|--------|
| `src/tron/orchestrator_mcp.py` | Add targeted field extraction in `_call_grader` JSONDecodeError handler |
| `tests/test_orchestrator_mcp.py` | Add `test_call_grader_handles_unescaped_quotes_in_json` |
| `src/brain/grader_claude.md` | Replace word-ban section with scoped version |
| `src/brain/orchestrator_claude.md` | Add worker objective construction section after PM Activation |

## Not Changed

- `src/tron/tmux_manager.py` — `read_log_tail` and `_strip_ansi` work correctly
- `src/tron/main.py` — grader CLAUDE.md sync unchanged
- Guard hook (`professional-mode-guard.sh`) — working as designed
- `_activate_pm_via_sqlite` — working as designed (sets PM on, workflow_stage defaults to idle intentionally)
