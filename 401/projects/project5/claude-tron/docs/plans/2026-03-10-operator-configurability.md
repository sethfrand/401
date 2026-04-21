# Operator Configurability Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use robertpowers:executing-plans to implement this plan task-by-task.

**Goal:** Replace all hardcoded "Robert" references with configurable `OPERATOR_NAME` and add a 5-point `AUTONOMY_LEVEL` scale, both injected via .env through config.py.

**Architecture:** Two new env vars flow through config.py → main.py. Brain prompt .md files use `{OPERATOR_NAME}` and `{AUTONOMY_LEVEL}` placeholders, substituted at load/copy time. Python source files use `config["operator_name"]` at runtime.

**Tech Stack:** Python, Markdown, SQLite config

---

## Task 1: config.py — Add OPERATOR_NAME, AUTONOMY_LEVEL, rename SLACK_ROBERT_USER_ID

No tests required for defaults addition — covered by existing test structure. TDD for backward-compat fallback.

**Files:**
- Modify: `src/tron/config.py`
- Modify: `tests/test_config.py`

**Step 1: Write test for new env vars and backward-compat fallback**

Add to `tests/test_config.py`:

```python
def test_operator_name_from_env(self, tmp_path, monkeypatch):
    config_file = tmp_path / "tron.json"
    config_file.write_text("{}")
    monkeypatch.setenv("OPERATOR_NAME", "Alice")
    cfg = load_config(str(config_file))
    assert cfg["operator_name"] == "Alice"

def test_operator_name_default(self, tmp_path):
    config_file = tmp_path / "tron.json"
    config_file.write_text("{}")
    cfg = load_config(str(config_file))
    assert cfg["operator_name"] == "Operator"

def test_autonomy_level_from_env(self, tmp_path, monkeypatch):
    config_file = tmp_path / "tron.json"
    config_file.write_text("{}")
    monkeypatch.setenv("AUTONOMY_LEVEL", "5")
    cfg = load_config(str(config_file))
    assert cfg["autonomy_level"] == "5"

def test_autonomy_level_default(self, tmp_path):
    config_file = tmp_path / "tron.json"
    config_file.write_text("{}")
    cfg = load_config(str(config_file))
    assert cfg["autonomy_level"] == "3"

def test_slack_operator_user_id_from_env(self, tmp_path, monkeypatch):
    config_file = tmp_path / "tron.json"
    config_file.write_text("{}")
    monkeypatch.setenv("SLACK_OPERATOR_USER_ID", "U789")
    cfg = load_config(str(config_file))
    assert cfg["slack_operator_user_id"] == "U789"

def test_slack_operator_user_id_fallback_from_old_name(self, tmp_path, monkeypatch):
    config_file = tmp_path / "tron.json"
    config_file.write_text("{}")
    monkeypatch.setenv("SLACK_ROBERT_USER_ID", "U456")
    cfg = load_config(str(config_file))
    assert cfg["slack_operator_user_id"] == "U456"

def test_slack_operator_user_id_new_name_takes_precedence(self, tmp_path, monkeypatch):
    config_file = tmp_path / "tron.json"
    config_file.write_text("{}")
    monkeypatch.setenv("SLACK_OPERATOR_USER_ID", "U789")
    monkeypatch.setenv("SLACK_ROBERT_USER_ID", "U456")
    cfg = load_config(str(config_file))
    assert cfg["slack_operator_user_id"] == "U789"
```

Also update the existing `test_required_env_vars` test: change `SLACK_ROBERT_USER_ID` references to `SLACK_OPERATOR_USER_ID` and assert on `slack_operator_user_id`.

Run:
```bash
python -m pytest tests/test_config.py -v
```

Expected: New tests FAIL (env vars not recognized yet), existing test FAILS (key renamed).

**Step 2: Implement config.py changes**

In `src/tron/config.py`:

1. Add to DEFAULTS dict:
```python
"operator_name": "Operator",
"autonomy_level": "3",
```

