# Opus Grader Enforcement Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use robertpowers:executing-plans to implement this plan task-by-task.

**Goal:** Add an LLM grader that gates every `spawn_worker` and `kill_worker` call against Robert's avatar principles, requiring explicit grader approval before execution.

**Architecture:** Two new MCP tools (`grade_spawn`, `grade_kill`) call the Anthropic API with a specialized avatar skill prompt and store one-time-use approvals on `OrchestratorTools._grader_state`. Existing `spawn_worker` and `kill_worker` check for a valid, unexpired approval before proceeding.

**Tech Stack:** Python (synchronous), `claude` CLI via subprocess (Claude Code Max auth), `hashlib` (stdlib), FastMCP

---

## Task 1: Create src/brain/avatar_skill.md

**Files:**
- Create: `src/brain/avatar_skill.md`

No tests required: pure documentation file with no executable code.

**Step 1: Write avatar_skill.md**

Create `src/brain/avatar_skill.md` with this exact content:

```markdown
# Robert's Avatar Decision Skill

## 6-Point Decision Checklist

Before every spawn or kill decision, answer each question honestly:

1. Am I softening a failure or fixing a cause?
2. Am I protecting the plan or protecting the code?
3. Am I trusting a report or verifying a deliverable?
4. Am I adding scaffolding or building?
5. Did I check before I assumed?
6. Am I applying what I know or just citing it?

## Robert's Three Laws of Testing

1. **Hard failures only** — No silent passes, no skip/pending, no flaky assertions
2. **Leaf→trunk test order** — Unit tests before integration tests
3. **No mocks** — Test real behavior, not mocked interfaces
```

**Step 2: Stage changes**

```bash
git add src/brain/avatar_skill.md
```

Expected: file staged, no errors.

---

## Task 2: Add grader infrastructure to orchestrator_mcp.py

**Files:**
- Modify: `src/tron/orchestrator_mcp.py`

No tests required: tests deferred per design doc.

**Step 1: Add GRADER_APPROVAL_TTL constant**

After line 29 (the closing `}` of `WORKER_COMMANDS`), insert:

```python
GRADER_APPROVAL_TTL = 300  # 5 minutes
```

Exact insertion — after this existing block:
```python
WORKER_COMMANDS = {
    "claude-opus": "claude --model opus --dangerously-skip-permissions",
    "claude-sonnet": "claude --model sonnet --dangerously-skip-permissions",
}
```

Becomes:
```python
WORKER_COMMANDS = {
    "claude-opus": "claude --model opus --dangerously-skip-permissions",
    "claude-sonnet": "claude --model sonnet --dangerously-skip-permissions",
}

GRADER_APPROVAL_TTL = 300  # 5 minutes
```

**Step 2: Add _load_avatar_skill() and _call_grader() functions**

Insert both functions after `GRADER_APPROVAL_TTL` and before the `class OrchestratorTools:` line.

```python
def _load_avatar_skill() -> str:
    """Load the avatar decision skill from src/brain/avatar_skill.md.

    Returns file contents or a conservative fallback if the file is missing.
    """
    skill_path = Path(__file__).parents[1] / "brain" / "avatar_skill.md"
    try:
        return skill_path.read_text()
    except FileNotFoundError:
        logger.warning(f"Avatar skill file not found at {skill_path} — using fallback")
        return (
            "You are evaluating decisions against Robert's principles. "
            "Be conservative: only approve well-specified, clearly scoped work. "
            "Reject vague objectives, unverified completion claims, and scaffolding thinking."
        )


def _call_grader(system_prompt: str, user_prompt: str) -> dict:
    """Call the Claude grader API synchronously.

    Returns {"grade": str, "approved": bool, "feedback": str}.
    Falls back to grade F on any error or JSON parse failure.
    """
    import anthropic  # lazy import

    raw_text = ""
    try:
        client = anthropic.Anthropic()
        response = client.messages.create(
            model="claude-sonnet-4-20250514",
            max_tokens=512,
            system=system_prompt,
            messages=[{"role": "user", "content": user_prompt}],
        )
        raw_text = response.content[0].text.strip()
        text = raw_text
        if text.startswith("```"):
            text = "\n".join(text.split("\n")[1:])
        if text.endswith("```"):
            text = "\n".join(text.split("\n")[:-1])
        result = json.loads(text)
        return {
            "grade": result.get("grade", "F"),
            "approved": result.get("approved", False),
            "feedback": result.get("feedback", ""),
        }
    except json.JSONDecodeError as e:
        logger.warning(f"Grader JSON parse failure: {e}. Raw: {raw_text}")
        return {"grade": "F", "approved": False, "feedback": f"JSON parse failure: {e}. Raw: {raw_text}"}
    except Exception as e:
        logger.warning(f"Grader API call failed: {e}")
        return {"grade": "F", "approved": False, "feedback": f"API error: {e}"}
