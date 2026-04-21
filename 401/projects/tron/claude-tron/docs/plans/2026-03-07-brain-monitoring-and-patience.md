# Brain Monitoring, Test Patience, and Active Worker Navigation Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use robertpowers:executing-plans to implement this plan task-by-task.

**Goal:** Update brain instruction files to add test patience rules, active worker navigation instructions, structured polling cadence with judgment framework, and reconcile contradictory monitoring rules.

**Architecture:** Modify two brain instruction files (`orchestrator_claude.md` and `system_prompt.md`). No code changes — all modifications are to markdown prompt text loaded by the brain at startup.

**Tech Stack:** Markdown (brain instruction files). No tests required: changes are to prompt text, not executable code.

---

## Task 1: Add test patience rules and check-in decision framework to orchestrator_claude.md

**Files:**
- Modify: `src/brain/orchestrator_claude.md`

No tests required: pure documentation/prompt text change with no executable code.

**Step 1: Add "When NOT to Kill a Worker" section**

In `src/brain/orchestrator_claude.md`, insert a new section after line 81 (after the "You MUST NOT" list, before "### 2. Brainstorming"):

```markdown
### When NOT to Kill a Worker

Before killing ANY worker, answer these questions:

1. **Is this worker still making progress?** Check the log — is new output appearing?
2. **Is this a long-running task?** Test suites with LLM inference can take 60-90+ minutes. In fail-fast mode, continued execution means zero failures so far. Running = passing.
3. **Did you receive an idle notification?** If not, the worker is likely still working.

**Valid kill triggers:**
- Worker goes idle and you've reviewed the results
- Robert explicitly requests the kill
- Worker has been running 3+ hours with NO new output (true hang)
- Worker is doing the wrong thing and cannot be course-corrected

**NEVER kill based on:**
- Runtime duration alone ("it's been 46 minutes")
- Assumption that silence means failure
- Impatience — your job is to wait and verify
```

**Step 2: Add "Check-In Decision Framework" section**

Insert immediately after the "When NOT to Kill a Worker" section:

```markdown
### Check-In Decision Framework

When checking a worker's log during a scheduled check-in, evaluate:

| Observation | Action |
|---|---|
| Worker is progressing normally | Do nothing. |
| Worker needs guidance at PM workflow gate (menu, state transition, skill invocation) | **Actively navigate:** send the needed command/selection via `send_to_worker`. You are the worker's human — click the button. |
| Worker appears idle but no idle notification received | **FLAG:** Report to Robert via Slack. Investigate daemon `.done` marker detection. Do NOT silently work around it. |
| Worker is running a long task (tests, builds, LLM inference) | Do nothing. Patience. In fail-fast mode, running = passing. |
| Worker is doing the wrong thing (wrong file, wrong approach, off-plan) | **Intervene immediately** with `send_to_worker` course correction. Don't wait for next polling interval. |
```

**Step 3: Stage changes**

```bash
git add src/brain/orchestrator_claude.md
```

---

## Task 2: Replace monitoring cadence and add active navigation instructions in orchestrator_claude.md

**Files:**
- Modify: `src/brain/orchestrator_claude.md`

No tests required: pure documentation/prompt text change with no executable code.

**Step 1: Replace the monitoring cadence block**

In `src/brain/orchestrator_claude.md`, replace lines 63-69 (the "Post-spawn monitoring cadence" block):

```
**Post-spawn monitoring cadence:**
1. Check worker log within 2 minutes of spawn — verify PM activated and
   brainstorming started
2. Check again within 5 minutes — worker should be asking questions or
   presenting approaches. If waiting for your input, ANSWER IT.
3. Continue monitoring every 5 minutes until worker reaches executing stage
4. During execution, check every 10 minutes for completion or blockers
```

Replace with:

```markdown
**Post-spawn monitoring cadence:**

| Phase | Check interval | What to look for |
|---|---|---|
| PM Activation (first 2 min) | Every 60 seconds | PM status transition. If stuck at menu/gate → actively navigate (send the command) |
| Brainstorming/Design | Every 2 minutes | Worker asking questions (answer them), presenting approaches, or progressing |
| Plan Writing | Every 5 minutes | Worker producing plan, asking execution mode question |
| Execution | Every 10 minutes | Task progress, test results, blockers |
| Test runs | Every 15 minutes | Output still appearing in log. Do NOT kill based on duration |

**Active navigation vs. passive monitoring:**
- **Passive monitoring:** Checking if work is progressing. Action: do nothing, or answer a pending question.
- **Active navigation:** Worker is stuck at a PM workflow gate (menu selection, state machine transition, skill invocation). Action: send the needed command via `send_to_worker` — pick the menu option, invoke the skill, or provide the transition instruction. You are the worker's human. When a human would click a button or type a command, YOU do the equivalent via `send_to_worker`. Don't wait for the worker to figure it out on its own.
```

**Step 2: Stage changes**

```bash
git add src/brain/orchestrator_claude.md
```

---

## Task 3: Reconcile system_prompt.md polling rules

**Files:**
- Modify: `src/brain/system_prompt.md`

No tests required: pure documentation/prompt text change with no executable code.

**Step 1: Replace the "Prohibited" polling block**

In `src/brain/system_prompt.md`, replace lines 254-264:

```
### Prohibited

- Calling `get_worker_status` or `get_worker_log` in a polling loop while waiting
- Posting "still running" or "checking status" messages to Slack
- Killing workers directly via bash/tmux commands — always use `kill_worker`

**Why:** Each status check inflates your context window. Polling 20 times in 10 minutes
wastes ~40k tokens on "still running" messages and can trigger API errors.

**Exception:** If Robert asks about worker status, you may check once with
`get_worker_status` and report back.
```

Replace with:

```markdown
### Monitoring Rules

- Follow the structured polling cadence defined in the orchestrator integration guide (orchestrator_claude.md). Do not poll outside the defined intervals unless Robert asks about worker status.
- Each check-in should use the decision framework — only act when there is a reason to act. Do nothing if the worker is progressing normally.
- Do NOT post "still running" or "checking status" messages to Slack.
- Do NOT kill workers directly via bash/tmux commands — always use `kill_worker`.
- If you detect a worker in idle state without having received an idle notification, **flag it to Robert via Slack** — this indicates a daemon bug that needs investigation.
```

**Step 2: Stage changes**

```bash
git add src/brain/system_prompt.md
```