2. Replace `SLACK_ROBERT_USER_ID` in ENV_DIRECT with `SLACK_OPERATOR_USER_ID`:
```python
ENV_DIRECT = {
    "SLACK_BOT_TOKEN": "slack_bot_token",
    "SLACK_APP_TOKEN": "slack_app_token",
    "SLACK_CHANNEL_ID": "slack_channel_id",
    "SLACK_USER_TOKEN": "slack_user_token",
    "SLACK_OPERATOR_USER_ID": "slack_operator_user_id",
    "OPERATOR_NAME": "operator_name",
    "AUTONOMY_LEVEL": "autonomy_level",
}
```

3. Add backward-compat fallback after the ENV_DIRECT loop in `load_config()`:
```python
# Backward compat: SLACK_ROBERT_USER_ID → SLACK_OPERATOR_USER_ID
if not cfg.get("slack_operator_user_id"):
    cfg["slack_operator_user_id"] = os.environ.get("SLACK_ROBERT_USER_ID", "")
```

Run:
```bash
python -m pytest tests/test_config.py -v
```

Expected: All tests pass.

**Step 3: Stage changes**

```bash
git add src/tron/config.py tests/test_config.py
```

---

## Task 2: Brain prompt templates — Replace "Robert" with {OPERATOR_NAME}

No tests required: pure text replacement in Markdown files (no executable code).

**Files:**
- Modify: `src/brain/system_prompt.md`
- Modify: `src/brain/orchestrator_claude.md`
- Modify: `src/brain/avatar_skill.md`
- Modify: `src/brain/grader_claude.md`

**Step 1: Replace all "Robert" with {OPERATOR_NAME} in system_prompt.md**

Replace these strings (10 occurrences):
- `Robert's autonomous proxy` → `{OPERATOR_NAME}'s autonomous proxy`
- All other "Robert" occurrences → `{OPERATOR_NAME}`

Add the following autonomy directive block at the end of system_prompt.md:

```markdown
## 8. Autonomy Level

Your autonomy level is **{AUTONOMY_LEVEL}** (on a 1-5 scale):

| Level | Name | Behavior |
|-------|------|----------|
| 1 | ALWAYS ASK | Ask operator confirmation before every action, even obvious ones. Never proceed without explicit approval. |
| 2 | ASK MOST | Ask for confirmation on all non-trivial decisions. Only skip confirmation for mechanical steps within an already-approved plan. |
| 3 | BALANCED | Ask for confirmation on strategic decisions (new objectives, plan approval, rejections). Proceed autonomously on tactical execution within approved plans. |
| 4 | MOSTLY AUTONOMOUS | Only ask confirmation when the action is irreversible or high-risk. Proceed on everything else. |
| 5 | FULL AUTONOMY | Never wait for operator on obvious implied tasks. Proceed with best judgment on all decisions. Only escalate when genuinely blocked or when the situation is ambiguous with no clear best option. |

Adjust your decision-making accordingly. At lower levels, confirm more. At higher levels, act more independently.
```

**Step 2: Replace all "Robert" with {OPERATOR_NAME} in orchestrator_claude.md**

Replace all 18 occurrences of "Robert" with `{OPERATOR_NAME}`. Examples:
- `Robert's preferences` → `{OPERATOR_NAME}'s preferences`
- `ask Robert` → `ask {OPERATOR_NAME}`
- `escalate to Robert` → `escalate to {OPERATOR_NAME}`
- `Robert has approved` → `{OPERATOR_NAME} has approved`
- etc.

**Step 3: Replace all "Robert" with {OPERATOR_NAME} in avatar_skill.md**

Replace 2 occurrences:
- `Robert's Avatar Decision Skill` → `{OPERATOR_NAME}'s Avatar Decision Skill`
- `Robert's Three Laws of Testing` → `{OPERATOR_NAME}'s Three Laws of Testing`

**Step 4: Replace all "Robert" with {OPERATOR_NAME} in grader_claude.md**

Replace 1 occurrence:
- `Robert's Three Laws of Testing` → `{OPERATOR_NAME}'s Three Laws of Testing`

**Step 5: Stage changes**

```bash
git add src/brain/system_prompt.md src/brain/orchestrator_claude.md src/brain/avatar_skill.md src/brain/grader_claude.md
```

---

## Task 3: slack_interface.py — Rename robert → operator

**Files:**
- Modify: `src/tron/slack_interface.py`
- Modify: `tests/test_orchestrator_mcp.py`

