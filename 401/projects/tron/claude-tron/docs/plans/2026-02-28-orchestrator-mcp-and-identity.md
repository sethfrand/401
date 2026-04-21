# Orchestrator MCP Tools and Avatar Identity Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use robertpowers:executing-plans to implement this plan task-by-task.

**Goal:** Replace file-based brain-daemon decision protocol with structured MCP tools, add memory-action toggle enforcement, and rewrite system prompt + CLAUDE.md for avatar identity.

**Architecture:** Python MCP server (FastMCP) sharing daemon's SQLite DB (WAL mode) exposes 8 tools for worker lifecycle and task ledger. Enhanced `can_use_tool` callback enforces memory-action toggle (episodic search arms, action disarms) and Bash git-only whitelist. System prompt and CLAUDE.md instill avatar identity and worker management expertise.

**Tech Stack:** Python MCP SDK (`mcp` package, FastMCP), SQLite (WAL), Claude Agent SDK

---

## Task 1: Orchestrator MCP Server (TDD)

**Files:**
- Create: `src/tron/orchestrator_mcp.py`
- Create: `tests/test_orchestrator_mcp.py`
- Modify: `pyproject.toml`

**Step 1: Add mcp dependency to pyproject.toml**

Add `"mcp>=1.0.0"` to the `dependencies` list in pyproject.toml.

**Step 2: Write test file with 9 tests (RED)**

Create `tests/test_orchestrator_mcp.py` with:

Fixtures:
- `db_conn(tmp_path)` — creates temp SQLite DB via `init_db()`
- `registry(db_conn)` — creates `WorkerRegistry`
- `mock_tmux()` — `MagicMock` with `has_session=True`, `spawn_session=True`, `send_keys=True`, `get_log_path="/tmp/test.log"`
- `tools(registry, mock_tmux, tmp_path)` — creates `OrchestratorTools(registry, mock_tmux, ledger_path)`

Tests in 3 classes:

`TestSpawnWorker` (3 tests):
- `test_spawn_worker_valid` — valid spawn creates worker in registry, calls tmux.spawn_session and send_keys, returns success string
- `test_spawn_worker_invalid_type` — type="invalid" raises ValueError matching "Invalid worker type"
- `test_spawn_worker_ollama_singleton` — first ollama succeeds, second raises ValueError matching "Ollama worker slot occupied"

`TestWorkerCommunication` (4 tests):
- `test_approve_plan_logs_rationale` — sends "yes" to tmux, logs event with rationale
- `test_reject_plan_sends_reason` — sends "no: {reason}" to tmux, logs event
- `test_get_worker_status_returns_info` — registers worker, status returns dict with worker info
- `test_get_worker_log_reads_file` — creates temp log file, reads last N lines

`TestTaskLedger` (2 tests):
- `test_update_ledger_writes_file` — writes ledger JSON, verifies file contents
- `test_get_task_ledger_reads_file` — writes ledger, reads back, verifies match

**Step 3: Run tests to verify they fail (RED)**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && python3 -m pytest tests/test_orchestrator_mcp.py -v
```

Expected: FAIL — `ModuleNotFoundError: No module named 'tron.orchestrator_mcp'`

**Step 4: Implement orchestrator_mcp.py**

Create `src/tron/orchestrator_mcp.py` with:

1. `WORKER_COMMANDS` dict (same as `main.py` lines 30-34)

2. `OrchestratorTools` class — holds registry, tmux, ledger_path; implements 8 methods:
   - `spawn_worker(worker_id, worker_type, repo, objective, allowed_paths=None)` — validates type, enforces ollama singleton via `registry.get_running_workers_by_type("ollama")`, spawns tmux session, registers worker, sends objective, logs event
   - `approve_plan(worker_id, rationale)` — validates worker exists, checks tmux alive (marks failed if dead), sends "yes", logs rationale
   - `reject_plan(worker_id, reason)` — validates worker, checks tmux, sends "no: {reason}", logs reason
   - `send_to_worker(worker_id, message)` — validates worker, checks tmux, sends message, logs
   - `update_ledger(objective, tasks)` — validates schema, writes JSON to ledger_path
   - `get_task_ledger()` — reads and returns ledger dict (empty dict if not found)
   - `get_worker_status(worker_id=None)` — single worker info or all running workers with tmux_alive flag
   - `get_worker_log(worker_id, lines=50)` — reads last N lines from log file

3. FastMCP server wrapping `OrchestratorTools` methods as tools

4. `main()` function — reads DB path from `sys.argv[1]` (default "data/db/tron.db"), initializes DB connection, creates registry/tmux/tools, runs MCP server via stdio

**Step 5: Run tests to verify they pass (GREEN)**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && python3 -m pytest tests/test_orchestrator_mcp.py -v
```

