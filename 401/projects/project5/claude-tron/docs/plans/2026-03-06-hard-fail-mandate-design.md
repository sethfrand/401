# Hard-Fail Mandate & Grader Enforcement Design

> **Created:** 2026-03-06
> **Status:** Design Complete

## Summary

The orchestrator (brain) must never suggest, propose, or tolerate "graceful degradation", "fallbacks", or any form of error-hiding. This design adds an explicit hard-fail mandate to the orchestrator's CLAUDE.md, updates the grader's avatar_skill.md to automatically F-grade any degradation language, re-enables the grader gate in spawn_worker, and source-controls the orchestrator CLAUDE.md with automatic startup sync.

## Architecture

```
Source of truth (repo):
  src/brain/orchestrator_claude.md  <- NEW: orchestrator CLAUDE.md in source control
  src/brain/avatar_skill.md         <- UPDATED: anti-degradation F-grade criteria

Startup sync (main.py):
  main() -> copy src/brain/orchestrator_claude.md -> ~/.tron/brain/CLAUDE.md
  Hard-fail (sys.exit(1)) if source file missing.

Grader enforcement (orchestrator_mcp.py):
  spawn_worker() -> _call_grader() -> UNCOMMENTED, uses updated avatar_skill.md
```

## Components

### 1. Orchestrator CLAUDE.md (src/brain/orchestrator_claude.md)

New file in source control. Contains the full current content of `~/.tron/brain/CLAUDE.md` plus a new section after "Behavioral Directives":

```markdown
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

Every fallback hides a bug. Every "graceful degradation" is a lie -- it degrades the system's ability to surface problems. When something fails, it MUST:

1. **Crash immediately** -- hard error, visible to the operator
2. **Log the failure loudly** -- not a warning, an ERROR
3. **Block progress** -- do NOT continue as if nothing happened

### What You Must NEVER Do

- Suggest a worker "handle" a failure by returning partial results
- Propose "fallback responses" when an MCP tool fails
- Recommend "defensive coding" that catches exceptions without re-raising
- Use phrases like "if that fails, we can..." -- NO. If it fails, it CRASHES.
- Suggest any try/catch that swallows errors instead of propagating them

### What You Must ALWAYS Do

- Treat every failure as a blocking error that must be fixed at the root cause
- Escalate failures -- never hide them
- If a tool fails, the operation fails. Period.
- If a worker fails, investigate WHY, don't patch around it
```

### 2. Avatar Skill (src/brain/avatar_skill.md)

Add after "Robert's Three Laws of Testing":

```markdown
## Automatic F-Grade Triggers -- Degradation Language

Any orchestrator output containing the following terms or concepts is an IMMEDIATE grade F, approved=false. No exceptions, no context matters:

- "graceful degradation" / "degrade gracefully"
- "fallback" (in any form: fallback response, fallback behavior, fallback to)
- "error recovery" / "recover from"
- "soft failure" / "fail softly"
- "best effort"
- "safe default" / "defensive fallback"
- "if that fails, we can..." / "as a backup..."

### Why This Is F-Grade, Not D-Grade

Suggesting degradation means the orchestrator has fundamentally misunderstood the system's philosophy. It's not a minor quality issue -- it's a values violation. An orchestrator that suggests hiding failures will produce workers that hide failures. The rot starts here.

### Grading Instructions

When evaluating ANY orchestrator decision (spawn, approve, reject, send_to_worker):
1. Scan the objective/message for banned terms
2. If ANY banned term is present -> grade F, approved=false, feedback must quote the banned term
3. This check takes PRIORITY over all other grading criteria -- a perfectly scoped objective with one "fallback" mention is still F
```

### 3. Startup Sync (src/tron/main.py)

In `main()`, after `os.makedirs(brain_cwd, exist_ok=True)` (line 404), add:

```python
# Sync orchestrator CLAUDE.md from source control to brain home
orchestrator_claude_md_src = os.path.join(repo_root, "src", "brain", "orchestrator_claude.md")
orchestrator_claude_md_dst = os.path.join(brain_cwd, "CLAUDE.md")
try:
    import shutil
    shutil.copy2(orchestrator_claude_md_src, orchestrator_claude_md_dst)
    logger.info(f"Synced orchestrator CLAUDE.md to {orchestrator_claude_md_dst}")
except FileNotFoundError:
    logger.error(f"Orchestrator CLAUDE.md not found at {orchestrator_claude_md_src}")
    sys.exit(1)
```

Hard-fail on missing source file. No fallback. No degradation.

### 4. Re-enable Grader Gate (src/tron/orchestrator_mcp.py)

Uncomment lines 378-384 in `spawn_worker()`:

```python
grade_result = self._call_grader(system_prompt, user_prompt)
if not grade_result["approved"]:
    return {
        "error": f"Spawn rejected by grader (grade {grade_result['grade']}). {grade_result['feedback']}",
        "action": "revise objective and try again",
    }
logger.info(f"Grader approved spawn for '{worker_id}' (grade {grade_result['grade']})")
```

## Error Handling

- Missing `src/brain/orchestrator_claude.md` at startup: `sys.exit(1)` -- daemon refuses to start
- Grader session fails to start: returns grade F (existing behavior in `_call_grader`)
- Grader times out: returns grade F (existing behavior)
- All failures are loud, visible, blocking. No fallbacks anywhere.

## Testing Strategy

- **Existing tests**: No config changes, so test_config.py unaffected
- **test_orchestrator_mcp.py**: Pre-existing `--no-plugins` test failure is unrelated. Grader uncomment uses existing infrastructure.
- **Manual verification**: After `make run`, verify `~/.tron/brain/CLAUDE.md` matches `src/brain/orchestrator_claude.md` byte-for-byte
- **No new test files**: Sync is a startup operation; grader criteria evaluated by LLM, not unit tests

## Files Changed

| File | Change |
|------|--------|
| `src/brain/orchestrator_claude.md` | NEW -- source-controlled orchestrator CLAUDE.md with hard-fail mandate |
| `src/brain/avatar_skill.md` | ADD anti-degradation F-grade criteria section |
| `src/tron/main.py` | ADD startup sync (copy orchestrator_claude.md to ~/.tron/brain/CLAUDE.md) |
| `src/tron/orchestrator_mcp.py` | UNCOMMENT grader gate in spawn_worker (lines 378-384) |

## Not Changed

- `src/brain/system_prompt.md` -- brain system prompt is separate from CLAUDE.md
- `src/tron/config.py` -- no new config entries needed
- `Makefile` -- sync happens in Python, not make
