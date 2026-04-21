# PM Activation Verification in Worker Spawn Pipeline Design

> **Created:** 2026-02-28
> **Status:** Design Complete

## Summary

The worker spawn pipeline currently sends `/activate-professional-mode` to new workers but doesn't verify activation succeeded. The existing `_wait_for_ready` polls for `"robertpowers v"` (any Claude Code idle state), which matches regardless of PM state. Smaller Ollama models may fail to complete the multi-step PM skill, leaving workers in `undecided` state where hooks block or confuse the model.

This design adds PM-specific readiness verification with retry logic. After sending the PM activation command, the pipeline polls for `"Professional Mode: ON"` in the statusline. If not confirmed, it retries the command (second attempt benefits from CLAUDE.md already being upgraded by the first attempt). If all retries fail, spawn returns an error dict.

## Architecture

**New method:** `_wait_for_pm_activation(session_name, timeout)` on `OrchestratorTools`
- Polls tmux log for the exact string `"Professional Mode: ON"` (from statusline.sh line 95)
- Returns `True` on match, `False` on timeout
- Handles trust dialog dismissal (same as `_wait_for_ready`)
- Logs each poll cycle at DEBUG level for post-mortem analysis

**Modified method:** `spawn_worker` gains two new optional params:
- `pm_timeout: int = 30` — seconds to wait per PM activation attempt
- `pm_max_retries: int = 2` — total send attempts (initial + retries)

**Updated spawn pipeline stages:**
- Stage 1: Ensure trust (unchanged)
- Stage 2: Spawn tmux session (unchanged)
- Stage 3: Wait for Claude Code ready (unchanged — `_wait_for_ready` with `"robertpowers v"`)
- Stage 4-5 (replaced): PM activation retry loop:
  - Send `/activate-professional-mode`
  - Call `_wait_for_pm_activation(session_name, pm_timeout)`
  - If not confirmed, retry up to `pm_max_retries` times
  - If all retries exhausted, return `{"error": "Professional mode activation failed..."}`
- Stage 6: Send objective (unchanged, only reached if PM confirmed)

## Components

### `_wait_for_pm_activation(self, session_name: str, timeout: int = 30) -> bool`

Parallel to existing `_wait_for_ready` but with PM-specific search target:
- Polls `tmux.read_log_tail(session_name, lines=20)` every 1 second
- Searches for `"Professional Mode: ON"` (exact case — matches statusline.sh output)
- Handles trust dialog: sends Enter if `"trust this folder"` detected (same as `_wait_for_ready`)
- Logs at DEBUG: `f"PM poll [{session_name}]: ..."` with last line snippet
- Returns `True` immediately on match, `False` on timeout expiry

### Modified `spawn_worker` signature

```python
def spawn_worker(
    self,
    worker_id: str,
    worker_type: str,
    repo: str,
    objective: str,
    allowed_paths: list[str] | None = None,
    model_name: str = "",
    pm_timeout: int = 30,
    pm_max_retries: int = 2,
) -> str | dict:
```

### PM retry loop (replaces current stages 4-5)

```python
pm_confirmed = False
for attempt in range(1, pm_max_retries + 1):
    logger.info(f"PM activation attempt {attempt}/{pm_max_retries} for {session_name}")
    self.tmux.send_keys(session_name, "/activate-professional-mode")
    if self._wait_for_pm_activation(session_name, timeout=pm_timeout):
        pm_confirmed = True
        logger.info(f"PM activation confirmed for {session_name} on attempt {attempt}")
        break
    logger.warning(f"PM activation not confirmed for {session_name} after attempt {attempt}")

if not pm_confirmed:
    return {"error": f"Professional mode activation failed after {pm_max_retries} attempts for worker '{worker_id}'"}
```

## Data Flow

1. Brain calls `spawn_worker(worker_id, worker_type, repo, objective, model_name="qwen3:8b")`
2. Pipeline spawns tmux session → waits for Claude Code ready → enters PM retry loop
3. First `/activate-professional-mode` sent → model processes the skill
4. `_wait_for_pm_activation` polls tmux for up to 30s
5. If `"Professional Mode: ON"` found → break loop, proceed to send objective
6. If timeout → log warning, send `/activate-professional-mode` again (attempt 2)
7. Second attempt: CLAUDE.md already upgraded, model has shorter path to `set_professional_mode("on")`
8. If second attempt also fails → return error dict to brain
9. Brain receives error, can investigate via `get_worker_log` (tmux session stays alive)

## Error Handling

- **PM activation timeout:** Returns `{"error": "Professional mode activation failed after N attempts for worker 'X'"}`. Worker NOT registered in registry. Tmux session left alive for brain to inspect.
- **Trust dialog during PM wait:** Automatically dismissed (Enter sent), same as `_wait_for_ready`.
- **Consistent with existing patterns:** Uses error dict return (like `model_name` missing check at line 114), not exception raise.

## Testing Strategy

5 new tests, TDD (RED → GREEN):

1. `test_wait_for_pm_activation_succeeds` — Mock `read_log_tail` returns output containing `"Professional Mode: ON"`. Verify returns `True`.
2. `test_wait_for_pm_activation_timeout` — Mock `read_log_tail` never returns PM string. Verify returns `False`.
3. `test_spawn_worker_retries_pm_activation` — Mock `_wait_for_pm_activation` returns `False` then `True`. Verify `send_keys` called twice with `/activate-professional-mode`. Verify spawn succeeds.
4. `test_spawn_worker_fails_after_max_retries` — Mock `_wait_for_pm_activation` always returns `False`. Verify error dict returned. Verify worker NOT in registry.
5. `test_spawn_worker_pm_params_have_defaults` — Verify `pm_timeout=30` and `pm_max_retries=2` via `inspect.signature`.

Existing tests that call `spawn_worker` need `_wait_for_pm_activation` mocked to return `True`.

## Implementation Notes

- `_wait_for_pm_activation` is intentionally separate from `_wait_for_ready` despite similar structure. Different search strings, different semantics (PM state vs idle state), different logging needs.
- The `pm_max_retries` default of 2 means: first attempt + 1 retry. The brain can increase this for models known to be slow.
- Debug logging in the poll loop is critical — without it, PM failures are a black box. The user explicitly requested logging for post-mortem analysis.
- MCP FastMCP wrapper must expose the two new params (`pm_timeout`, `pm_max_retries`) in the `spawn_worker` tool signature.
- `main.py` `_handle_spawn_worker` must also be updated to pass through the new params.