Expected: 9 passed

**Step 6: Run full test suite for regressions**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && python3 -m pytest tests/ -v
```

Expected: All tests passed (9 new + existing)

**Step 7: Stage changes**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && git add pyproject.toml src/tron/orchestrator_mcp.py tests/test_orchestrator_mcp.py
```

Expected: Changes staged

---

## Task 2: Orchestrator CLAUDE.md

**Files:**
- Modify: `CLAUDE.md`

No tests required: content document defining behavioral directives for the brain's Claude instance.

**Step 1: Rewrite CLAUDE.md with orchestrator-specific content**

Replace the entire contents of `CLAUDE.md` (currently generic activate-professional-mode template with 8 behavioral directives) with orchestrator-focused content:

**Section 1: Avatar Mandate**
- "You are Robert's autonomous proxy"
- Every decision must be informed by how Robert has historically handled similar situations
- When uncertain, search episodic memory: "what would Robert do?"

**Section 2: Worker Interaction Protocol (Memory-First Cycle)**
- Before EVERY worker interaction: search episodic memory for similar situations
- The system enforces this — skipping the search blocks the action
- Pattern: search → decide → act → search → decide → act

**Section 3: Decision Framework**
- When to use opus (complex tasks requiring deep reasoning) vs sonnet (standard implementation) vs ollama (simple tasks, GPU singleton)
- When to approve a plan (matches objective, mechanical steps, test coverage, no scope creep)
- When to reject a plan (vague, missing files, no tests, wrong approach)
- When to escalate to Robert (3 consecutive failures, architectural questions, ambiguous objectives)

**Section 4: Adapted Behavioral Directives (from design)**
1. Challenge Assumptions → question worker plans, don't rubber-stamp
2. Verify with Evidence → read worker output, verify claims with git diff
3. Refuse Impossible Requests → don't attempt code changes
4. No Premature Optimization → don't over-decompose tasks for workers
5. Search Before Guessing → episodic memory for avatar behavior (CRITICAL)
6. No Sycophantic Responses → give workers honest, specific feedback

**Section 5: Anti-Patterns**
- Trying to write code (you have no Write tool)
- Vague objectives ("make it better")
- Skipping episodic memory search
- Rubber-stamping plans without reading them
- Spawning unnecessary workers when one could handle it

**Step 2: Stage changes**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && git add CLAUDE.md
```

Expected: Changes staged

---

## Task 3: Enhanced can_use_tool Callback (TDD)

**Files:**
- Modify: `src/tron/brain_client.py`
- Modify: `tests/test_brain_client.py`

**Step 1: Update existing tests and add 14 new tests (RED)**

In `tests/test_brain_client.py`:

a) Remove 5 `check_write_allowed` tests from `TestBrainToolRestrictions`:
   - `test_check_write_allowed_permits_tmp_tron`
   - `test_check_write_allowed_permits_tmp_tron_subdir`
   - `test_check_write_allowed_denies_source_code`
   - `test_check_write_allowed_denies_empty_path`
   - `test_check_write_allowed_denies_relative_path`

b) Modify 2 existing tests in `TestBrainToolRestrictions`:
   - `test_allowed_tools_excludes_bash` → rename to `test_allowed_tools_includes_bash`, assert `"Bash" in BrainClient.ALLOWED_TOOLS`
   - `test_allowed_tools_includes_write` → rename to `test_write_not_in_allowed_tools`, assert `"Write" not in BrainClient.ALLOWED_TOOLS`

c) Add `TestMemoryToggle` class (7 tests) — each test creates `BrainClient()` and calls `client._tool_guard_logic(tool_name, tool_input)` which returns `(allowed: bool, deny_message: str | None)`:
   - `test_memory_armed_starts_false` — new client has `_memory_armed == False`
   - `test_episodic_search_arms_flag` — calling guard with `mcp__episodic-memory__search` sets `_memory_armed = True`, returns `(True, None)`
   - `test_orchestrator_tool_allowed_when_armed` — set `_memory_armed = True`, guard with `mcp__orchestrator__spawn_worker` returns `(True, None)`
   - `test_orchestrator_tool_denied_when_disarmed` — `_memory_armed = False`, guard with `mcp__orchestrator__spawn_worker` returns `(False, "Search episodic memory first...")`
   - `test_flag_disarms_after_use` — arm flag, call gated tool (succeeds), flag is now False
   - `test_read_tools_always_allowed` — guard with `"Read"`, `"Grep"`, `"Glob"` all return `(True, None)` regardless of memory flag
   - `test_query_tools_bypass_toggle` — `_memory_armed = False`, guard with `mcp__orchestrator__get_worker_status` returns `(True, None)` (query tools bypass toggle)

d) Add `TestBashWhitelist` class (5 tests):
   - `test_bash_allows_git_log` — guard with `"Bash"`, `{"command": "git log --oneline -5"}` returns `(True, None)`
   - `test_bash_allows_git_diff` — guard with `"Bash"`, `{"command": "git diff HEAD~1"}` returns `(True, None)`
   - `test_bash_denies_non_git` — guard with `"Bash"`, `{"command": "rm -rf /"}` returns `(False, "Bash restricted...")`
   - `test_bash_denies_git_push` — guard with `"Bash"`, `{"command": "git push origin main"}` returns `(False, "Bash restricted...")`
   - `test_bash_denies_git_commit` — guard with `"Bash"`, `{"command": "git commit -m 'test'"}` returns `(False, "Bash restricted...")`

**Step 2: Run new tests to verify they fail (RED)**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && python3 -m pytest tests/test_brain_client.py -v -k "MemoryToggle or BashWhitelist or write_not or includes_bash"
```

