# Brain Monitoring, Test Patience, and Active Worker Navigation Design

> **Created:** 2026-03-07
> **Status:** Design Complete

## Summary

The brain killed a test-running worker after 46 minutes because it interpreted long runtime as a hang. It then struggled for 5 minutes to navigate the respawned worker through PM workflow transitions. These failures expose three gaps in the brain's instruction set:

1. No rules about when NOT to kill workers (test patience)
2. No instructions for actively navigating workers through PM workflow gates
3. A contradiction between system_prompt.md ("don't poll") and orchestrator_claude.md ("check every 5 minutes")

Fix: Update `orchestrator_claude.md` with test patience rules, active navigation instructions, and a structured polling cadence with a judgment framework. Reconcile `system_prompt.md` to remove the blanket anti-polling prohibition.

## Architecture

All changes are to brain instruction files — no code changes. Two files modified:

1. **`src/brain/orchestrator_claude.md`** — Add three new sections: "When NOT to Kill a Worker," "Active Worker Navigation," and replace the existing monitoring cadence with a structured polling cadence + decision framework.
2. **`src/brain/system_prompt.md`** — Replace the "Prohibited: polling" rule (lines 256-261) with a reference to the structured cadence in orchestrator_claude.md.

## Components

### 1. Test Patience Rules (new section in orchestrator_claude.md)

Add after the "Stay Engaged After Spawning" section (~line 81):

**"When NOT to Kill a Worker"**

- Never kill a test-running worker based on runtime alone. Test suites involving LLM inference can legitimately take 60-90+ minutes. In fail-fast mode, continued execution means zero failures so far.
- Valid kill triggers for test runners: (a) Worker goes idle and reports results, (b) Robert explicitly requests the kill, (c) Worker has been running for 3+ hours with no output change (true hang, not slow progress).
- Before killing ANY worker, answer: "Is this worker still making progress? Is there output appearing in the log?" If yes → don't kill.

### 2. Active Worker Navigation (expand existing section in orchestrator_claude.md)

Expand "Stay Engaged After Spawning" to distinguish passive monitoring from active navigation:

- **Passive monitoring**: Checking if work is progressing. Action: do nothing, or answer a question if one is pending.
- **Active navigation**: Worker is stuck at a PM workflow gate (menu selection, state machine transition, skill invocation). Action: send the needed command via `send_to_worker` — pick the menu option, invoke the skill, or provide the state transition instruction. Don't wait for the worker to figure it out.

The brain is the worker's human. When a human would click a button or type a command to navigate a UI, the brain must do the equivalent via `send_to_worker`.

### 3. Structured Polling Cadence (replace existing cadence in orchestrator_claude.md)

Replace lines 63-69 with a phase-based cadence:

| Phase | Check interval | What to look for |
|---|---|---|
| PM Activation (first 2 min) | Every 60 seconds | PM status transition. If stuck at menu/gate → actively navigate |
| Brainstorming/Design | Every 2 minutes | Worker asking questions (answer them), presenting approaches, or progressing |
| Plan Writing | Every 5 minutes | Worker producing plan, asking execution mode question |
| Execution | Every 10 minutes | Task progress, test results, blockers |
| Test runs | Every 15 minutes | Output still appearing (tail the log). Do NOT kill based on duration |

### 4. Check-In Decision Framework (new section in orchestrator_claude.md)

When checking a worker's log during a scheduled check-in, evaluate:

| Observation | Action |
|---|---|
| Worker is progressing normally | Do nothing. |
| Worker needs guidance at PM workflow gate | Actively navigate: send the needed command/selection via `send_to_worker` |
| Worker appears idle but no idle notification received | **FLAG**: Report to Robert via Slack. Investigate daemon `.done` marker detection. Do NOT silently work around it. |
| Worker is running a long task (tests, builds, LLM inference) | Do nothing. Patience. In fail-fast mode, running = passing. |
| Worker is doing the wrong thing (wrong file, wrong approach, off-plan) | **Intervene immediately** with `send_to_worker` course correction. Don't wait for next polling interval. |

### 5. system_prompt.md Reconciliation

Replace lines 254-261 (the "Prohibited: polling" block) with:

```
### Monitoring Cadence

Follow the structured polling cadence defined in orchestrator_claude.md. Do not poll
outside the defined intervals unless Robert asks about worker status. Each check-in
should use the decision framework — only act when there is a reason to act.
```

## Data Flow

No data flow changes. All modifications are to instruction text that the brain reads as its system prompt and skill files.

## Error Handling

- If the brain detects a worker in idle state without receiving an idle notification → flag to Robert via Slack, don't silently work around it
- If the brain is unsure whether a worker is hung or just slow → check the log for output progression rather than killing

## Testing Strategy

These are instruction-file changes (markdown), not code. Testing is behavioral:
- Observe brain behavior in next worker lifecycle — does it follow the polling cadence?
- Observe next test-running worker — does the brain wait patiently?
- Observe next PM workflow navigation — does the brain actively drive the worker through?

No automated tests required: changes are to brain prompt text, not executable code.

## Implementation Notes

- The two files (`orchestrator_claude.md` and `system_prompt.md`) are loaded into the brain's context at startup. Changes take effect on next brain restart.
- The polling cadence intervals are guidance, not code enforcement. The brain uses its judgment within the framework.
- The "flag idle without notification" rule is important — it surfaces daemon bugs rather than hiding them.