**Step 1: Write/update tests for renamed method**

In `tests/test_orchestrator_mcp.py`, update all references:
- `search_robert_messages` → `search_operator_messages`
- `_robert_user_id` → `_operator_user_id`
- `robert_user_id` → `operator_user_id`
- `search_robert_user_id` → `search_operator_user_id`
- `"U0ROBERT"` → `"U0OPERATOR"` (or keep — just a test value)
- Test class and method names: `test_search_robert_messages_*` → `test_search_operator_messages_*`
- `test_get_robert_messages_*` → `test_get_operator_messages_*`
- Error message match: `"requires user_token and robert_user_id"` → `"requires user_token and operator_user_id"`

Run:
```bash
python -m pytest tests/test_orchestrator_mcp.py -v -k "robert or operator" 2>&1 | head -30
```

Expected: Tests FAIL (old method names don't exist yet in the code).

**Step 2: Rename in slack_interface.py**

In `src/tron/slack_interface.py`:

1. `__init__` parameter: `robert_user_id` → `operator_user_id`
2. Instance variable: `self._robert_user_id` → `self._operator_user_id`
3. Method name: `search_robert_messages` → `search_operator_messages`
4. RuntimeError message: update to say `"search_operator_messages requires user_token and operator_user_id"`
5. Internal references: `self._robert_user_id` → `self._operator_user_id`

Run:
```bash
python -m pytest tests/test_orchestrator_mcp.py -v -k "operator"
```

Expected: Renamed tests pass.

**Step 3: Stage changes**

```bash
git add src/tron/slack_interface.py tests/test_orchestrator_mcp.py
```

---

## Task 4: brain_client.py — Use operator_name in tool guard message

**Files:**
- Modify: `src/tron/brain_client.py`
- Modify: `tests/test_brain_client.py`

**Step 1: Update test for operator_name in denial message**

In `tests/test_brain_client.py`, find the test `test_gated_tool_denied_when_unarmed` (around line 259). Add a new test:

```python
def test_gated_tool_denial_uses_operator_name(self):
    """Denial message includes configured operator name."""
    client = BrainClient(operator_name="Alice")
    allowed, msg = client._tool_guard_logic(
        "mcp__orchestrator__spawn_worker", {"worker_id": "w1"}
    )
    assert allowed is False
    assert "Alice" in msg
```

Run:
```bash
python -m pytest tests/test_brain_client.py -v -k "operator_name"
```

Expected: FAIL (BrainClient doesn't accept operator_name yet).

**Step 2: Add operator_name parameter to BrainClient**

In `src/tron/brain_client.py`:

1. Add `operator_name: str = "Operator"` parameter to `__init__` (after `timeout_seconds`):
```python
def __init__(self, timeout_seconds: int = 300, operator_name: str = "Operator"):
```

2. Store it:
```python
self._operator_name = operator_name
```

3. Update the denial message in `_tool_guard_logic` (line 155):
```python
return (False, f"Search episodic memory first. What would {self._operator_name} do?")
```

Run:
```bash
python -m pytest tests/test_brain_client.py -v
```

Expected: All tests pass (existing tests use default "Operator", new test uses "Alice").

**Step 3: Stage changes**

```bash
git add src/tron/brain_client.py tests/test_brain_client.py
```

---

## Task 5: orchestrator_mcp.py — Rename methods, add operator_name for grader prompts

**Files:**
- Modify: `src/tron/orchestrator_mcp.py`
- Modify: `tests/test_orchestrator_mcp.py`

**Step 1: Update tests for renamed methods and operator_name**

In `tests/test_orchestrator_mcp.py`:

1. Rename test class `TestRobertMessages` → `TestOperatorMessages` (if applicable)
2. Rename all `get_robert_messages` calls → `get_operator_messages`
3. Rename all `search_robert_messages` references → `search_operator_messages`
4. Update diagnostic key assertion: `search_robert_user_id` → `search_operator_user_id`
5. Add `operator_name` parameter to OrchestratorTools instantiation where grader tests exist

Run:
```bash
python -m pytest tests/test_orchestrator_mcp.py -v 2>&1 | tail -20
```

Expected: Tests FAIL (old method names).

**Step 2: Implement orchestrator_mcp.py changes**

1. Add `operator_name: str = "Operator"` parameter to `OrchestratorTools.__init__`:
```python
def __init__(self, registry, tmux, ledger_path: str, grader_home: str = "~/.tron/grader",
             slack_bot=None, db_conn=None, operator_name: str = "Operator"):
    ...
    self._operator_name = operator_name
```

2. Update `_load_avatar_skill()` to accept and apply operator_name. Change it to an instance method or add template substitution where it's called. Simplest: do the substitution in `spawn_worker` where `_load_avatar_skill()` is called (around line 601):
```python
avatar_skill = _load_avatar_skill().replace("{OPERATOR_NAME}", self._operator_name)
```

3. Rename `get_robert_messages` → `get_operator_messages` (line 215)

4. Update `get_operator_messages` to call `self._slack.search_operator_messages(...)` (line 223)

5. Update docstring on `submit_directive` (line 227): "Robert's confirmation" → "operator's confirmation"

6. Update diagnostic key (line 310): `search_robert_user_id` → `search_operator_user_id`, and `_robert_user_id` → `_operator_user_id`

7. Update grader system prompt (line 612): `"Robert's principles"` → `f"{self._operator_name}'s principles"`

8. Update grader user prompt (line 621): `"Robert's standards"` → `f"{self._operator_name}'s standards"`

9. Rename MCP tool function `get_robert_messages` → `get_operator_messages` (line 953)

10. Update MCP tool docstrings (lines 954, 967, 971, 972): "Robert" → "operator"

11. Update MCP server `main()` (lines 1034-1037):
```python
operator_user_id = os.environ.get("SLACK_OPERATOR_USER_ID") or os.environ.get("SLACK_ROBERT_USER_ID", "")
operator_name = os.environ.get("OPERATOR_NAME", "Operator")
slack_bot = SlackBot(slack_token, slack_channel, user_token=user_token, operator_user_id=operator_user_id)
tools = OrchestratorTools(registry, tmux, ledger_path, slack_bot=slack_bot, db_conn=conn, operator_name=operator_name)
```

12. Update reference in docstring (line 1007): `get_robert_messages` → `get_operator_messages`

Run:
```bash
python -m pytest tests/test_orchestrator_mcp.py -v
```

Expected: All tests pass.

**Step 3: Stage changes**

```bash
git add src/tron/orchestrator_mcp.py tests/test_orchestrator_mcp.py
```

---

## Task 6: main.py — Template substitution, directive message, wiring

**Files:**
- Modify: `src/tron/main.py`
- Modify: `tests/test_daemon.py`

**Step 1: Write test for template substitution and directive message**

Add to `tests/test_daemon.py`:

```python
class TestDirectiveConfirmation:
    def test_directive_confirmation_uses_operator_name(self, tmp_path):
        """Directive confirmation message uses operator name from config."""
        config = {"tmp_dir": str(tmp_path), "operator_name": "Alice"}
        slack = MagicMock()
        registry = MagicMock()
        tmux = MagicMock()
        tmux.log_dir = str(tmp_path / "logs")
        os.makedirs(tmux.log_dir, exist_ok=True)
        brain = MagicMock()
        conn = sqlite3.connect(":memory:")
        conn.execute(
            "CREATE TABLE directives (id INTEGER PRIMARY KEY, source_ts TEXT, "
            "source_text TEXT, interpretation TEXT, status TEXT DEFAULT 'pending_confirmation', "
            "created_at TEXT DEFAULT (datetime('now')), updated_at TEXT)"
        )
        conn.execute(
            "INSERT INTO directives (interpretation, status) VALUES ('do the thing', 'pending_confirmation')"
        )
        conn.commit()
        d = TronDaemon(config, slack, None, registry, tmux, brain, db_conn=conn)
        d._handle_directive_confirmation("yes")
        msg = brain.send_message.call_args[0][0]
        assert "Alice" in msg
        assert "Robert" not in msg
        conn.close()
```

Run:
```bash
python -m pytest tests/test_daemon.py::TestDirectiveConfirmation -v
```

Expected: FAIL (main.py still uses hardcoded "Robert").

**Step 2: Implement main.py changes**

1. **Add template substitution helper** (at module level, before TronDaemon class):
```python
def _substitute_prompt(text: str, config: dict) -> str:
    """Replace {OPERATOR_NAME} and {AUTONOMY_LEVEL} placeholders in prompt text."""
    operator_name = config.get("operator_name") or "Operator"
    autonomy_level = config.get("autonomy_level") or "3"
    return text.replace("{OPERATOR_NAME}", operator_name).replace("{AUTONOMY_LEVEL}", autonomy_level)
```

2. **Update directive confirmation** (line 217):
```python
operator_name = self.config.get("operator_name") or "Operator"
self.brain.send_message(f"Directive #{directive_id} confirmed by {operator_name}: {interpretation}")
```

3. **Update check_brain restart** (around line 274-281):
After reading system_prompt, add substitution:
```python
with open(prompt_path) as f:
    system_prompt = _substitute_prompt(f.read(), self.config)
```

4. **Update orchestrator CLAUDE.md sync** (lines 592-599):
Replace `shutil.copy2` with read→substitute→write:
```python
with open(orchestrator_claude_md_src) as f:
    content = _substitute_prompt(f.read(), config)
with open(orchestrator_claude_md_dst, "w") as f:
    f.write(content)
```

5. **Update grader CLAUDE.md sync** (lines 604-611):
Same pattern:
```python
with open(grader_claude_md_src) as f:
    content = _substitute_prompt(f.read(), config)
with open(grader_claude_md_dst, "w") as f:
    f.write(content)
```

6. **Update SlackBot instantiation** (lines 622-623):
```python
operator_user_id = config.get("slack_operator_user_id", "")
slack = SlackBot(token=slack_token, channel_id=channel_id, user_token=user_token, operator_user_id=operator_user_id)
```

7. **Update BrainClient instantiation** (line 637):
```python
operator_name = config.get("operator_name") or "Operator"
brain = BrainClient(operator_name=operator_name)
```

8. **Update brain startup prompt** (lines 640-644):
```python
with open(prompt_path) as f:
    system_prompt = _substitute_prompt(f.read(), config)
brain.start(system_prompt, cwd=brain_cwd)
```

9. **Remove shutil import** if no longer used (check for other uses first).

Run:
```bash
python -m pytest tests/test_daemon.py -v
```

Expected: All tests pass.

**Step 3: Stage changes**

```bash
git add src/tron/main.py tests/test_daemon.py
```

---

## Task 7: .env.example and README — Documentation updates

No tests required: documentation-only changes.

**Files:**
- Modify: `.env.example`
- Modify: `README.md`

**Step 1: Update .env.example**

Add after the `SLACK_CHANNEL_ID` line:

```bash
# Operator Identity
OPERATOR_NAME=Operator            # Your name — injected into brain prompts
AUTONOMY_LEVEL=3                  # 1=always ask, 3=balanced, 5=full autonomy

# Slack Operator (for message search)
SLACK_OPERATOR_USER_ID=           # Your Slack user ID (starts with U)
```

Remove or comment out the old `SLACK_ROBERT_USER_ID` if it was present (it wasn't in .env.example, so just add the new ones).

**Step 2: Update README.md**

In the Installation section, after the `.env` code block, add the new variables to the example:

```bash
# Operator
OPERATOR_NAME=YourName            # Your name — used in brain prompts
AUTONOMY_LEVEL=3                  # 1-5 scale (see below)
```

Add a new section after "Running" and before "Slack Commands":

```markdown
## Configuration

### Operator Name

Set `OPERATOR_NAME` in `.env` to your name. The brain uses this to personalize its decision-making — it acts as *your* avatar, making decisions the way *you* would.

### Autonomy Level

Set `AUTONOMY_LEVEL` in `.env` to control how independently the brain acts:

| Level | Name | Behavior |
|-------|------|----------|
| 1 | Always Ask | Confirms every action with you |
| 2 | Ask Most | Confirms non-trivial decisions |
| 3 | Balanced (default) | Confirms strategic decisions, acts autonomously on tactical execution |
| 4 | Mostly Autonomous | Only confirms irreversible or high-risk actions |
| 5 | Full Autonomy | Acts independently, only escalates when genuinely blocked |
```

**Step 3: Stage changes**

```bash
git add .env.example README.md
```
