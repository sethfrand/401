# Orchestrator MCP Tools and Avatar Identity Design

> **Created:** 2026-02-28
> **Status:** Design Complete

## Summary

The brain orchestrator currently interacts with workers through a file-based decision protocol (writing JSON to `/tmp/tron/brain-decisions/`), has no enforcement beyond a Write path restriction, and lacks the knowledge to act as Robert's avatar. This design replaces the file protocol with structured MCP tools, adds a memory-action toggle that forces the brain to search episodic memory before every worker interaction, and rewrites the system prompt and CLAUDE.md to instill avatar identity and worker management expertise.

The core principle: the brain should make decisions the way Robert would, informed by months of episodic memory showing how Robert actually interacts with workers, reviews plans, and makes architectural choices.

## Architecture

Four components:

1. **Orchestrator MCP Server** — Python MCP server sharing the daemon's SQLite DB. Exposes 8 tools for worker lifecycle, communication, and visibility. Enforces ollama singleton at the tool level.

2. **Enhanced `can_use_tool` Callback** — Memory-action toggle (episodic search arms, action disarms), Bash whitelist for read-only git, Write removal from ALLOWED_TOOLS.

3. **Expanded System Prompt** — Avatar identity, memory-first workflow, tool inventory, worker management best practices drawn from episodic memory of Robert's actual patterns.

4. **Orchestrator-Specific CLAUDE.md** — Replaces generic behavioral directives with orchestrator-focused rules, avatar mandate, and anti-patterns learned from the brain's operational history.

## Components

### Orchestrator MCP Server (`src/tron/orchestrator_mcp.py`)

A Python MCP server using the MCP Python SDK. Imports the daemon's `worker_registry`, `tmux_manager`, and `db` modules to share state via the same SQLite database (WAL mode enabled for concurrent access).

**Tools:**

| Tool | Parameters | Behavior |
|------|-----------|----------|
| `spawn_worker` | `worker_id`, `type`, `repo`, `objective`, `allowed_paths` | Validates type against `WORKER_COMMANDS`, enforces ollama singleton via registry query, registers worker, spawns tmux session, sends objective. Returns error if type invalid or ollama slot occupied. |
| `approve_plan` | `worker_id`, `rationale` | Sends "yes" to worker's tmux session. Logs rationale in event registry for audit trail. |
| `reject_plan` | `worker_id`, `reason` | Sends rejection reason to worker's tmux session. Logs in registry. |
| `send_to_worker` | `worker_id`, `message` | Sends message to worker's tmux session. Returns error if session dead. |
| `update_ledger` | `objective`, `tasks` | Validates schema, writes `/tmp/tron/task-ledger.json`. |
| `get_task_ledger` | (none) | Reads and returns current task ledger. |
| `get_worker_status` | `worker_id` (optional) | Returns worker info from registry. If no ID, returns all running workers with tmux session status. |
| `get_worker_log` | `worker_id`, `lines` (default 50) | Reads last N lines from worker's tmux log file at `/tmp/tron-logs/tron-{worker_id}.log`. |

**Action vs. Query tools:**
- Action tools (require memory search): `spawn_worker`, `approve_plan`, `reject_plan`, `send_to_worker`
- Query tools (always available): `update_ledger`, `get_task_ledger`, `get_worker_status`, `get_worker_log`

**Ollama singleton enforcement:**
```python
if worker_type == "ollama":
    running_ollama = registry.get_running_workers_by_type("ollama")
    if running_ollama:
        return ToolError(
            f"Ollama worker slot occupied by '{running_ollama[0]['id']}'. "
            f"Wait for completion or use claude-opus/claude-sonnet."
        )
```

This is hard enforcement — the brain cannot bypass it. Multi-host expansion later would add a `host` parameter and per-host limit checks.

### Enhanced `can_use_tool` Callback (`src/tron/brain_client.py`)

**Memory-Action Toggle:**

Instance state:
```python
self._memory_armed: bool = False
```

