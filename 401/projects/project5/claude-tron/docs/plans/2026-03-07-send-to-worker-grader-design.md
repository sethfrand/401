# Send-to-Worker Grader Validation Design

> **Created:** 2026-03-07
> **Status:** Design Complete

## Summary

The brain told a worker "no need for a design doc" — directly contradicting the robertpowers workflow that requires brainstorm → design → plan → execute. This happened because `send_to_worker` is a raw passthrough with zero content validation. The grader validates `spawn_worker` objectives and `kill_worker` evidence, but ongoing guidance to workers goes unchecked.

Fix: add grader validation to `send_to_worker` using the same `_call_grader` infrastructure, with a system prompt tailored to detect messages that contradict the robertpowers workflow.

## Architecture

Extend `OrchestratorTools.send_to_worker()` with an inline grader check before message delivery — the same pattern used by `spawn_worker` and `kill_worker`. The grader system prompt loads `avatar_skill.md` plus a `send_to_worker`-specific rubric focused on workflow compliance.

When the grader rejects a message, `send_to_worker` returns an error dict instead of delivering the message. When the grader is unavailable (session dead, timeout), the message is blocked — hard fail, no "send it anyway" bypass.

## Components

### 1. Grader check in `send_to_worker()` (`orchestrator_mcp.py`)

After verifying the worker exists and the tmux session is alive (existing checks), add grader validation before `tmux.send_keys`:

```python
def send_to_worker(self, worker_id: str, message: str) -> str | dict:
    # ... existing worker/session validation ...

    # Inline grader enforcement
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

    # Deliver message
    self.tmux.send_keys(session_name, message)
    ...
```

### 2. Return type change

`send_to_worker` currently returns `str`. Updated to `str | dict` — returns a string on success, a dict on grader rejection. This matches `spawn_worker` and `kill_worker`.

### 3. MCP wrapper update

The MCP wrapper function `send_to_worker` at the module level calls `tools.send_to_worker()`. Its return type annotation updates from `str` to `str | dict`. No logic change needed — it already passes through the return value.

## Data Flow

**Happy path (approved):**
```
brain calls send_to_worker(id, msg)
  → validate worker exists, session alive
  → _call_grader(workflow rubric, msg) → approved=true
  → tmux.send_keys(session, msg)
  → return "Message sent to 'id'"
```

**Rejection path:**
```
brain calls send_to_worker(id, "no need for a design doc")
  → validate worker exists, session alive
  → _call_grader(workflow rubric, msg) → approved=false, grade=F
  → return {"error": "Message rejected by grader (grade F). ...", "action": "revise..."}
  → message NOT delivered
```

**Grader unavailable:**
```
brain calls send_to_worker(id, msg)
  → validate worker exists, session alive
  → _call_grader raises (timeout/dead session)
  → exception propagates — hard fail
  → message NOT delivered
```

## Error Handling

- Grader rejection: return error dict, message not delivered. Brain sees the rejection and must revise.
- Grader unavailable: exception propagates (hard fail). Consistent with hard-fail mandate — no message delivery without validation.
- Worker not found / session dead: existing ValueError/RuntimeError behavior unchanged.

## Testing Strategy

- **test_send_to_worker_approved**: mock `_call_grader` returning `{"approved": True, "grade": "A", "feedback": "ok"}`, verify `tmux.send_keys` called, string returned
- **test_send_to_worker_rejected**: mock `_call_grader` returning `{"approved": False, "grade": "F", "feedback": "contradicts workflow"}`, verify `tmux.send_keys` NOT called, error dict returned
- **test_send_to_worker_grader_failure**: mock `_call_grader` raising RuntimeError, verify `tmux.send_keys` NOT called, exception propagates
- **test_send_to_worker_system_prompt_includes_workflow_rules**: verify the system prompt passed to `_call_grader` contains workflow-specific terms ("skip brainstorming", "design doc", "professional mode")
- **Update existing send_to_worker tests**: add `_mock_grader_approve(tools)` to existing tests that test delivery mechanics (worker not found, session dead, successful delivery)

## Implementation Notes

- The grader adds 10-30 seconds latency to every `send_to_worker` call. This is acceptable — messages to workers are not time-critical, and the brain sends them infrequently (a few times per worker lifecycle).
- The system prompt includes both `avatar_skill.md` (banned degradation terms) and workflow-specific F-grade triggers. The workflow triggers are the new addition; the degradation term check comes for free from the avatar skill.
- The return type change from `str` to `str | dict` is backwards-compatible — the brain already handles dict returns from `spawn_worker` and `kill_worker`.