```

**Step 3: Add _grader_state to OrchestratorTools.__init__**

Current `__init__` (lines 39-42):
```python
    def __init__(self, registry, tmux, ledger_path: str):
        self.registry = registry
        self.tmux = tmux
        self.ledger_path = ledger_path
```

Replace with:
```python
    def __init__(self, registry, tmux, ledger_path: str):
        self.registry = registry
        self.tmux = tmux
        self.ledger_path = ledger_path
        self._grader_state = {
            "spawn_approval": None,    # {objective_hash, grade, approved, timestamp, feedback}
            "kill_approvals": {},       # {worker_id: {grade, approved, timestamp, feedback}}
        }
```

**Step 4: Stage changes**

```bash
git add src/tron/orchestrator_mcp.py
```

Expected: changes staged.

---

## Task 3: Add grade_spawn() and grade_kill() methods

**Files:**
- Modify: `src/tron/orchestrator_mcp.py`

No tests required: tests deferred per design doc.

**Step 1: Add grade_spawn() method to OrchestratorTools**

Insert after the `_wait_for_pm_activation` method (after line 148, before `def spawn_worker`). Add:

```python
    def grade_spawn(self, objective: str, worker_type: str, worker_id: str, repo: str) -> str:
        """Grade a spawn decision against Robert's avatar principles.

        Stores result in self._grader_state["spawn_approval"]. Returns JSON string.
        Only A or B grades set approved=True.
        """
        import hashlib

        avatar_skill = _load_avatar_skill()

        system_prompt = f"""{avatar_skill}

You are grading a spawn_worker decision. Respond with valid JSON only — no markdown, no explanation:
{{"grade": "A|B|C|D|F", "approved": true|false, "feedback": "specific feedback"}}

Grading criteria:
- A: Specific objective (file paths, success criteria, constraints), correct worker type. approved=true
- B: Minor issues but fundamentally sound. approved=true
- C: Missing constraints, weak objective, vague success criteria. approved=false
- D: Significant problems — wrong approach, scaffolding thinking. approved=false
- F: Fundamentally wrong — violates Robert's principles. approved=false"""

        user_prompt = f"""Evaluate this spawn decision:

worker_id: {worker_id}
worker_type: {worker_type}
repo: {repo}
objective: {objective}

Does this objective meet Robert's standards? Is the worker type appropriate?"""

        result = _call_grader(system_prompt, user_prompt)

        objective_hash = hashlib.md5(objective.encode()).hexdigest()
        self._grader_state["spawn_approval"] = {
            "objective_hash": objective_hash,
            "grade": result["grade"],
            "approved": result["approved"],
            "timestamp": time.time(),
            "feedback": result["feedback"],
        }

        return json.dumps(result)

