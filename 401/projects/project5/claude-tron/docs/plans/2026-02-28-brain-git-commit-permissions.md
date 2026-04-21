# Brain Git Commit Permissions Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use robertpowers:executing-plans to implement this plan task-by-task.

**Goal:** Expand brain's Bash git whitelist to include `git add` and `git commit` (blocking `--amend`), enabling the brain to stage and commit worker changes after review.

**Architecture:** Rename `GIT_READ_COMMANDS` → `GIT_ALLOWED_COMMANDS`, add `"add"` and `"commit"` entries, add `--amend` guard in `_tool_guard_logic`. Update system prompt and CLAUDE.md to reflect the expanded permissions.

**Tech Stack:** Python, pytest

---

## Task 1: Expand Git Whitelist with Amend Guard (TDD)

**Files:**
- Modify: `tests/test_brain_client.py` (TestBashWhitelist class)
- Modify: `src/tron/brain_client.py` (GIT_READ_COMMANDS constant, _tool_guard_logic method)
- Modify: `src/brain/system_prompt.md` (section 3, Bash restricted)
- Modify: `CLAUDE.md` (Anti-Patterns section, reference to Write tool)

**Step 1: Add 3 new tests to TestBashWhitelist in tests/test_brain_client.py**

Add after the existing `test_git_reset_denied` test:

```python
    def test_git_add_allowed(self):
        """git add is allowed — brain can stage files workers missed."""
        client = BrainClient()
        allowed, msg = client._tool_guard_logic(
            "Bash", {"command": "git add src/tron/brain_client.py"}
        )
        assert allowed is True
        assert msg is None

    def test_git_commit_allowed(self):
        """git commit is allowed — brain commits after reviewing diffs."""
        client = BrainClient()
        allowed, msg = client._tool_guard_logic(
            "Bash", {"command": 'git commit -m "Fix authentication bug"'}
        )
        assert allowed is True
        assert msg is None

    def test_git_commit_amend_denied(self):
        """git commit --amend is blocked — prevents rewriting previous commits."""
        client = BrainClient()
        allowed, msg = client._tool_guard_logic(
            "Bash", {"command": "git commit --amend -m 'rewrite history'"}
        )
        assert allowed is False
        assert "amend" in msg.lower()
```

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && python3 -m pytest tests/test_brain_client.py -v -k 'git_add_allowed or git_commit_allowed or git_commit_amend'
```

Expected: FAIL — 3 failures. `test_git_add_allowed` and `test_git_commit_allowed` fail because `"add"` and `"commit"` are not in `GIT_READ_COMMANDS`. `test_git_commit_amend_denied` fails because `"commit"` isn't in the set either (denied for the wrong reason — no amend-specific guard yet).

**Step 2: Implement changes in src/tron/brain_client.py**

(a) Rename `GIT_READ_COMMANDS` to `GIT_ALLOWED_COMMANDS` and update the comment. Add `"add"` and `"commit"` to the set:

Change line 35-36 from:
```python
    # Git subcommands allowed via Bash (read-only operations)
    GIT_READ_COMMANDS = {"log", "diff", "show", "status", "ls-files", "blame", "branch"}
```
To:
```python
    # Git subcommands allowed via Bash (read + staging/commit operations)
    GIT_ALLOWED_COMMANDS = {"log", "diff", "show", "status", "ls-files", "blame", "branch", "add", "commit"}
```

(b) In `_tool_guard_logic`, update the reference from `self.GIT_READ_COMMANDS` to `self.GIT_ALLOWED_COMMANDS` and update the denial message:

Change line 131 from:
```python
            if not cmd.startswith("git "):
                return (False, "Brain can only run git read-only commands via Bash.")
```
To:
```python
            if not cmd.startswith("git "):
                return (False, "Brain can only run allowed git commands via Bash.")
```

Change line 135-136 from:
```python
            if subcommand not in self.GIT_READ_COMMANDS:
                return (False, f"Only read-only git commands allowed: {', '.join(sorted(self.GIT_READ_COMMANDS))}")
```
To:
```python
            if subcommand not in self.GIT_ALLOWED_COMMANDS:
                return (False, f"Only allowed git commands permitted: {', '.join(sorted(self.GIT_ALLOWED_COMMANDS))}")
```

(c) Add the `--amend` guard. After the subcommand whitelist check passes (before `return (True, None)`), add:

```python
            # Block git commit --amend (prevents rewriting previous commits)
            if subcommand == "commit" and "--amend" in cmd:
                return (False, "git commit --amend is not allowed. Create new commits only.")
```

**Step 3: Run tests to verify GREEN**

```bash
cd /Users/roberthyatt/Code/claude-tron && python3 -m pytest tests/test_brain_client.py -v
```

Expected: 35 passed (32 existing + 3 new), 1 warning (pre-existing)

**Step 4: Update system prompt**

In `src/brain/system_prompt.md`, section "### Bash (restricted)", change from:
```
You have Bash access limited to **git read-only commands only**:
- Allowed: `git log`, `git diff`, `git show`, `git status`, `git ls-files`, `git blame`, `git branch`
- Denied: `git push`, `git commit`, `git reset`, `git checkout`, and all non-git commands
```
To:
```
You have Bash access limited to **allowed git commands only**:
- Allowed: `git log`, `git diff`, `git show`, `git status`, `git ls-files`, `git blame`, `git branch`, `git add`, `git commit`
- Denied: `git push`, `git reset`, `git checkout`, `git commit --amend`, and all non-git commands
```

**Step 5: Update CLAUDE.md**

In `CLAUDE.md`, Anti-Patterns section, change:
```
- **Writing code directly** — You have no Write tool. All changes go through workers.
```
To:
```
- **Writing code directly** — All code changes go through workers. You can stage (`git add`) and commit (`git commit`) their work after review.
```

**Step 6: Run full test suite**

```bash
cd /Users/roberthyatt/Code/claude-tron && python3 -m pytest tests/ -v
```

Expected: 120 passed (117 existing + 3 new), 1 warning

**Step 7: Stage changes**

```bash
cd /Users/roberthyatt/Code/claude-tron && git add src/tron/brain_client.py tests/test_brain_client.py src/brain/system_prompt.md CLAUDE.md
```

Expected: Changes staged
