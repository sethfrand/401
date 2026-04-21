# Slack Command Routing Fix Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use robertpowers:executing-plans to implement this plan task-by-task.

**Goal:** Fix Slack slash command recognition (strip `tron` prefix from `/tronstatus`) and forward free text messages to the brain instead of echoing them back.

**Architecture:** Two independent one-line changes in separate files: prefix stripping in the Socket Mode command handler, and brain forwarding in the daemon's message handler.

**Tech Stack:** Python, str.removeprefix()

---

## Task 1: Strip `tron` Prefix from Slash Commands

**Files:**
- Modify: `src/tron/slack_commands.py`

No tests required: `handle_command` is a Socket Mode callback registered via `@app.command(re.compile(r".*"))`. Unit testing it requires mocking the full Slack Bolt framework. The underlying `parse_inbound_command()` already has tests covering the parsing logic. Integration-tested via `make run`.

**Step 1: Add `.removeprefix("tron")` to line 52**

In `src/tron/slack_commands.py`, find line 52:

```python
            cmd_name = command.get("command", "").lstrip("/")
```

Replace with:

```python
            cmd_name = command.get("command", "").lstrip("/").removeprefix("tron")
```

This maps `"tronstatus"` → `"status"`, `"tronstop"` → `"stop"`, while leaving unprefixed commands like `"help"` unchanged.

**Step 2: Run full test suite to verify no regressions**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && python3 -m pytest tests/ -v
```

Expected: 73 passed

**Step 3: Stage changes**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && git add src/tron/slack_commands.py
```

---

## Task 2: Forward Free Text to Brain

**Files:**
- Modify: `src/tron/main.py`

No tests required: `poll_slack_commands()` has no unit tests. The message handler is a simple dispatch branch. Integration-tested via `make run`.

**Step 1: Change message handler to forward to brain (lines 120-121)**

In `src/tron/main.py`, find:

```python
            elif cmd_type == "message":
                self.slack.post_message(f"Received: {parsed.get('text', '')}")
```

Replace with:

```python
            elif cmd_type == "message":
                text = parsed.get("text", "")
                self.brain.send_message(text)
                self.slack.post_message(f"Forwarded to brain: {text}")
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
