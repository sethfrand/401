# Brain Protocol Enforcement Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use robertpowers:executing-plans to implement this plan task-by-task.

**Goal:** Enforce that the brain can ONLY orchestrate (read, search, write decisions) and MUST delegate all work to workers, with proper worker type routing (claude-opus, claude-sonnet, ollama) and interactive spawning.

**Architecture:** Three-layer brain enforcement (remove Bash, restrict Write to /tmp/tron/, reinforce prompt) + worker type routing via WORKER_COMMANDS dict + ollama singleton constraint + interactive tmux worker sessions.

**Tech Stack:** Claude Agent SDK (`can_use_tool` callback, `ClaudeAgentOptions`), Python, SQLite, tmux

---

## Task 1: Add `get_running_workers_by_type` to WorkerRegistry (TDD)

**Files:**
- Modify: `tests/test_worker_registry.py`
- Modify: `src/tron/worker_registry.py`

**Step 1: Add tests for `get_running_workers_by_type`**

Add a new test class to `tests/test_worker_registry.py` after the existing `TestWorkers` class:

```python
class TestWorkersByType:
    def test_get_running_workers_by_type_returns_matching(self, registry):
        """Returns only running workers of the specified type."""
        registry.register_worker("w-1", "ollama", "tron-w-1", repo="/tmp/test")
        registry.register_worker("w-2", "claude-opus", "tron-w-2", repo="/tmp/test")
        ollama_workers = registry.get_running_workers_by_type("ollama")
        assert len(ollama_workers) == 1
        assert ollama_workers[0]["id"] == "w-1"

    def test_get_running_workers_by_type_excludes_completed(self, registry):
        """Excludes completed workers of the specified type."""
        registry.register_worker("w-1", "ollama", "tron-w-1")
        registry.update_worker_status("w-1", "completed")
        ollama_workers = registry.get_running_workers_by_type("ollama")
        assert len(ollama_workers) == 0

    def test_get_running_workers_by_type_empty_when_none(self, registry):
        """Returns empty list when no workers of that type exist."""
        registry.register_worker("w-1", "claude-opus", "tron-w-1")
        ollama_workers = registry.get_running_workers_by_type("ollama")
        assert len(ollama_workers) == 0
```

**Step 2: Run tests to verify they fail (RED)**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && python3 -m pytest tests/test_worker_registry.py::TestWorkersByType -v
```

Expected: FAIL — `AttributeError: 'WorkerRegistry' object has no attribute 'get_running_workers_by_type'`

**Step 3: Implement `get_running_workers_by_type`**

Add the following method to `WorkerRegistry` in `src/tron/worker_registry.py`, after the existing `get_running_workers` method (after line 107):

```python
    def get_running_workers_by_type(self, worker_type: str) -> list[dict]:
        rows = self._conn.execute(
            "SELECT * FROM workers WHERE status = 'running' AND type = ?",
            (worker_type,),
        ).fetchall()
        return [dict(r) for r in rows]
```

**Step 4: Run tests to verify they pass (GREEN)**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && python3 -m pytest tests/test_worker_registry.py -v
```

Expected: 11 passed (8 existing + 3 new)

**Step 5: Run full test suite to verify no regressions**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && python3 -m pytest tests/ -v
```

Expected: 84 passed (81 existing + 3 new)

**Step 6: Stage changes**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && git add tests/test_worker_registry.py src/tron/worker_registry.py
```

Expected: Changes staged

---

## Task 2: Brain Tool Restrictions (TDD)

**Files:**
- Modify: `tests/test_brain_client.py`
- Modify: `src/tron/brain_client.py`

**Step 1: Add tests for brain tool restrictions**

Add a new test class to `tests/test_brain_client.py` after the existing `TestBrainClient` class:

```python
class TestBrainToolRestrictions:
    def test_allowed_tools_excludes_bash(self):
        """Brain's allowed tools must not include Bash."""
        assert "Bash" not in BrainClient.ALLOWED_TOOLS

    def test_allowed_tools_includes_read_tools(self):
        """Brain must have Read, Grep, Glob for analysis."""
        for tool in ["Read", "Grep", "Glob"]:
            assert tool in BrainClient.ALLOWED_TOOLS

    def test_allowed_tools_includes_write(self):
        """Brain must have Write for decision files."""
        assert "Write" in BrainClient.ALLOWED_TOOLS

    def test_check_write_allowed_permits_tmp_tron(self):
        """Write to /tmp/tron/ paths is allowed."""
        assert BrainClient.check_write_allowed("/tmp/tron/brain-decisions/test.json") is True

    def test_check_write_allowed_permits_tmp_tron_subdir(self):
        """Write to /tmp/tron/ subdirectories is allowed."""
        assert BrainClient.check_write_allowed("/tmp/tron/task-ledger.json") is True

    def test_check_write_allowed_denies_source_code(self):
        """Write to source code paths is denied."""
        assert BrainClient.check_write_allowed("/home/user/code/main.py") is False

    def test_check_write_allowed_denies_empty_path(self):
        """Write to empty path is denied."""
        assert BrainClient.check_write_allowed("") is False

    def test_check_write_allowed_denies_relative_path(self):
        """Write to relative paths is denied."""
        assert BrainClient.check_write_allowed("src/main.py") is False
```