```

**Step 2: Add grade_kill() method to OrchestratorTools**

Insert immediately after `grade_spawn`, still before `spawn_worker`:

```python
    def grade_kill(self, worker_id: str, original_objective: str, evidence: str) -> str:
        """Grade a kill decision — verify work completion before releasing worker.

        Stores result in self._grader_state["kill_approvals"][worker_id]. Returns JSON string.
        Only A or B grades set approved=True.
        """
        avatar_skill = _load_avatar_skill()

        system_prompt = f"""{avatar_skill}

You are grading a kill_worker decision. Respond with valid JSON only — no markdown, no explanation:
{{"grade": "A|B|C|D|F", "approved": true|false, "feedback": "specific feedback"}}

Grading criteria:
- A: All success criteria verified with concrete evidence (diffs, timestamps, test results). approved=true
- B: Most criteria verified, minor items can be deferred. approved=true
- C: Some criteria unverified — trusted self-assessment instead of checking. approved=false
- D: Worker claimed done but evidence shows incomplete. approved=false
- F: Work clearly not done. approved=false"""

        user_prompt = f"""Evaluate this kill_worker decision:

worker_id: {worker_id}
original_objective: {original_objective}
evidence provided: {evidence}

Has the worker genuinely completed its objective based on the evidence?"""

        result = _call_grader(system_prompt, user_prompt)

        self._grader_state["kill_approvals"][worker_id] = {
            "grade": result["grade"],
            "approved": result["approved"],
            "timestamp": time.time(),
            "feedback": result["feedback"],
        }

        return json.dumps(result)

```

**Step 3: Stage changes**

```bash
git add src/tron/orchestrator_mcp.py
```

Expected: changes staged.

---

## Task 4: Add enforcement gates to spawn_worker() and kill_worker()

**Files:**
- Modify: `src/tron/orchestrator_mcp.py`

No tests required: tests deferred per design doc.

**Step 1: Add enforcement gate at top of spawn_worker()**

The current `spawn_worker` method begins:
```python
    def spawn_worker(
        self,
        worker_id: str,
        worker_type: str,
        repo: str,
        objective: str,
        allowed_paths: list[str] | None = None,
        model_name: str = "",
        pm_timeout: int = 300,
        pm_max_retries: int = 3,
    ) -> str | dict:
        """Spawn a new worker with the given objective."""
        # Handle ollama dynamic command construction
        if worker_type == "ollama":
```

Replace the docstring + first comment line with the enforcement gate. The new body starts:

```python
    def spawn_worker(
        self,
        worker_id: str,
        worker_type: str,
        repo: str,
        objective: str,
        allowed_paths: list[str] | None = None,
        model_name: str = "",
        pm_timeout: int = 300,
        pm_max_retries: int = 3,
    ) -> str | dict:
        """Spawn a new worker with the given objective."""
        import hashlib

        # Grader enforcement gate
        approval = self._grader_state["spawn_approval"]
        if not approval:
            return {
                "error": "Spawn requires grader approval. Call grade_spawn first.",
                "action": "call grade_spawn",
            }
        if not approval["approved"]:
            return {
                "error": f"Spawn not approved by grader (grade {approval['grade']}). {approval['feedback']}",
                "action": "revise objective and call grade_spawn again",
            }
        if time.time() - approval["timestamp"] > GRADER_APPROVAL_TTL:
            self._grader_state["spawn_approval"] = None
            return {
                "error": "Grader approval expired (5 min TTL). Call grade_spawn again.",
                "action": "call grade_spawn",
            }
        objective_hash = hashlib.md5(objective.encode()).hexdigest()
        if approval["objective_hash"] != objective_hash:
            return {
                "error": "Grader approval was for a different objective. Call grade_spawn with the current objective.",
                "action": "call grade_spawn",
            }
        # Consume approval (one-time use)
        self._grader_state["spawn_approval"] = None

        # Handle ollama dynamic command construction
        if worker_type == "ollama":
```

**Step 2: Add enforcement gate and update return type of kill_worker()**

Current `kill_worker` method:
```python
    def kill_worker(self, worker_id: str) -> str:
        """Kill a worker's tmux session and mark it completed."""
        session_name = f"tron-{worker_id}"
        self.tmux.kill_session(session_name)
        self.registry.update_worker_status(worker_id, "completed")
        self.registry.log_event("worker_finished", worker_id=worker_id)
        return f"Worker {worker_id} killed and marked completed."
