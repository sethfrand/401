# Opus Grader Enforcement Design

> **Created:** 2026-03-03
> **Status:** Design Complete

## Summary

The Tron orchestrator brain sometimes makes decisions Robert wouldn't — letting weak objectives pass, killing workers before verifying completion. This adds an enforcement layer: a Claude API grader that evaluates every spawn and kill decision against Robert's avatar principles before allowing execution.

Two new MCP tools (`grade_spawn`, `grade_kill`) call the Anthropic API with a specialized avatar skill prompt. The existing `spawn_worker` and `kill_worker` tools require a recent grader approval before proceeding. Approvals are one-time use and expire after 5 minutes.

## Architecture

### State Location

Grader state lives on `OrchestratorTools` as `self._grader_state` (dict). This follows the existing pattern where business logic is on the class and MCP wrappers delegate to class methods. Enables direct testing.

```python
self._grader_state = {
    "spawn_approval": None,    # {objective_hash, grade, approved, timestamp, feedback}
    "kill_approvals": {},       # {worker_id: {grade, approved, timestamp, feedback}}
}
```

### Approval Lifecycle

1. Brain calls `grade_spawn(objective, worker_type, worker_id, repo)` → grader evaluates → stores result
2. Brain calls `spawn_worker(...)` → enforcement checks stored approval → proceeds or rejects
3. Approval is consumed (cleared) on use. Expires after 5 min TTL. Must match objective hash.

Same flow for kill: `grade_kill(worker_id, original_objective, evidence)` → `kill_worker(worker_id)`.

### Grader Model

Uses `claude --model opus` via CLI subprocess. No API key needed — uses the same Claude Code Max subscription auth as all other CLI invocations. No Python SDK dependency.

## Components

### 1. Avatar Skill File (`src/brain/avatar_skill.md`)

A 6-point decision checklist plus Robert's Three Laws of Testing. Loaded by the grader and injected into every grading prompt. Contains:

1. Am I softening a failure or fixing a cause?
2. Am I protecting the plan or protecting the code?
3. Am I trusting a report or verifying a deliverable?
4. Am I adding scaffolding or building?
5. Did I check before I assumed?
6. Am I applying what I know or just citing it?

Plus Robert's Three Laws of Testing (hard failures only, leaf→trunk order, no mocks).

### 2. `_load_avatar_skill()` Function

Module-level utility in `orchestrator_mcp.py`. Reads `src/brain/avatar_skill.md` relative to package root. Returns file contents or conservative fallback string if file missing.

### 3. `_call_grader()` Function

Module-level utility. Synchronous (matching existing codebase). Calls `claude -p <prompt> --model opus` via subprocess (uses CLI auth from Claude Code Max subscription — NO API key needed). Parses JSON response from stdout. Returns `{"grade": str, "approved": bool, "feedback": str}`. Falls back to grade F on parse failure or CLI error. 120s timeout.

### 4. `OrchestratorTools.grade_spawn()` Method

Parameters: `objective`, `worker_type`, `worker_id`, `repo`. Builds prompt with avatar skill + spawn context. Calls `_call_grader()`. Stores result in `self._grader_state["spawn_approval"]` with MD5 hash of objective and timestamp. Returns JSON string of grade result.

Grading criteria:
- A: Specific objective (file paths, success criteria, constraints), correct worker type
- B: Minor issues but fundamentally sound
- C: Missing constraints, weak objective, vague success criteria
- D: Significant problems — wrong approach, scaffolding thinking
- F: Fundamentally wrong — violates Robert's principles

Only A or B set `approved: true`.

### 5. `OrchestratorTools.grade_kill()` Method

Parameters: `worker_id`, `original_objective`, `evidence`. Builds prompt with avatar skill + kill context. Calls `_call_grader()`. Stores result in `self._grader_state["kill_approvals"][worker_id]`.

Grading criteria:
- A: All success criteria verified with concrete evidence (diffs, timestamps, test results)
- B: Most criteria verified, minor items can be deferred
- C: Some criteria unverified — trusted self-assessment instead of checking
- D: Worker claimed done but evidence shows incomplete
- F: Work clearly not done

Only A or B set `approved: true`.

### 6. Enforcement in `spawn_worker()`

At the top of the existing `spawn_worker()` method (before Stage 0), check:
1. Approval exists → if not, return error dict with instructions to call `grade_spawn`
2. Approval is `approved: true` → if not, return error with grade and feedback
3. Approval hasn't expired (5 min TTL) → if expired, clear and return error
4. Approval objective hash matches current objective → if mismatch, return error
5. Clear approval (one-time use) → proceed with existing spawn logic

### 7. Enforcement in `kill_worker()`

At the top of the existing `kill_worker()` method, check:
1. Approval exists for this worker_id → if not, return error with instructions
2. Approval is `approved: true` → if not, return error with grade and feedback
3. Approval hasn't expired → if expired, clear and return error
4. Clear approval → proceed with existing kill logic

Note: `kill_worker` returns a string today but needs to return error dicts for enforcement. The MCP wrapper already handles `json.dumps()` for dict results in `spawn_worker` — same pattern needed for `kill_worker`.

### 8. MCP Wrapper Tools

Two new `@mcp.tool()` functions in `_create_mcp_server()`:
- `grade_spawn(objective, worker_type, worker_id, repo)` → delegates to `tools.grade_spawn()`
- `grade_kill(worker_id, original_objective, evidence)` → delegates to `tools.grade_kill()`

### 9. System Prompt Updates (`src/brain/system_prompt.md`)

- Add grader tool documentation (parameters, descriptions) to the Tools section
- Add safety rule: "Every spawn requires `grade_spawn` approval. Every kill requires `grade_kill` approval. No exceptions."

## Data Flow

```
Brain decides to spawn worker
  → Brain calls grade_spawn(objective, type, id, repo)
    → _call_grader() → Anthropic API → JSON grade result
    → Stored in self._grader_state["spawn_approval"]
    → Returns grade to brain
  → Brain calls spawn_worker(...)
    → Enforcement checks stored approval
    → If approved + valid + not expired: clears approval, proceeds
    → If rejected/missing/expired: returns error, brain must fix and re-grade
```

## Error Handling

- **Anthropic API failure:** `_call_grader()` catches exceptions, returns grade F with error message. Brain sees rejection and can retry.
- **JSON parse failure:** Returns grade F with raw response text as feedback.
- **Avatar skill file missing:** `_load_avatar_skill()` returns conservative fallback string — grader still functions but grades more conservatively.
- **Expired approval:** Cleared from state, error tells brain to call grader again.
- **Hash mismatch:** Error tells brain the approval was for a different objective.

## Testing Strategy

Tests deferred per spec. When added, they should:
- Test grader state lifecycle (store, consume, expire, hash mismatch)
- Test enforcement blocking (no approval, rejected, expired)
- Mock `_call_grader()` to avoid API calls in tests
- Test `_load_avatar_skill()` with and without file present

## Implementation Notes

- All code is synchronous (matching existing codebase pattern)
- `anthropic` package available as transitive dep through `claude-agent-sdk` — no pyproject.toml change needed
- `GRADER_APPROVAL_TTL = 300` (5 minutes) as module constant
- `kill_worker` MCP wrapper needs dict→JSON handling added (same as spawn_worker already has)
- `hashlib` already imported via stdlib — just need `import hashlib` added
- `anthropic` imported only inside `_call_grader()` to keep it lazy
