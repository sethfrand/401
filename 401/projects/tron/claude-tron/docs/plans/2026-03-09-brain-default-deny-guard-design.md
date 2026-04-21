# Brain Default-Deny Tool Guard Design

> **Created:** 2026-03-09
> **Status:** Design Complete

## Summary

The brain's `_tool_guard_logic` in `brain_client.py` uses a default-allow catch-all that lets Edit, Write, and other mutation tools through. The brain was observed using the Edit tool directly to modify files — bypassing the worker workflow entirely. The fix flips the catch-all from allow to deny, making the brain a read-only orchestrator that must delegate all file mutations to workers.

The brain runs as a Claude Agent SDK subprocess, not a Claude Code CLI session. CLI hooks (like professional-mode-guard) never execute for the brain. The tool guard is the brain's only enforcement layer.

## Architecture

Single-method refactor of `BrainClient._tool_guard_logic` in `src/tron/brain_client.py`. The logic changes from "deny known-bad, allow everything else" to "allow known-good, deny everything else."

No new files, classes, or dependencies. The existing `ALLOWED_TOOLS`, `GATED_TOOLS`, and `GIT_ALLOWED_COMMANDS` constants stay. The `allowed_tools` SDK parameter remains as defense-in-depth.

## Components

### Modified: `BrainClient._tool_guard_logic` (`src/tron/brain_client.py`)

**Current logic (broken — default-allow):**
1. MCP research tools → allow
2. MCP ollama non-gated → allow
3. MCP episodic-memory → allow (arms toggle)
4. Gated tools → allow if memory armed
5. Bash → allow only git commands from allowlist
6. **Everything else → allow** ← the bug

**New logic (default-deny):**
1. Read, Grep, Glob → allow (read-only investigation)
2. MCP tools (`mcp__*` prefix) → route through existing gating logic (unchanged)
3. Bash → allow only git commands from `GIT_ALLOWED_COMMANDS` (unchanged)
4. **Everything else → deny** with message: "Brain cannot use {tool_name} directly. To make changes, spawn a worker via spawn_worker."

### Unchanged constants

- `ALLOWED_TOOLS = ["Read", "Grep", "Glob", "Bash"]` — stays as SDK defense-in-depth
- `GATED_TOOLS` — stays for memory-arm gating
- `GIT_ALLOWED_COMMANDS = {"log", "diff", "show", "status", "ls-files", "blame", "branch", "add", "commit"}` — stays; git add/commit are the brain's only permitted write actions

## Data Flow

No change to data flow. The guard intercepts tool calls via the SDK's `can_use_tool` callback before execution. Denied calls return an error message to the model, which should then delegate to a worker.

## Error Handling

Denial messages must redirect the brain to use workers:
- **Edit/Write/NotebookEdit:** "Brain cannot use {tool_name} directly. To make file changes, spawn a worker via spawn_worker."
- **Agent:** "Brain cannot spawn subagents. Use spawn_worker to delegate work."
- **Unknown tools:** "Brain cannot use {tool_name}. Only Read, Grep, Glob, Bash (git), and MCP tools are available."

## Testing Strategy

Add a new test class `TestDefaultDenyGuard` in `tests/test_brain_client.py` with tests for:

1. **Edit denied** — `_tool_guard_logic("Edit", {...})` returns `(False, message)` with worker redirect
2. **Write denied** — same pattern
3. **NotebookEdit denied** — same pattern
4. **Agent denied** — same pattern
5. **Unknown tool denied** — `_tool_guard_logic("SomeRandomTool", {})` returns `(False, message)`
6. **Read still allowed** — `_tool_guard_logic("Read", {...})` returns `(True, None)`
7. **Grep still allowed** — same
8. **Glob still allowed** — same
9. **Existing MCP/Bash tests still pass** — no regressions in `TestResearchOllamaToolGuard`

## Implementation Notes

- The structural change is small: add an explicit allow for Read/Grep/Glob, then change line 174-175 from `return (True, None)` to `return (False, "...")`.
- The denial message should mention `spawn_worker` so the brain knows the correct alternative.
- No changes needed to `ALLOWED_TOOLS`, `GATED_TOOLS`, or SDK configuration.
- The existing `TestResearchOllamaToolGuard` tests should pass without modification — MCP tool routing is unchanged.
