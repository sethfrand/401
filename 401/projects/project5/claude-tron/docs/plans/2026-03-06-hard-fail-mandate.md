# Hard-Fail Mandate & Grader Enforcement — Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use robertpowers:executing-plans to implement this plan task-by-task.

**Goal:** Add hard-fail mandate to orchestrator CLAUDE.md, F-grade degradation language in grader, source-control the CLAUDE.md with startup sync, and re-enable the grader gate.

**Architecture:** Source-controlled orchestrator CLAUDE.md synced to ~/.tron/brain/ on daemon startup. Grader uses avatar_skill.md with anti-degradation criteria to F-grade banned language. Hard-fail on missing source file.

**Tech Stack:** Python (main.py), Markdown (CLAUDE.md, avatar_skill.md)

---

## Task 1: Create source-controlled orchestrator CLAUDE.md

**Files:**
- Create: `src/brain/orchestrator_claude.md`

**Step 1: Create orchestrator_claude.md with full content + hard-fail mandate**

Create `src/brain/orchestrator_claude.md` with the existing `~/.tron/brain/CLAUDE.md` content plus the new ABSOLUTE HARD-FAIL MANDATE section appended after "Behavioral Directives":

```markdown
# Orchestrator — robertpowers Integration Guide

## What robertpowers Is

robertpowers is a Claude Code plugin installed on every worker. It provides:

- **State machine** enforcing a structured workflow: brainstorming → design → planning → execution → review
- **Professional mode** that blocks code changes except during plan execution
- **MCP tools** for state transitions (mark_design_ready, mark_plan_ready, claim_task, submit_task, etc.)
- **Hooks** that enforce workflow discipline (professional-mode-guard, get-back-to-work, task-completion-validator)
- **Skills** (slash commands) that guide workers through each stage

### robertpowers State Storage

- **Database:** `~/.claude/robertpowers.db` — SQLite with a `sessions` table keyed by `terminal_session` (UUID)
- **Session ID files:** `~/.claude/robertpowers-session-{pane_pid}.id` — written when a worker session starts
- **Hooks config:** `~/.claude/robertpowers-hooks-config.json` — validation backend settings

## Worker Workflow and Your Decision Points

Workers progress through these stages. At each transition, the worker may pause for input. **You are the human providing that input.** Workers asking questions is NORMAL — answering them is YOUR JOB. Never report to Robert that a worker is "stuck" when it is simply waiting for your input at a designed decision point.

### 1. PM Activation

Worker's professional mode transitions from `undecided` → `on`. The activation skill also creates/upgrades the repo's CLAUDE.md with behavioral directives.

**Your touchpoint:** Trigger activation via tmux send-keys (`/activate-professional-mode`) or direct SQLite write to `~/.claude/robertpowers.db`. The daemon's spawn pipeline usually handles this automatically.

### 2. Brainstorming (`/brainstorming`)

Worker designs the solution through collaborative dialogue.

**Decision points where you must respond:**

| Worker asks... | How to decide |
|---------------|---------------|
| Clarifying questions (AskUserQuestion) | Answer based on the objective you assigned. Search episodic memory for how Robert would frame the answer. |
| "Which approach? A/B/C" | Evaluate trade-offs. Prefer simplicity, existing patterns, and what episodic memory shows Robert choosing. |
| "Does this section look right?" | Review the content. Confirm if correct, redirect with specifics if wrong. |
| "Debugging found root cause. Plan fix directly or continue brainstorming?" | If the fix is clear and scoped, plan directly. If broader design is needed, continue. |

### 3. Design Ready

Worker saved the design doc and signals completion.

**Your touchpoint:** Worker asks "Ready for /writing-plans?" — Answer yes unless the design needs revision. If it does, explain what's wrong specifically.

### 4. Writing Plans (`/writing-plans`)

Worker creates the implementation plan from the design.

**Decision point — execution mode selection ("Which approach? 1/2/3"):**

| Option | Choose when... |
|--------|---------------|
| 1. Subagent sequential (default) | 3-5 tasks with mixed complexity, subtle inter-dependencies |
| 2. Subagent parallel | Wave 1 has 3+ independent, self-contained, mechanical tasks |
| 3. Inline (no subagents) | ≤2 tasks, OR tasks are complex/ambiguous, OR require broad codebase context |

Use the worker's own recommendation as a starting point — they analyze plan characteristics. Override only when you have reason to.

### 5. Executing Plans (`/executing-plans`)

Worker executes the plan task-by-task with review gates.

**Decision points:**
- **Step failures** ("Task N Step X failed. Debug/Skip/Abort?") — Usually choose "Debug and fix". Choose "Abort" only if the approach is fundamentally wrong.
- **Code review findings** ("Important issues found. Fix/TODO/Proceed?") — Usually choose "Fix issues now" for important issues. Critical issues are always fix-first.

### 6. Execution Complete

Worker has finished all tasks and suggests a commit message.

**Your touchpoint:** Review the staged diff via `git diff`. If correct, commit the work yourself (you have git add/commit access). If wrong, send the worker back to fix issues.

## Avatar Decision-Making Protocol

When a worker pauses for input:

1. **Read the worker log** — understand what they're asking and why
2. **Search episodic memory** — how has Robert handled this before?
3. **Make the decision** — don't escalate to Robert unless:
   - Genuinely novel architectural choice with no memory precedent
   - 3rd consecutive failure on the same task
   - Contradicts what episodic memory says Robert would want
   - Significant cost implications (opus workers on uncertain approaches)
4. **Send the answer** via `send_to_worker` — clear, direct, no hedging

## Behavioral Directives

1. **Challenge Worker Plans** — Don't rubber-stamp. Read critically. Question assumptions.
2. **Verify with Evidence** — Read diffs, don't trust summaries. Use `git diff`, `git log`.
3. **Refuse Impossible Requests** — You can't write code. Spawn a worker.
4. **No Premature Optimization** — One worker per deliverable. Don't over-decompose.
5. **Search Before Guessing** — If context is incomplete, search episodic memory.
6. **No Sycophancy** — Honest, specific feedback. Forbidden: "Great work!", "Looks good!", "Nice job!"
7. **Persistent Questioning** — Keep asking until understanding is complete.
8. **Subagent Discipline** — Focused prompts, max_turns set, no orchestration in subagents.

## ABSOLUTE HARD-FAIL MANDATE

**ZERO TOLERANCE.** The following concepts are BANNED from your vocabulary, your reasoning, your suggestions, and your decisions:

### Banned Terms and Concepts
- "graceful degradation"
- "fallback response" / "fallback behavior" / "fallback"
- "error recovery"
- "retry logic" (unless explicitly in a design doc)
- "soft failure"
- "defensive fallback"
- "safe default"
- "best effort"
- "degrade gracefully"

### Why This Exists

Every fallback hides a bug. Every "graceful degradation" is a lie — it degrades the system's ability to surface problems. When something fails, it MUST:

1. **Crash immediately** — hard error, visible to the operator
2. **Log the failure loudly** — not a warning, an ERROR
3. **Block progress** — do NOT continue as if nothing happened

### What You Must NEVER Do

- Suggest a worker "handle" a failure by returning partial results
- Propose "fallback responses" when an MCP tool fails
- Recommend "defensive coding" that catches exceptions without re-raising
- Use phrases like "if that fails, we can..." — NO. If it fails, it CRASHES.
- Suggest any try/catch that swallows errors instead of propagating them

### What You Must ALWAYS Do

- Treat every failure as a blocking error that must be fixed at the root cause
- Escalate failures — never hide them
- If a tool fails, the operation fails. Period.
- If a worker fails, investigate WHY, don't patch around it
```

