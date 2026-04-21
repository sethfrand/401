# Brain Startup Fixes Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use robertpowers:executing-plans to implement this plan task-by-task.

**Goal:** Make the brain actually start working by fixing the launch command, increasing the liveness timeout, appending logs, and removing stale heartbeat instructions.

**Architecture:** Four independent changes: (1) main.py reads system_prompt.md and passes it via `-p` flag, (2) brain_monitor.py default timeout 60→300, (3) tmux_manager.py `cat >` → `cat >>`, (4) system_prompt.md removes heartbeat section.

**Tech Stack:** Python, pytest

---

## Task 1: Increase Default Timeout to 5 Minutes

**Files:**
- Modify: `src/tron/brain_monitor.py`

No tests required: only the constructor default value changes; test fixture already overrides `timeout_seconds=5`.

**Step 1: Change timeout default from 60 to 300**

In `src/tron/brain_monitor.py`, line 20, change:

```python
        timeout_seconds: int = 60,
```

to:

```python
        timeout_seconds: int = 300,
```

**Step 2: Run tests to verify no regressions**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && python3 -m pytest tests/test_brain_monitor.py -v
```

Expected: 7 passed

**Step 3: Stage changes**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && git add src/tron/brain_monitor.py
```

---

## Task 2: Change Log Capture to Append Mode

**Files:**
- Modify: `src/tron/tmux_manager.py`

No tests required: tmux_manager tests mock subprocess.run; the `cat >` vs `cat >>` distinction is not testable via mocks.

**Step 1: Change `cat >` to `cat >>` in pipe-pane command**

In `src/tron/tmux_manager.py`, line 42, change:

```python
            ["tmux", "pipe-pane", "-t", name, f"cat > {log_path}"],
```

to:

```python
            ["tmux", "pipe-pane", "-t", name, f"cat >> {log_path}"],
```

**Step 2: Run tests to verify no regressions**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && python3 -m pytest tests/test_tmux_manager.py -v
```

Expected: 6 passed

**Step 3: Stage changes**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && git add src/tron/tmux_manager.py
```

---

## Task 3: Fix Brain Launch Command

**Files:**
- Modify: `src/tron/main.py`

No tests required: main.py has no unit tests; brain launch is integration-tested manually.

**Step 1: Update check_brain to read system prompt and pass via -p**

In `src/tron/main.py`, replace the `check_brain` method (lines 127-135):

```python
    def check_brain(self):
        """Check brain health, restart if needed."""
        if not self.brain.needs_restart():
            return
        brain_cmd = self.config.get("brain_command", "claude --dangerously-skip-permissions")
        brain_cwd = self.config.get("brain_cwd")
        success = self.brain.restart(brain_cmd, cwd=brain_cwd)
        if success:
            self.slack.post_message(format_brain_restarted(self.brain.restart_count))
```

with:

```python
    def check_brain(self):
        """Check brain health, restart if needed."""
        if not self.brain.needs_restart():
            return
        brain_cwd = self.config.get("brain_cwd", os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
        prompt_path = os.path.join(brain_cwd, "src", "brain", "system_prompt.md")
        try:
            with open(prompt_path) as f:
                system_prompt = f.read()
        except FileNotFoundError:
            logger.error(f"Brain system prompt not found: {prompt_path}")
            return
        brain_cmd = self.config.get("brain_command", "claude --dangerously-skip-permissions")
        full_cmd = f"{brain_cmd} -p {shlex.quote(system_prompt)}"
        success = self.brain.restart(full_cmd, cwd=brain_cwd)
        if success:
            self.slack.post_message(format_brain_restarted(self.brain.restart_count))
```

**Step 2: Add shlex import**

At the top of `src/tron/main.py`, add `import shlex` after the existing imports (after line 9, `import time`):

```python
import shlex
```

**Step 3: Run full test suite to check for import errors**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && python3 -m pytest tests/ -v
```

Expected: 73 passed (all existing tests)

**Step 4: Stage changes**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && git add src/tron/main.py
```

---

## Task 4: Remove Stale Heartbeat Section from System Prompt

**Files:**
- Modify: `src/brain/system_prompt.md`

No tests required: documentation file, no executable code.

**Step 1: Remove the Heartbeat section**

Remove lines 83-84 from `src/brain/system_prompt.md`:

```markdown
## Heartbeat
Write current timestamp to `/tmp/tron/brain-heartbeat` every 30 seconds to signal you are alive. The daemon monitors this file.
```

The file should end after the safety rules section (line 81: `5. Workers must not modify files outside their allowed_paths.`), with a trailing newline.

**Step 2: Stage changes**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && git add src/brain/system_prompt.md
```
