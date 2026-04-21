# Brain Trust & Interactive Mode Fix Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use robertpowers:executing-plans to implement this plan task-by-task.

**Goal:** Fix the brain so it starts as an interactive session by pre-trusting the directory in `~/.claude.json` and switching from `-p` (print-and-exit) to `--system-prompt` (interactive with system prompt).

**Architecture:** Two changes to `src/tron/main.py`: (1) new `ensure_brain_trusted()` function called at daemon startup to write a trust entry to `~/.claude.json`, (2) fix `check_brain()` line 141 to use `--system-prompt` instead of `-p`.

**Tech Stack:** Python, json, fcntl

---

## Task 1: Add `ensure_brain_trusted()` Function

**Files:**
- Modify: `src/tron/main.py`

No tests required: function writes to `~/.claude.json` (user-global file outside the repo). Mocking file I/O would test the mock, not real behavior. Integration-tested via `make run`.

**Step 1: Add `json` and `fcntl` imports**

In `src/tron/main.py`, add two imports after line 9 (`import sys`), before `import shlex`:

```python
import fcntl
import json
```

The imports section (lines 4-11) should become:

```python
import logging
import os
import signal
import sys
import fcntl
import json
import shlex
import time
```

**Step 2: Add `ensure_brain_trusted()` function**

After the `_handle_shutdown` function (after line 34) and before the `class TronDaemon:` line, add:

```python

def ensure_brain_trusted(brain_cwd: str) -> None:
    """Ensure the brain's working directory is trusted in ~/.claude.json.

    Reads ~/.claude.json, checks if brain_cwd has hasTrustDialogAccepted=true,
    adds a minimal project entry if missing, and writes back with file locking.
    Defensive: logs warnings and continues on any failure.
    """
    claude_json_path = os.path.expanduser("~/.claude.json")
    abs_cwd = os.path.abspath(brain_cwd)

    try:
        with open(claude_json_path, "r+") as f:
            fcntl.flock(f.fileno(), fcntl.LOCK_EX)
            try:
                data = json.load(f)
            except json.JSONDecodeError:
                logger.warning(f"Could not parse {claude_json_path}")
                return

            projects = data.get("projects", {})
            project = projects.get(abs_cwd, {})

            if project.get("hasTrustDialogAccepted") is True:
                logger.info(f"Brain directory already trusted: {abs_cwd}")
                return

            project["hasTrustDialogAccepted"] = True
            project.setdefault("allowedTools", [])
            projects[abs_cwd] = project
            data["projects"] = projects

            f.seek(0)
            f.truncate()
            json.dump(data, f, indent=2)
            logger.info(f"Added trust entry for brain directory: {abs_cwd}")
    except FileNotFoundError:
        logger.warning(f"{claude_json_path} not found — cannot pre-trust brain directory")
    except OSError as e:
        logger.warning(f"Could not update {claude_json_path}: {e}")
```

**Step 3: Call `ensure_brain_trusted()` in `main()`**

In the `main()` function, after `config = load_config()` (line 235) and before the Slack setup, add:

```python
    brain_cwd = config.get("brain_cwd", os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
    ensure_brain_trusted(brain_cwd)
```

**Step 4: Run full test suite to check for import errors**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && python3 -m pytest tests/ -v
```

Expected: 73 passed

**Step 5: Stage changes**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && git add src/tron/main.py
```

---

## Task 2: Fix Brain Command to Use `--system-prompt`

**Files:**
- Modify: `src/tron/main.py`

No tests required: `check_brain()` has no unit tests. Integration-tested via `make run`.

**Step 1: Change `-p` to `--system-prompt` in `check_brain()`**

In `src/tron/main.py`, in the `check_brain()` method, find the line:

```python
        full_cmd = f"{brain_cmd} -p {shlex.quote(system_prompt)}"
```

Replace with:

```python
        full_cmd = f"{brain_cmd} --system-prompt {shlex.quote(system_prompt)}"
```

**Step 2: Run full test suite to verify no regressions**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && python3 -m pytest tests/ -v
```

Expected: 73 passed

**Step 3: Stage changes**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && git add src/tron/main.py
```