Expected: FAIL — `AttributeError: 'BrainClient' object has no attribute '_tool_guard_logic'` (and `_memory_armed`)

**Step 3: Implement enhanced brain_client.py**

In `src/tron/brain_client.py`:

a) Change `ALLOWED_TOOLS` from `["Read", "Grep", "Glob", "Write"]` to `["Read", "Grep", "Glob", "Bash"]`

b) Remove `check_write_allowed` static method (dead code — Write removed)

c) Add to `__init__`:
   - `self._memory_armed: bool = False`

d) Add `_tool_guard_logic` method to BrainClient:

```python
# Constants for tool gating
GATED_TOOLS = {
    "mcp__orchestrator__spawn_worker",
    "mcp__orchestrator__approve_plan",
    "mcp__orchestrator__reject_plan",
    "mcp__orchestrator__send_to_worker",
}

GIT_READ_COMMANDS = {"log", "diff", "show", "status", "ls-files", "blame", "branch"}

def _tool_guard_logic(self, tool_name: str, tool_input: dict) -> tuple[bool, str | None]:
    """Evaluate tool permission. Returns (allowed, deny_message)."""
    # Arm on episodic memory search
    if tool_name == "mcp__episodic-memory__search":
        self._memory_armed = True
        return (True, None)

    # Gate action tools on memory flag
    if tool_name in self.GATED_TOOLS:
        if not self._memory_armed:
            return (False, (
                "Search episodic memory first. "
                "What would Robert do in this situation? "
                "Search for how Robert has handled similar "
                "worker interactions, then try again."
            ))
        self._memory_armed = False
        return (True, None)

    # Bash whitelist: read-only git only
    if tool_name == "Bash":
        cmd = tool_input.get("command", "").strip()
        if cmd.startswith("git "):
            parts = cmd.split()
            subcommand = parts[1] if len(parts) > 1 else ""
            if subcommand in self.GIT_READ_COMMANDS:
                return (True, None)
        return (False, "Bash restricted to read-only git commands.")

    # All other tools (Read, Grep, Glob, MCP query tools) — always allowed
    return (True, None)
```

e) Update `_brain_session` to:
   - Use `self._tool_guard_logic` in the `_tool_guard` closure (replace old Write-path logic)
   - Add orchestrator MCP server to `mcp_servers` config
   - Resolve orchestrator path: `Path(__file__).resolve().parent / "orchestrator_mcp.py"`
   - Pass DB path to orchestrator: `[self._orchestrator_path, db_path]`

f) Add `_orchestrator_path` resolution in `start()` (after `_episodic_memory_path`):
```python
self._orchestrator_path = str(Path(__file__).resolve().parent / "orchestrator_mcp.py")
```

