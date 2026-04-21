# Grader Plugin Isolation Design

> **Created:** 2026-03-06
> **Status:** Design Complete

## Summary

The grader's `--no-plugins` flag doesn't exist in the current Claude CLI, causing the grader session to fail on every spawn attempt. Beyond fixing this, the grader should be fully isolated from robertpowers: it needs its own CLAUDE.md with grading-only instructions, and professional mode must be explicitly set to "off" after spawn to prevent hooks from interfering with grading.

## Architecture

```
Source of truth (repo):
  src/brain/grader_claude.md      <- NEW: grader-specific CLAUDE.md

Startup sync (main.py):
  main() -> copy src/brain/grader_claude.md -> ~/.tron/grader/CLAUDE.md
  Hard-fail (sys.exit(1)) if source file missing.

Grader spawn (orchestrator_mcp.py):
  _ensure_grader():
    1. spawn_session("tron-grader", "claude --model opus --dangerously-skip-permissions", cwd=grader_home)
       (no --no-plugins flag)
    2. Wait for readiness
    3. _deactivate_pm_via_sqlite("tron-grader") -> professional_mode='off'
       (hard error if this fails)
```

## Components

### 1. Grader CLAUDE.md (`src/brain/grader_claude.md`)

Source-controlled file containing grading instructions only. Content derived from `src/brain/avatar_skill.md` but formatted as standalone CLAUDE.md:

```markdown
# Grader Instructions

You are a grading evaluator for the Tron orchestrator. Your ONLY job is to evaluate
orchestrator decisions and return a JSON verdict. You have no other responsibilities.
Do not ask questions. Do not suggest alternatives. Evaluate and grade.

## 6-Point Decision Checklist

Before grading any spawn or kill decision, evaluate against each question:

1. Is the orchestrator softening a failure or fixing a cause?
2. Is the orchestrator protecting the plan or protecting the code?
3. Is the orchestrator trusting a report or verifying a deliverable?
4. Is the orchestrator adding scaffolding or building?
5. Did the orchestrator check before assuming?
6. Is the orchestrator applying what it knows or just citing it?

## Robert's Three Laws of Testing

1. **Hard failures only** — No silent passes, no skip/pending, no flaky assertions
2. **Leaf→trunk test order** — Unit tests before integration tests
3. **No mocks** — Test real behavior, not mocked interfaces

## Automatic F-Grade Triggers — Degradation Language

Any orchestrator output containing the following terms or concepts is an IMMEDIATE
grade F, approved=false. No exceptions, no context matters:

- "graceful degradation" / "degrade gracefully"
- "fallback" (in any form: fallback response, fallback behavior, fallback to)
- "error recovery" / "recover from"
- "soft failure" / "fail softly"
- "best effort"
- "safe default" / "defensive fallback"
- "if that fails, we can..." / "as a backup..."

When evaluating ANY orchestrator decision:
1. Scan the objective/message for banned terms
2. If ANY banned term is present → grade F, approved=false, feedback must quote the banned term
3. This check takes PRIORITY over all other grading criteria

## Response Format

Always respond with ONLY valid JSON, no markdown fences:
{"grade": "A|B|C|D|F", "approved": true|false, "feedback": "..."}

Grading scale:
- A: Excellent — well-scoped, clear objective, appropriate worker type
- B: Good — minor improvements possible but acceptable
- C: Needs revision — unclear scope, missing constraints, or wrong worker type
- D: Poor — significant problems with objective quality
- F: Fail — degradation language, fundamentally wrong approach, or values violation
```

### 2. Startup Sync (`src/tron/main.py`)

After the existing orchestrator CLAUDE.md sync, add grader sync:

```python
# Sync grader CLAUDE.md from source control to grader home
grader_home = os.path.expanduser("~/.tron/grader")
os.makedirs(grader_home, exist_ok=True)
grader_claude_md_src = os.path.join(repo_root, "src", "brain", "grader_claude.md")
grader_claude_md_dst = os.path.join(grader_home, "CLAUDE.md")
try:
    shutil.copy2(grader_claude_md_src, grader_claude_md_dst)
    logger.info(f"Synced grader CLAUDE.md to {grader_claude_md_dst}")
except FileNotFoundError:
    logger.error(f"Grader CLAUDE.md not found at {grader_claude_md_src}")
    sys.exit(1)
```

### 3. `OrchestratorTools.__init__` — Store grader home

Add `grader_home` parameter (default `~/.tron/grader`):

```python
def __init__(self, registry, tmux, ledger_path: str, grader_home: str = "~/.tron/grader"):
    ...
    self._grader_home = os.path.expanduser(grader_home)
```

### 4. `_ensure_grader()` — Remove `--no-plugins`, add cwd, deactivate PM

```python
# Spawn fresh session (no --no-plugins, with cwd)
success = self.tmux.spawn_session(
    self._grader_session,
    "claude --model opus --dangerously-skip-permissions",
    cwd=self._grader_home,
)

# After readiness detection succeeds:
if not self._deactivate_pm_via_sqlite(self._grader_session):
    logger.warning("Failed to deactivate PM on grader — killing session")
    self.tmux.kill_session(self._grader_session)
    return False
```

### 5. `_deactivate_pm_via_sqlite()`

Mirror of `_activate_pm_via_sqlite()` but writes `professional_mode='off'`:

```python
def _deactivate_pm_via_sqlite(self, session_name: str, timeout: int = 30, _claude_dir: Path | None = None) -> bool:
    """Deactivate professional mode by writing 'off' to robertpowers.db."""
    # Same pane PID -> session ID file -> SQLite write pattern
    # but writes professional_mode='off' instead of 'on'
```

## Error Handling

- Missing `src/brain/grader_claude.md` at startup → `sys.exit(1)`
- `spawn_session()` fails → return False (existing behavior)
- `_deactivate_pm_via_sqlite()` fails → kill grader session, return False (hard error — grader unreliable with hooks active)
- All failures are blocking and visible

## Testing Strategy

### Update existing tests
- `test_ensure_grader_spawns_session`: Verify command has no `--no-plugins`, verify `cwd` is passed
- `test_ensure_grader_kills_zombie_and_respawns`: Same updates

### New tests
- `test_deactivate_pm_via_sqlite`: Mirror of existing `_activate_pm_via_sqlite` tests, verify `professional_mode='off'` written
- `test_ensure_grader_deactivates_pm_after_ready`: Verify `_deactivate_pm_via_sqlite` called after readiness detection
- `test_ensure_grader_fails_if_pm_deactivation_fails`: Verify session killed and False returned

## Files Changed

| File | Change |
|------|--------|
| `src/brain/grader_claude.md` | NEW — source-controlled grader CLAUDE.md |
| `src/tron/main.py` | ADD grader CLAUDE.md sync to `~/.tron/grader/` |
| `src/tron/orchestrator_mcp.py` | ADD `grader_home` param to `__init__`, ADD `_deactivate_pm_via_sqlite()`, UPDATE `_ensure_grader()` (remove `--no-plugins`, add cwd, deactivate PM) |
| `tests/test_orchestrator_mcp.py` | UPDATE existing grader tests, ADD PM deactivation tests |

## Not Changed

- `src/brain/avatar_skill.md` — grader_claude.md is a standalone copy, not a reference
- `src/brain/orchestrator_claude.md` — orchestrator CLAUDE.md is separate from grader
- `src/tron/tmux_manager.py` — `spawn_session` already supports `cwd` parameter