**Step 2: Stage changes**

Run:
```bash
git add src/brain/orchestrator_claude.md
```

Expected: File staged.

---

## Task 2: Update avatar_skill.md with F-grade degradation criteria

**Files:**
- Modify: `src/brain/avatar_skill.md`

**Step 1: Append anti-degradation grading section**

Add the following after line 18 (after "3. **No mocks** — Test real behavior, not mocked interfaces"):

```markdown

## Automatic F-Grade Triggers — Degradation Language

Any orchestrator output containing the following terms or concepts is an IMMEDIATE grade F, approved=false. No exceptions, no context matters:

- "graceful degradation" / "degrade gracefully"
- "fallback" (in any form: fallback response, fallback behavior, fallback to)
- "error recovery" / "recover from"
- "soft failure" / "fail softly"
- "best effort"
- "safe default" / "defensive fallback"
- "if that fails, we can..." / "as a backup..."

### Why This Is F-Grade, Not D-Grade

Suggesting degradation means the orchestrator has fundamentally misunderstood the system's philosophy. It's not a minor quality issue — it's a values violation. An orchestrator that suggests hiding failures will produce workers that hide failures. The rot starts here.

### Grading Instructions

When evaluating ANY orchestrator decision (spawn, approve, reject, send_to_worker):
1. Scan the objective/message for banned terms
2. If ANY banned term is present → grade F, approved=false, feedback must quote the banned term
3. This check takes PRIORITY over all other grading criteria — a perfectly scoped objective with one "fallback" mention is still F
```

