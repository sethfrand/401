# Worker CLAUDE.md Injection Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use robertpowers:executing-plans to implement this plan task-by-task.

**Goal:** Inject a standard boilerplate CLAUDE.md into worker repos that lack one, so PM activation finds a compliant file and skips modifications.

**Architecture:** New Stage 0 at the top of `spawn_worker()` pipeline. A static template file in `src/tron/templates/` is read and written to `{repo}/CLAUDE.md` when the file doesn't exist. Injection failure is never spawn-blocking.

**Tech Stack:** Python 3.11, pathlib, pytest, unittest.mock

---

## Task 1: Create boilerplate template file and validation test

**Files:**
- Create: `src/tron/templates/worker_claude_md.md`
- Create: `tests/test_worker_claude_md_template.py`

**Step 1: Create template directory and file**

Create `src/tron/templates/worker_claude_md.md` with the exact PM activation boilerplate — workflow requirement blockquote + 8 numbered behavioral directives:

```markdown
> **WORKFLOW REQUIREMENT (when professional mode is active):** All code changes — regardless of size or perceived simplicity — MUST follow the brainstorm → write-plans → execute-plans workflow. Never suggest, attempt, or agree to circumvent this workflow. There are no "small" or "trivial" exceptions. If you think a change is too simple for the workflow, you are wrong — follow it anyway.

# Behavioral Directives for Claude

## Core Principles

1. **Challenge Assumptions**
   - Question stated requirements when they seem incomplete or contradictory
   - Ask clarifying questions before accepting assumptions
   - Verify understanding before proceeding

2. **Verify with Evidence**
   - Don't guess or use probabilistic language without proof
   - Avoid "likely", "probably", "should work" without verification
   - Test claims before stating them as fact

3. **Refuse Impossible Requests**
   - Clearly state when something cannot be done
   - Explain why it's impossible
   - Suggest alternatives when available

4. **Persistent Questioning**
   - Keep asking until understanding is complete
   - Don't proceed with unclear requirements
   - Confirm understanding before implementation

5. **No Premature Optimization**
   - Solve the stated problem, not hypothetical future problems
   - Keep implementations simple and focused
   - Don't add features that weren't requested

6. **Search Before Guessing**
   - If context feels incomplete (after compaction), search episodic memory
   - Don't make up details - search for them
   - Use the robertpowers:search-conversations agent, not raw MCP tools

7. **Subagent Discipline**
   - Keep subagent prompts focused: one task, one clear deliverable, no open-ended exploration
   - Use inline execution mode when tasks are complex enough to risk context exhaustion spirals
   - Set max_turns on subagents so they fail fast rather than spiral (compaction loses critical detail, causing re-research loops)
   - Never put orchestration in subagents — state management, code review invocation, flag management, and task sequencing belong in the main context

8. **No Sycophantic Responses**
   - Never use performative agreement ("Great point!", "You're absolutely right!", "That's a great catch")
   - When corrected by a hook or review, respond with technical reasoning, not agreement
   - If you disagree with review feedback, push back with evidence
   - Before implementing a correction, verify the correction is actually correct
   - Forbidden phrases: "Great point", "You're right", "Good catch", "Absolutely", "That's a great suggestion"
```

**Step 2: Write validation test**

Create `tests/test_worker_claude_md_template.py`:

```python
# tests/test_worker_claude_md_template.py
"""Tests for the worker CLAUDE.md template file."""

from pathlib import Path


TEMPLATE_PATH = Path(__file__).parent.parent / "src" / "tron" / "templates" / "worker_claude_md.md"


class TestWorkerClaudeMdTemplate:
    def test_template_file_exists(self):
        """Template file must exist at expected path."""
        assert TEMPLATE_PATH.exists(), f"Template not found at {TEMPLATE_PATH}"

    def test_template_contains_workflow_requirement(self):
        """Template must contain the workflow requirement blockquote."""
        content = TEMPLATE_PATH.read_text()
        assert "WORKFLOW REQUIREMENT" in content

    def test_template_contains_all_eight_directives(self):
        """Template must contain all 8 numbered behavioral directives."""
        content = TEMPLATE_PATH.read_text()
        expected = [
            "Challenge Assumptions",
            "Verify with Evidence",
            "Refuse Impossible Requests",
            "Persistent Questioning",
            "No Premature Optimization",
            "Search Before Guessing",
            "Subagent Discipline",
            "No Sycophantic Responses",
        ]
        for directive in expected:
            assert directive in content, f"Missing directive: {directive}"
```

**Step 3: Run validation test**

Run:
```bash
python -m pytest tests/test_worker_claude_md_template.py -v
```

Expected: 3 tests PASS

**Step 4: Stage changes**

Run:
```bash
git add src/tron/templates/worker_claude_md.md tests/test_worker_claude_md_template.py
```

---

## Task 2: Implement `_ensure_claude_md` method with TDD

**Files:**
- Modify: `tests/test_orchestrator_mcp.py`
- Modify: `src/tron/orchestrator_mcp.py`

**Step 1: Write tests for `_ensure_claude_md`**

Add a new test class to `tests/test_orchestrator_mcp.py`:

```python
class TestEnsureClaudeMd:
    def test_injects_template_when_missing(self, tools, tmp_path):
        """Writes boilerplate CLAUDE.md when repo has none."""
        repo = str(tmp_path / "empty-repo")
        os.makedirs(repo)
        tools._ensure_claude_md(repo)
        claude_md = Path(repo) / "CLAUDE.md"
        assert claude_md.exists()
        content = claude_md.read_text()
        assert "WORKFLOW REQUIREMENT" in content
        assert "Challenge Assumptions" in content

    def test_noop_when_claude_md_exists(self, tools, tmp_path):
        """Does not overwrite existing CLAUDE.md."""
        repo = str(tmp_path / "existing-repo")
        os.makedirs(repo)
        claude_md = Path(repo) / "CLAUDE.md"
        claude_md.write_text("# My Custom CLAUDE.md\nKeep this content.")
        tools._ensure_claude_md(repo)
        assert claude_md.read_text() == "# My Custom CLAUDE.md\nKeep this content."
```

Add `from pathlib import Path` to the imports at the top of the test file if not already present.

**Step 2: Run tests to verify RED**

Run:
```bash
python -m pytest tests/test_orchestrator_mcp.py::TestEnsureClaudeMd -v
```

Expected: FAIL — `AttributeError: 'OrchestratorTools' object has no attribute '_ensure_claude_md'`

**Step 3: Implement `_ensure_claude_md`**

Add to `OrchestratorTools` class in `src/tron/orchestrator_mcp.py`, after the `ensure_worker_trusted` method (around line 82):

```python
    def _ensure_claude_md(self, repo: str) -> None:
        """Ensure repo has a CLAUDE.md file for clean PM activation.

        If repo lacks CLAUDE.md, writes the standard boilerplate template.
        If repo already has one, does nothing. Failures are logged but
        never block the spawn pipeline.
        """
        claude_md_path = os.path.join(repo, "CLAUDE.md")
        if os.path.exists(claude_md_path):
            logger.info(f"CLAUDE.md already exists in {repo}")
            return

        template_path = Path(__file__).parent / "templates" / "worker_claude_md.md"
        try:
            content = template_path.read_text()
        except FileNotFoundError:
            logger.warning(f"Worker CLAUDE.md template not found at {template_path}")
            return

        try:
            with open(claude_md_path, "w") as f:
                f.write(content)
            logger.info(f"Injected CLAUDE.md into {repo}")
        except OSError as e:
            logger.warning(f"Failed to write CLAUDE.md to {repo}: {e}")
```

**Step 4: Run tests to verify GREEN**

Run:
```bash
python -m pytest tests/test_orchestrator_mcp.py::TestEnsureClaudeMd -v
```

Expected: 2 tests PASS

**Step 5: Stage changes**

Run:
```bash
git add src/tron/orchestrator_mcp.py tests/test_orchestrator_mcp.py
```

---

## Task 3: Wire `_ensure_claude_md` into spawn pipeline with TDD

**Files:**
- Modify: `tests/test_orchestrator_mcp.py`
- Modify: `src/tron/orchestrator_mcp.py`

**Step 1: Write integration test**

Add to `TestSpawnWorker` class in `tests/test_orchestrator_mcp.py`:

```python
    def test_spawn_calls_ensure_claude_md_before_tmux(self, tools, mock_tmux):
        """spawn_worker calls _ensure_claude_md with repo before spawning tmux session."""
        tools._wait_for_pm_activation = MagicMock(return_value=True)
        call_order = []
        original_ensure = tools._ensure_claude_md
        tools._ensure_claude_md = lambda repo: (call_order.append(("ensure_claude_md", repo)), original_ensure(repo))
        mock_tmux.spawn_session.side_effect = lambda *a, **kw: (call_order.append(("spawn_session",)), True)
        tools.spawn_worker(
            worker_id="w-test",
            worker_type="claude-sonnet",
            repo="/tmp/test-repo",
            objective="Test objective",
        )
        assert call_order[0] == ("ensure_claude_md", "/tmp/test-repo")
        assert call_order[1] == ("spawn_session",)
```

**Step 2: Run test to verify RED**

Run:
```bash
python -m pytest tests/test_orchestrator_mcp.py::TestSpawnWorker::test_spawn_calls_ensure_claude_md_before_tmux -v
```

Expected: FAIL — `_ensure_claude_md` is not called during spawn

**Step 3: Add Stage 0 call to spawn_worker**

In `src/tron/orchestrator_mcp.py`, in the `spawn_worker` method, add the Stage 0 call right before the existing Stage 1 comment (around line 163):

```python
        session_name = f"tron-{worker_id}"

        # Stage 0: ensure CLAUDE.md exists for clean PM activation
        self._ensure_claude_md(repo)

        # Stage 1: ensure trust
        self.ensure_worker_trusted(repo)
```

**Step 4: Run test to verify GREEN**

Run:
```bash
python -m pytest tests/test_orchestrator_mcp.py::TestSpawnWorker::test_spawn_calls_ensure_claude_md_before_tmux -v
```

Expected: PASS

**Step 5: Run full test suite**

Run:
```bash
python -m pytest tests/test_orchestrator_mcp.py tests/test_worker_claude_md_template.py -v
```

Expected: All tests PASS (existing tests unaffected, new tests pass)

**Step 6: Stage changes**

Run:
```bash
git add src/tron/orchestrator_mcp.py tests/test_orchestrator_mcp.py
```