In `_tool_guard`:
```python
# Arm on episodic memory search
if tool_name == "mcp__episodic-memory__search":
    self._memory_armed = True
    return PermissionResultAllow()

# Gate action tools on memory flag
GATED_TOOLS = {
    "mcp__orchestrator__spawn_worker",
    "mcp__orchestrator__approve_plan",
    "mcp__orchestrator__reject_plan",
    "mcp__orchestrator__send_to_worker",
}
if tool_name in GATED_TOOLS:
    if not self._memory_armed:
        return PermissionResultDeny(
            message=(
                "Search episodic memory first. "
                "What would Robert do in this situation? "
                "Search for how Robert has handled similar "
                "worker interactions, then try again."
            )
        )
    self._memory_armed = False  # disarm after one use
    return PermissionResultAllow()
```

**Bash Whitelist (read-only git):**
```python
GIT_READ_COMMANDS = {"log", "diff", "show", "status", "ls-files", "blame", "branch"}

if tool_name == "Bash":
    cmd = tool_input.get("command", "").strip()
    if cmd.startswith("git "):
        parts = cmd.split()
        subcommand = parts[1] if len(parts) > 1 else ""
        if subcommand in GIT_READ_COMMANDS:
            return PermissionResultAllow()
    return PermissionResultDeny(
        message="Bash restricted to read-only git commands."
    )
```

**Updated ALLOWED_TOOLS:** `["Read", "Grep", "Glob", "Bash"]`

Write is removed entirely. The brain has no mechanism to write files — all output goes through MCP tools.

### Expanded System Prompt (`src/brain/system_prompt.md`)

Rewritten to instill three things:

**1. Avatar Identity:**
- "You are Robert's autonomous proxy"
- "Every decision must be informed by how Robert has historically handled similar situations"
- "When uncertain, search episodic memory: what would Robert do?"

**2. Memory-First Workflow (enforced by can_use_tool):**
- Every worker interaction follows: search → decide → act
- If the brain skips the search, the tool call is rejected
- The denial message tells the brain exactly what to do

**3. Worker Management Expertise:**
- Worker type selection guide (opus for complex, sonnet for standard, ollama for simple + GPU singleton)
- Objective writing best practices (specific, file paths, allowed_paths, success criteria)
- Plan review checklist (scope match, mechanical steps, test coverage)
- Failure escalation ladder (1 fail: guide, 2 fails: reconsider approach, 3 fails: stop and report)
- Communication patterns drawn from Robert's episodic memory

### Orchestrator-Specific CLAUDE.md

Replaces generic `/activate-professional-mode` template with orchestrator-focused content.

**Retained directives (adapted for orchestrator context):**
1. Challenge Assumptions → question worker plans, don't rubber-stamp
2. Verify with Evidence → read worker output, verify claims with git diff
3. Refuse Impossible Requests → don't attempt code changes
4. No Premature Optimization → don't over-decompose tasks for workers
5. Search Before Guessing → episodic memory for avatar behavior (critical)
6. No Sycophantic Responses → give workers honest, specific feedback