```

Replace with:
```python
    def kill_worker(self, worker_id: str) -> str | dict:
        """Kill a worker's tmux session and mark it completed."""
        # Grader enforcement gate
        approval = self._grader_state["kill_approvals"].get(worker_id)
        if not approval:
            return {
                "error": f"Kill requires grader approval for '{worker_id}'. Call grade_kill first.",
                "action": "call grade_kill",
            }
        if not approval["approved"]:
            return {
                "error": f"Kill not approved by grader (grade {approval['grade']}). {approval['feedback']}",
                "action": "verify work completion and call grade_kill again",
            }
        if time.time() - approval["timestamp"] > GRADER_APPROVAL_TTL:
            del self._grader_state["kill_approvals"][worker_id]
            return {
                "error": f"Grader approval for '{worker_id}' expired (5 min TTL). Call grade_kill again.",
                "action": "call grade_kill",
            }
        # Consume approval (one-time use)
        del self._grader_state["kill_approvals"][worker_id]

        session_name = f"tron-{worker_id}"
        self.tmux.kill_session(session_name)
        self.registry.update_worker_status(worker_id, "completed")
        self.registry.log_event("worker_finished", worker_id=worker_id)
        return f"Worker {worker_id} killed and marked completed."
```

**Step 3: Stage changes**

```bash
git add src/tron/orchestrator_mcp.py
```

Expected: changes staged.

---

## Task 5: Add MCP wrapper tools in _create_mcp_server()

**Files:**
- Modify: `src/tron/orchestrator_mcp.py`

No tests required: tests deferred per design doc.

**Step 1: Update kill_worker MCP wrapper to handle dict results**

Current `kill_worker` MCP wrapper (inside `_create_mcp_server`):
```python
    @mcp.tool()
    def kill_worker(worker_id: str) -> str:
        """Kill a worker's tmux session and mark it completed. Use after reviewing worker log."""
        return tools.kill_worker(worker_id)
```

Replace with:
```python
    @mcp.tool()
    def kill_worker(worker_id: str) -> str:
        """Kill a worker's tmux session and mark it completed. Use after reviewing worker log."""
        result = tools.kill_worker(worker_id)
        if isinstance(result, dict):
            return json.dumps(result)
        return result
```

**Step 2: Add grade_spawn and grade_kill MCP wrappers**

Insert after the updated `kill_worker` wrapper and before `return mcp`:

```python
    @mcp.tool()
    def grade_spawn(objective: str, worker_type: str, worker_id: str, repo: str) -> str:
        """Grade a spawn decision against Robert's avatar principles before executing."""
        return tools.grade_spawn(objective, worker_type, worker_id, repo)

    @mcp.tool()
    def grade_kill(worker_id: str, original_objective: str, evidence: str) -> str:
        """Grade a kill decision — verify work completion before releasing worker."""
        return tools.grade_kill(worker_id, original_objective, evidence)
```

**Step 3: Stage changes**

```bash
git add src/tron/orchestrator_mcp.py
```

Expected: changes staged.

---

## Task 6: Update src/brain/system_prompt.md

**Files:**
- Modify: `src/brain/system_prompt.md`

No tests required: pure documentation.

**Step 1: Add grade_spawn and grade_kill to Action Tools section**

In Section 3 "Your Tools", under "Action Tools", after the `send_to_worker` table and before the "### Query Tools" heading, insert:

```markdown
**`grade_spawn`** — Grade a spawn decision against Robert's avatar principles
| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `objective` | string | yes | The objective you plan to give the worker |
| `worker_type` | string | yes | The worker type you plan to use |
| `worker_id` | string | yes | The worker ID you plan to assign |
| `repo` | string | yes | The repo path for the worker |

**`grade_kill`** — Grade a kill decision before releasing a worker
| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `worker_id` | string | yes | The worker to kill |
| `original_objective` | string | yes | The objective the worker was given |
| `evidence` | string | yes | Concrete evidence of completion (git diff output, test results, etc.) |

```

**Step 2: Add safety rule 9 to Section 6**

Current end of Section 6 (line 208):
```markdown
8. **Escalate when stuck.** 3 failures → stop and report. Ambiguous objectives → ask Robert. Architectural questions → ask Robert.
```

Add after it:
```markdown
9. **Grader approval required.** Every spawn requires `grade_spawn` approval. Every kill requires `grade_kill` approval. No exceptions.
```

**Step 3: Stage changes**

```bash
git add src/brain/system_prompt.md
```

Expected: changes staged.