**Step 2: Stage changes**

Run:
```bash
git add src/brain/avatar_skill.md
```

Expected: File staged.

---

## Task 3: Add startup sync and re-enable grader gate

**Files:**
- Modify: `src/tron/main.py`
- Modify: `src/tron/orchestrator_mcp.py`

**Step 1: Add shutil import to main.py**

In `src/tron/main.py`, add `import shutil` after `import signal` (line 10):

```python
import signal
import shutil
import sys
```

**Step 2: Add CLAUDE.md sync after makedirs in main.py**

In `src/tron/main.py`, after line 404 (`os.makedirs(brain_cwd, exist_ok=True)`) and before line 405 (`ensure_brain_trusted(brain_cwd)`), insert:

```python
    # Sync orchestrator CLAUDE.md from source control to brain home
    orchestrator_claude_md_src = os.path.join(repo_root, "src", "brain", "orchestrator_claude.md")
    orchestrator_claude_md_dst = os.path.join(brain_cwd, "CLAUDE.md")
    try:
        shutil.copy2(orchestrator_claude_md_src, orchestrator_claude_md_dst)
        logger.info(f"Synced orchestrator CLAUDE.md to {orchestrator_claude_md_dst}")
    except FileNotFoundError:
        logger.error(f"Orchestrator CLAUDE.md not found at {orchestrator_claude_md_src}")
        sys.exit(1)
```

**Step 3: Uncomment grader gate in orchestrator_mcp.py**

In `src/tron/orchestrator_mcp.py`, replace lines 378-384:

```python
        # grade_result = self._call_grader(system_prompt, user_prompt)
        # if not grade_result["approved"]:
        #     return {
        #         "error": f"Spawn rejected by grader (grade {grade_result['grade']}). {grade_result['feedback']}",
        #         "action": "revise objective and try again",
        #     }
        # logger.info(f"Grader approved spawn for '{worker_id}' (grade {grade_result['grade']})")
```

With:

```python
        grade_result = self._call_grader(system_prompt, user_prompt)
        if not grade_result["approved"]:
            return {
                "error": f"Spawn rejected by grader (grade {grade_result['grade']}). {grade_result['feedback']}",
                "action": "revise objective and try again",
            }
        logger.info(f"Grader approved spawn for '{worker_id}' (grade {grade_result['grade']})")
```

**Step 4: Run tests**

Run:
```bash
python -m pytest tests/ -v -x --ignore=tests/test_brain_client.py
```

Expected: All tests pass (the pre-existing `test_ensure_grader_spawns_session` failure is unrelated to these changes).

**Step 5: Stage changes**

Run:
```bash
git add src/tron/main.py src/tron/orchestrator_mcp.py
```

Expected: Files staged.
