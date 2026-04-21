# Worker CLAUDE.md Injection Design

> **Created:** 2026-03-01
> **Status:** Design Complete

## Summary

When the Tron daemon spawns a worker in a repo that has no CLAUDE.md, the PM activation skill creates one from scratch — adding delay, noise in worker logs, and risk of the worker misinterpreting the CLAUDE.md creation as part of its objective. This design adds a pre-spawn check: if the target repo lacks a CLAUDE.md, the daemon injects a standard boilerplate template before the worker starts. PM activation then finds a compliant file and skips modifications.

## Architecture

The spawn pipeline in `orchestrator_mcp.py:spawn_worker()` gains a new Stage 0 before existing stages:

```
spawn_worker() pipeline:

  Stage 0 (NEW): Ensure CLAUDE.md exists
    └─ os.path.exists(f"{repo}/CLAUDE.md")
       ├─ Exists → skip (no-op, log at INFO)
       └─ Missing → write template, log at INFO

  Stage 1: Ensure trust (existing, unchanged)
  Stage 2: Spawn tmux session (existing, unchanged)
  Stage 3: Wait for ready (existing, unchanged)
  Stages 4-5: PM activation with retry (existing, unchanged)
  Stage 6: Send objective (existing, unchanged)
```

## Components

### 1. Template file: `src/tron/templates/worker_claude_md.md`

Static markdown file containing the PM activation skill's boilerplate — the exact content the skill would generate if no CLAUDE.md existed. Contains:

- Workflow requirement blockquote
- 8 numbered behavioral directives:
  1. Challenge Assumptions
  2. Verify with Evidence
  3. Refuse Impossible Requests
  4. Persistent Questioning
  5. No Premature Optimization
  6. Search Before Guessing
  7. Subagent Discipline
  8. No Sycophantic Responses

This ensures PM activation's semantic check passes cleanly with zero modifications needed.

### 2. Injection method: `_ensure_claude_md(repo: str)`

New private method on the `OrchestratorTools` class:

- Checks `os.path.exists(os.path.join(repo, "CLAUDE.md"))`
- If missing: reads template from package-relative path (`src/tron/templates/worker_claude_md.md`), writes to `{repo}/CLAUDE.md`
- If present: no-op
- Logs at INFO level either way
- Called at the top of `spawn_worker()`, before Stage 1 (ensure trust)

### 3. No cleanup

The injected CLAUDE.md is left in place after worker completion. Future workers in the same repo benefit from it already being there. The file matches what PM activation would have created, so it's appropriate content for any repo.

## Data Flow

```
Brain calls spawn_worker(repo="/some/project", ...)
  → _ensure_claude_md("/some/project")
    → Check: /some/project/CLAUDE.md exists?
      → No: Read template → Write to /some/project/CLAUDE.md
      → Yes: Skip
  → Continue with existing spawn pipeline
  → Worker starts, PM activation runs
  → PM activation reads /some/project/CLAUDE.md
  → All 8 concepts found → no modifications
  → PM activation completes cleanly
```

## Error Handling

- If template file is missing (packaging error): `spawn_worker` logs a warning and continues without injection. PM activation will create CLAUDE.md as before — degraded but functional.
- If write to `{repo}/CLAUDE.md` fails (permissions): `spawn_worker` logs a warning and continues. Same degraded behavior.
- Injection failure is never a spawn-blocking error.

## Testing Strategy

**Test 1: Injection when CLAUDE.md is missing**
- Setup: tmp directory with no CLAUDE.md
- Call `_ensure_claude_md(tmp_dir)`
- Assert: `{tmp_dir}/CLAUDE.md` exists and matches template content

**Test 2: No-op when CLAUDE.md exists**
- Setup: tmp directory with existing CLAUDE.md (custom content)
- Call `_ensure_claude_md(tmp_dir)`
- Assert: `{tmp_dir}/CLAUDE.md` unchanged (original content preserved)

**Test 3: spawn_worker calls _ensure_claude_md before tmux spawn**
- Mock `_ensure_claude_md` and verify it's called with the `repo` argument before `tmux.spawn_session`

**Test 4: Template file exists and is valid**
- Assert template file exists at expected path
- Assert it contains the workflow requirement blockquote
- Assert it contains all 8 numbered directives

## Implementation Notes

- Template file should be loaded via `importlib.resources` or `pathlib.Path(__file__).parent / "templates" / "worker_claude_md.md"` for reliable package-relative access.
- The template content must be kept in sync with the PM activation skill's expected format. If the skill adds new concepts in the future, the template needs updating too.
- This design only addresses repos with no CLAUDE.md. Repos with an existing but non-compliant CLAUDE.md are left to PM activation's semantic upgrade logic.