**Replaced directives:**
- Subagent Discipline → N/A (brain doesn't use subagents)
- Persistent Questioning → replaced with "escalate to Robert when blocked"

**New directives:**
- Avatar Mandate: "You represent Robert. Episodic memory search before every action."
- Worker Interaction Protocol: the memory-first cycle
- Decision Framework: when to use opus/sonnet/ollama, when to approve/reject, when to escalate
- Anti-Patterns: common mistakes (trying to write code, vague objectives, skipping memory)

## Data Flow

### Normal Worker Lifecycle

1. User sends objective via Slack → daemon relays to brain
2. Brain searches episodic memory: "How has Robert decomposed similar objectives?"
3. Brain calls `orchestrator.spawn_worker(worker_id, type, repo, objective, allowed_paths)`
4. MCP server validates inputs, registers worker, spawns tmux session, sends objective
5. Worker produces plan → brain reads plan file via Read tool
6. Brain searches episodic memory: "How has Robert reviewed similar plans?"
7. Brain calls `orchestrator.approve_plan(worker_id, rationale)` or `reject_plan(worker_id, reason)`
8. MCP server sends approval/rejection to worker's tmux session
9. Worker completes → tmux session ends → daemon marks worker completed
10. Brain calls `orchestrator.get_worker_status()` to confirm completion
11. Brain updates ledger via `orchestrator.update_ledger()`

### Memory Toggle Flow

```
Brain starts (memory_armed = False)
  → Brain calls orchestrator.spawn_worker()
  → can_use_tool DENIES: "Search episodic memory first"
  → Brain calls episodic-memory.search("how does Robert assign tasks to workers")
  → can_use_tool sets memory_armed = True
  → Brain calls orchestrator.spawn_worker()
  → can_use_tool ALLOWS, sets memory_armed = False
  → Brain wants to approve plan
  → Brain calls orchestrator.approve_plan()
  → can_use_tool DENIES: "Search episodic memory first"
  → Brain searches again
  → Brain approves
  → cycle continues...
```

## Error Handling

**MCP Server Errors:**
- Invalid worker type → tool error with supported types list
- Ollama slot occupied → tool error naming the blocking worker
- Non-existent worker → tool error
- Dead worker tmux session → tool error, registry updated to mark failed

**Memory Toggle Enforcement:**
- Denial message tells brain exactly what to do
- Self-healing: brain learns the pattern after 1-2 denials
- Query tools (get_worker_status, etc.) bypass the toggle — read-only operations don't represent decisions

**Fail-Closed Principle:**
- If MCP server fails to start → brain cannot interact with workers (blocked, not uncontrolled)
- If DB is locked → MCP tool returns error, brain retries later
- If tmux session spawn fails → tool returns error, brain reports to user

**SQLite Concurrency:**
- WAL mode enabled (verified by existing tests)
- MCP server mostly reads, daemon mostly writes
- No transaction conflicts expected at current operation frequency

## Testing Strategy

### Unit Tests (`tests/test_brain_client.py`)

**Memory toggle enforcement (7 tests):**
- `test_memory_armed_starts_false`
- `test_episodic_search_arms_flag`
- `test_orchestrator_tool_allowed_when_armed`
- `test_orchestrator_tool_denied_when_disarmed`
- `test_flag_disarms_after_use`
- `test_read_tools_always_allowed`
- `test_query_tools_bypass_toggle`

**Bash whitelist (5 tests):**
- `test_bash_allows_git_log`
- `test_bash_allows_git_diff`
- `test_bash_denies_non_git`
- `test_bash_denies_git_push`
- `test_bash_denies_git_commit`

**Write removal (1 test):**
- `test_write_not_in_allowed_tools`

### Unit Tests (`tests/test_orchestrator_mcp.py`)

**Worker lifecycle (7 tests):**
- `test_spawn_worker_valid`
- `test_spawn_worker_invalid_type`
- `test_spawn_worker_ollama_singleton`
- `test_approve_plan_logs_rationale`
- `test_reject_plan_sends_reason`
- `test_get_worker_status_returns_info`
- `test_get_worker_log_reads_file`

**Task ledger (2 tests):**
- `test_update_ledger_writes_file`
- `test_get_task_ledger_reads_file`

### Integration Testing
- Via `make run`: verify full cycle (brain → memory search → spawn worker → review plan → approve/reject)
- Check daemon logs for MCP server startup confirmation
- Verify memory toggle denials appear in brain conversation

## Implementation Notes

- The MCP tool names in `can_use_tool` must match the actual tool name format the SDK uses for MCP tools. Need to verify whether it's `mcp__servername__toolname` or another format.
- The orchestrator MCP server runs as a subprocess spawned by the SDK (via `mcp_servers` config), not by the daemon. But it imports daemon modules, so the daemon's package must be importable from the MCP server's working directory.
- The `update_ledger` tool replaces the brain's direct Write to `/tmp/tron/task-ledger.json`. The MCP server handles the file I/O.
- The daemon's existing `poll_brain_decisions()` method and decision-file-based code can be removed once the MCP-based approach is working. This is a migration, not an addition.
- The `rationale` parameter on `approve_plan` creates an audit trail. The brain must articulate why it approved, informed by episodic memory of Robert's review patterns.