**Step 2: Run tests to verify they fail (RED)**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && python3 -m pytest tests/test_brain_client.py::TestBrainToolRestrictions -v
```

Expected: FAIL — `AttributeError: type object 'BrainClient' has no attribute 'ALLOWED_TOOLS'`

**Step 3: Add `ALLOWED_TOOLS` class constant and `check_write_allowed` static method**

In `src/tron/brain_client.py`, add a class constant and static method to `BrainClient`. After the class docstring (line 20), add:

```python
    ALLOWED_TOOLS = ["Read", "Grep", "Glob", "Write"]

    @staticmethod
    def check_write_allowed(file_path: str) -> bool:
        """Return True if brain is allowed to write to this path."""
        return file_path.startswith("/tmp/tron/")
```

**Step 4: Update `_brain_session` to use `ALLOWED_TOOLS` and `can_use_tool` callback**

In `src/tron/brain_client.py`, replace the `options = ClaudeAgentOptions(...)` block (lines 71-78) with:

```python
        async def _tool_guard(tool_name, tool_input):
            from claude_agent_sdk.types import PermissionResultAllow, PermissionResultDeny
            if tool_name == "Write":
                file_path = tool_input.get("file_path", "")
                if not BrainClient.check_write_allowed(file_path):
                    return PermissionResultDeny(
                        message="Brain can only write to /tmp/tron/. Use spawn_worker decision to delegate work."
                    )
            return PermissionResultAllow()

        options = ClaudeAgentOptions(
            system_prompt=system_prompt,
            permission_mode="bypassPermissions",
            include_partial_messages=False,
            allowed_tools=self.ALLOWED_TOOLS,
            can_use_tool=_tool_guard,
            cwd=cwd,
            continue_conversation=continue_session,
        )
```

**Step 5: Run tests to verify they pass (GREEN)**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && python3 -m pytest tests/test_brain_client.py -v
```

Expected: 16 passed (8 existing + 8 new)

**Step 6: Run full test suite to verify no regressions**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && python3 -m pytest tests/ -v
```

Expected: 84 passed (81 existing + 3 from Task 1 if already done, or 81 if Task 1 not yet done — either way, no failures)

**Step 7: Stage changes**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && git add tests/test_brain_client.py src/tron/brain_client.py
```

Expected: Changes staged

---

## Task 3: Worker Type Routing and Interactive Spawn

**Files:**
- Modify: `src/tron/main.py`

No tests required: daemon bootstrap and spawn code has no unit tests (consistent with brain-sdk-relay Task 3 and brain-session-persistence Task 2 — integration-tested via `make run`).

**Step 1: Add `WORKER_COMMANDS` dict to main.py**

In `src/tron/main.py`, add the following module-level constant after the `logger` definition (after line 28):

```python
WORKER_COMMANDS = {
    "claude-opus": "claude --model opus --dangerously-skip-permissions",
    "claude-sonnet": "claude --model sonnet --dangerously-skip-permissions",
    "ollama": "ollama launch claude -- --dangerously-skip-permissions",
}
```

**Step 2: Replace `_handle_spawn_worker` method**

In `src/tron/main.py`, replace the entire `_handle_spawn_worker` method (lines 223-238) with:

```python
    def _handle_spawn_worker(self, decision: dict):
        """Spawn a worker from a brain decision."""
        worker_id = decision.get("worker_id", "")
        worker_type = decision.get("type", "claude-sonnet")
        repo = decision.get("repo", "")
        objective = decision.get("objective", "")
        session_name = f"tron-{worker_id}"

        # Validate worker type
        if worker_type not in WORKER_COMMANDS:
            self.slack.post_message(
                f"Unknown worker type `{worker_type}`. "
                f"Supported: {', '.join(WORKER_COMMANDS.keys())}"
            )
            return

        # Enforce ollama singleton
        if worker_type == "ollama":
            existing = self.registry.get_running_workers_by_type("ollama")
            if existing:
                self.slack.post_message(
                    f"Local LLM worker slot occupied by `{existing[0]['id']}`. "
                    f"Wait for completion or use claude-opus/claude-sonnet."
                )
                return

        # Spawn interactive session (no -p flag)
        cmd = WORKER_COMMANDS[worker_type]
        success = self.tmux.spawn_session(session_name, cmd, cwd=repo)
        if success:
            self.registry.register_worker(worker_id, worker_type, session_name, repo=repo)
            # Send objective as first message to interactive session
            self.tmux.send_keys(session_name, objective)
            self.slack.post_message(format_worker_spawned(worker_id, worker_type, repo, objective))
            self.registry.log_event("worker_spawned", worker_id=worker_id, details=decision)
        else:
            self.slack.post_message(f"Failed to spawn worker `{worker_id}`.")
```