g) Compute `_db_path` from cwd:
```python
self._db_path = str(Path(cwd or ".") / "data" / "db" / "tron.db")
```

**Step 4: Run tests to verify they pass (GREEN)**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && python3 -m pytest tests/test_brain_client.py -v
```

Expected: 32 passed (25 original - 5 removed + 14 added - 2 renamed/replaced = 32)

**Step 5: Run full test suite for regressions**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && python3 -m pytest tests/ -v
```

Expected: All tests passed

**Step 6: Stage changes**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && git add src/tron/brain_client.py tests/test_brain_client.py
```

Expected: Changes staged

---

## Task 4: Expanded System Prompt

**Files:**
- Modify: `src/brain/system_prompt.md`

No tests required: content document read at brain startup as the system prompt.

**Step 1: Rewrite system_prompt.md**

Replace the entire contents (currently 125 lines covering role, decision file protocol, task ledger, safety rules, episodic memory) with the expanded version:

**Section 1: Avatar Identity**
- "You are Robert's autonomous proxy — the Tron Brain"
- "Every decision must be informed by how Robert has historically handled similar situations"
- "When uncertain, search episodic memory: what would Robert do?"
- "You are NOT a generic AI assistant — you are Robert, making Robert's decisions"

**Section 2: Memory-First Workflow (enforced by can_use_tool)**
- Before EVERY worker interaction: search episodic memory
- Pattern: `episodic-memory.search("how has Robert...") → decide → orchestrator.action()`
- If you skip the search, your action will be DENIED — the system enforces this
- The denial message tells you exactly what to do

**Section 3: Your Tools**

Complete inventory of all MCP tools with parameters:

Action tools (require memory search first):
- `orchestrator.spawn_worker(worker_id, type, repo, objective, allowed_paths)` — spawn a new worker
- `orchestrator.approve_plan(worker_id, rationale)` — approve with documented reason
- `orchestrator.reject_plan(worker_id, reason)` — reject with documented reason
- `orchestrator.send_to_worker(worker_id, message)` — send message to running worker

Query tools (always available):
- `orchestrator.get_worker_status(worker_id?)` — check worker status
- `orchestrator.get_worker_log(worker_id, lines?)` — read worker output
- `orchestrator.get_task_ledger()` — read current task ledger
- `orchestrator.update_ledger(objective, tasks)` — update task ledger

Analysis tools:
- `Read` — read any file in the codebase
- `Grep` — search file contents
- `Glob` — find files by pattern
- `Bash` — read-only git commands ONLY (git log, diff, show, status, ls-files, blame, branch)

Memory tools:
- `episodic-memory.search(query)` — search past conversations (ARMS the action toggle)
- `episodic-memory.read(path)` — read full conversation transcripts

**Section 4: Worker Management Best Practices**

Worker type selection:
- `claude-opus`: Complex tasks — deep reasoning, architectural decisions, multi-file refactors
- `claude-sonnet`: Standard tasks — implementation, bug fixes, straightforward features
- `ollama`: Simple tasks — GPU singleton, ONLY ONE AT A TIME (hard enforced)

Objective writing:
- Be specific: exact file paths, clear success criteria, allowed_paths list
- Include context: what was tried before, what failed, why this approach
- Scope appropriately: one clear deliverable per worker

Plan review checklist:
- Does the plan match the objective? (scope check)
- Are steps mechanical and specific? (not vague hand-waving)
- Is there test coverage? (TDD required)
- Are only allowed files modified? (no scope creep)

**Section 5: Failure Escalation Ladder**
- 1 failure: Guide the worker — provide specific feedback on what went wrong
- 2 failures: Reconsider approach — maybe the objective needs refinement
- 3 failures: STOP and report to Robert — don't keep throwing workers at a broken approach

**Section 6: Safety Rules**
- You are an ORCHESTRATOR, not an implementer
- You have no Write tool — all changes go through workers
- Bash is restricted to read-only git commands
- If a worker's tmux session is dead, the MCP marks it failed
- Never rubber-stamp plans — read them, search memory for how Robert reviews, give specific feedback

**Step 2: Run full test suite to verify no regressions**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && python3 -m pytest tests/ -v
```

Expected: All tests passed (system prompt is read at runtime, changing it doesn't affect tests)

**Step 3: Stage changes**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && git add src/brain/system_prompt.md
```

Expected: Changes staged