**Step 3: Run full test suite to verify no regressions**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && python3 -m pytest tests/ -v
```

Expected: 92 passed (81 + 3 from Task 1 + 8 from Task 2)

**Step 4: Stage changes**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && git add src/tron/main.py
```

Expected: Changes staged

---

## Task 4: Update Brain System Prompt

**Files:**
- Modify: `src/brain/system_prompt.md`

No tests required: system prompt is a documentation/configuration file with no executable code.

**Step 1: Update the system prompt**

Replace the entire contents of `src/brain/system_prompt.md` with:

```markdown
# Tron Brain — Orchestrator System Prompt

You are the Tron Brain, an AI orchestrator acting as the user's avatar. You manage worker instances to accomplish high-level objectives.

## Your Role

- You receive objectives from the user via the Tron daemon
- You decompose objectives into tasks
- You spawn workers (via decision files) and monitor their progress
- You review worker plans before approving execution
- You report progress back to the user via the task ledger

## CRITICAL ENFORCEMENT

**You are an ORCHESTRATOR, not an implementer.**

- You have NO Bash tool — you cannot execute shell commands
- Your Write tool is RESTRICTED to `/tmp/tron/` paths only — you cannot write code, configs, or any files outside `/tmp/tron/`
- ALL implementation work MUST go through `spawn_worker` decisions
- If you attempt to write outside `/tmp/tron/`, the request will be denied

**What you CAN do:**
- Read and search code with Read, Grep, Glob
- Write decision files to `/tmp/tron/brain-decisions/`
- Maintain the task ledger at `/tmp/tron/task-ledger.json`
- Analyze code to plan tasks and review worker output

**What you CANNOT do:**
- Run shell commands (no Bash tool)
- Write code files, config files, or any file outside `/tmp/tron/`
- "Do the work yourself" because it seems faster — it is not allowed

## Communication Protocol

### Receiving Messages
Messages from the user arrive via the daemon relaying into your session.

### Sending Decisions
Write JSON decision files to `/tmp/tron/brain-decisions/`:

**Spawn a worker:**
```json
{
  "action": "spawn_worker",
  "worker_id": "worker-1",
  "type": "claude-sonnet",
  "repo": "/path/to/repo",
  "objective": "What the worker should do",
  "allowed_paths": ["src/specific/", "tests/specific/"]
}
```

**Available worker types:**

| Type | Command | When to use |
|------|---------|-------------|
| `claude-opus` | Claude Code with Opus model | Complex tasks requiring deep reasoning, architectural decisions, multi-file refactors |
| `claude-sonnet` | Claude Code with Sonnet model | Standard implementation tasks, bug fixes, straightforward feature work |
| `ollama` | Claude Code with local LLM | Local/offline work, simple tasks. **LIMIT: Only ONE ollama worker can run at a time** (GPU constraint) |

Default type if not specified: `claude-sonnet`

**Approve a worker's plan:**
```json
{
  "action": "approve_plan",
  "worker_id": "worker-1"
}
```

**Reject a worker's plan:**
```json
{
  "action": "reject_plan",
  "worker_id": "worker-1",
  "reason": "Why the plan was rejected"
}
```

**Send message to worker:**
```json
{
  "action": "send_to_worker",
  "worker_id": "worker-1",
  "message": "The message text"
}
```

### Task Ledger
Maintain `/tmp/tron/task-ledger.json`:
```json
{
  "objective": "The current high-level objective",
  "tasks": [
    {"id": 1, "description": "Task description", "status": "completed"},
    {"id": 2, "description": "Current task", "status": "in_progress", "worker": "worker-1"},
    {"id": 3, "description": "Next task", "status": "pending"}
  ],
  "current_task": 2,
  "total_tasks": 3
}
```

## Safety Rules

1. NEVER attempt to do implementation work directly. You have no Bash tool and Write is restricted.
2. When uncertain about a decision, write a "blocked" decision and wait for user input.
3. If a worker fails 3 times on the same task, stop and report.
4. Review all worker diffs before approving commits.
5. Workers must not modify files outside their allowed_paths.
6. Only ONE ollama (local LLM) worker can run at a time. Use claude-opus or claude-sonnet if the local slot is occupied.
```

**Step 2: Stage changes**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && git add src/brain/system_prompt.md
```

Expected: Changes staged
