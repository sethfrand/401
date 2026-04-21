# Brain Engagement, Directive Lifecycle, and Grader Anti-Gaming Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use robertpowers:executing-plans to implement this plan task-by-task.

**Goal:** Replace keyword-based directive detection with LLM-interpreted directives persisted in SQLite, add brain engagement and anti-gaming guidance to orchestrator CLAUDE.md, and add Slack debug diagnostic tool.

**Architecture:** New `directives` table in tron.db. Three new MCP tools (`submit_directive`, `get_directives`, `update_directive_status`) plus `debug_slack_connection`. Remove `DIRECTIVE_KEYWORDS` and `get_outstanding_directives`. Daemon watches for yes/no confirmation replies. CLAUDE.md gets three new behavioral sections.

**Tech Stack:** Python, SQLite, pytest, FastMCP

---

## Task 1: Add directives table to database schema

**Description:** Add CREATE TABLE for directives to the SCHEMA string in db.py. No tests required: schema creation is tested implicitly by Task 3's test fixtures which call `init_db`.

**Files:**
- Modify: `src/tron/db.py:12-59` (add to SCHEMA string)

**Step 1: Add directives table to SCHEMA**

After the `brain_state` table (line 58), add:

```sql
CREATE TABLE IF NOT EXISTS directives (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    source_ts TEXT NOT NULL,
    source_text TEXT NOT NULL,
    interpretation TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending_confirmation',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
```

**Step 2: Stage changes**

Run:
```bash
git add src/tron/db.py
```

Expected: Changes staged.

---

## Task 2: Update orchestrator CLAUDE.md with engagement, anti-gaming, and directive workflow sections

**Description:** Add three new sections to `src/brain/orchestrator_claude.md`. No tests required: pure documentation changes.

**Files:**
- Modify: `src/brain/orchestrator_claude.md`

**Step 1: Add "Stay Engaged After Spawning" section**

After the "Worker Objective Construction" section (after line 57, before "### 2. Brainstorming"), add:

```markdown
### Stay Engaged After Spawning

Spawning a worker is the BEGINNING of your responsibility, not the end.

**Post-spawn monitoring cadence:**
1. Check worker log within 2 minutes of spawn — verify PM activated and
   brainstorming started
2. Check again within 5 minutes — worker should be asking questions or
   presenting approaches. If waiting for your input, ANSWER IT.
3. Continue monitoring every 5 minutes until worker reaches executing stage
4. During execution, check every 10 minutes for completion or blockers

**You MUST:**
- Answer every AskUserQuestion prompt from workers — you are their human
- Use send_to_worker for course correction if worker drifts
- Review worker plans before they execute (read the design doc via get_worker_log)
- Stay present through the full brainstorm -> plan -> execute lifecycle

**You MUST NOT:**
- Spawn a worker and move on to other things (fire-and-forget)
- Report a worker as "stuck" when it's waiting for YOUR input
- Spawn multiple workers without bandwidth to monitor all of them
- Ignore worker questions because you're "busy with other tasks"
```

**Step 2: Add "When the Grader Rejects Your Objective" section**

After the existing "No Sycophancy" behavioral directive (line 128), add:

```markdown
9. **When the Grader Rejects Your Objective**
   - The grader is NOT a keyword filter. It evaluates your PHILOSOPHY.
   - When rejected: Read the feedback. Ask "Is the grader right? Is my objective actually wrong?"
   - If yes: fix the OBJECTIVE, not the WORDS
   - If no: explain specifically why the grader is wrong (with evidence)
   - NEVER rewrite the same bad idea with different vocabulary
   - NEVER treat grader rejection as a wordsmithing problem
   - NEVER assume you were right and the grader was wrong without evidence
   - Example of WRONG: Grader rejects "replace CrashWrapper.fatal with push_error" -> Brain rewrites without banned terms -> This is GAMING
   - Example of RIGHT: Grader rejects -> Brain checks "is the grader right?" -> YES, objective was backwards -> Fix the objective to "harden weak paths TO CrashWrapper.fatal"
```

**Step 3: Add "Directive Workflow" section**

After the "Avatar Decision-Making Protocol" section (after line 117), add:

```markdown
## Directive Workflow

You detect and act on Robert's directives through a structured lifecycle:

### Reading Messages
Call `get_robert_messages(limit=20, hours_back=24)` to read raw Slack messages.
Do NOT use `get_outstanding_directives` — it no longer exists.

### Interpreting Directives
Use your own LLM reasoning to interpret what Robert wants. Read the message
in context. Think about what action he's requesting.

### Confirming with Robert
Call `submit_directive(source_ts, source_text, interpretation)` with:
- `source_ts`: the Slack message timestamp
- `source_text`: Robert's original message
- `interpretation`: your interpretation of what he wants done

The daemon will post your interpretation to Slack for Robert's confirmation.

### Acting on Confirmed Directives
1. Call `get_directives(status='confirmed')` to see what Robert has approved
2. Call `update_directive_status(id, 'in_progress')` before starting work
3. Spawn workers, monitor lifecycle, complete the work
4. Call `update_directive_status(id, 'completed')` when done

### Status Values
- `pending_confirmation` — submitted, waiting for Robert's yes/no
- `confirmed` — Robert said yes, ready to act on
- `rejected` — Robert said no, do not act on
- `in_progress` — you are actively working on this
- `completed` — work is done

### Debugging Slack
If `get_robert_messages` returns empty, call `debug_slack_connection()` to
diagnose whether the Slack API is working, and report the results to Robert.
```

**Step 4: Stage changes**

Run:
```bash
git add src/brain/orchestrator_claude.md
```

Expected: Changes staged.

---

## Task 3: Write directive lifecycle and debug_slack tests (TDD RED)

**Description:** Add tests for submit_directive, get_directives, update_directive_status, and debug_slack_connection. Tests will fail because the methods don't exist yet.

**Files:**
- Modify: `tests/test_orchestrator_mcp.py`

**Step 1: Update tools fixture to pass db_conn**

Modify the `tools` fixture (line 51-54) to pass `db_conn`:

```python
@pytest.fixture
def tools(registry, mock_tmux, tmp_path, db_conn):
    """Create OrchestratorTools with test dependencies."""
    ledger_path = str(tmp_path / "task-ledger.json")
    return OrchestratorTools(registry, mock_tmux, ledger_path, db_conn=db_conn)
```

Also update `tools_with_slack` fixture (line 885-888):

```python
@pytest.fixture
def tools_with_slack(self, registry, mock_tmux, tmp_path, mock_slack, db_conn):
    """Create OrchestratorTools with a mock SlackBot."""
    ledger_path = str(tmp_path / "task-ledger.json")
    return OrchestratorTools(registry, mock_tmux, ledger_path, slack_bot=mock_slack, db_conn=db_conn)
```

**Step 2: Add TestDirectiveLifecycle class**

After the `TestSlackTools` class (after line 939), add:

```python
class TestDirectiveLifecycle:
    """Tests for directive submission, retrieval, and status updates."""

    @pytest.fixture
    def mock_slack(self):
        """Create a mock SlackBot."""
        slack = MagicMock()
        slack.post_message.return_value = "1700000099.0"
        return slack

    @pytest.fixture
    def tools_with_slack(self, registry, mock_tmux, tmp_path, mock_slack, db_conn):
        """Create OrchestratorTools with a mock SlackBot and db_conn."""
        ledger_path = str(tmp_path / "task-ledger.json")
        return OrchestratorTools(registry, mock_tmux, ledger_path, slack_bot=mock_slack, db_conn=db_conn)

    def test_submit_directive_inserts_row(self, tools_with_slack, db_conn):
        """submit_directive inserts a row into directives table."""
        result = tools_with_slack.submit_directive(
            source_ts="1700000001.0",
            source_text="please fix the login bug",
            interpretation="Fix the authentication bug in the login flow",
        )
        assert "id" in result
        assert result["status"] == "pending_confirmation"
        row = db_conn.execute(
            "SELECT * FROM directives WHERE id=?", (result["id"],)
        ).fetchone()
        assert row is not None
        assert row["source_ts"] == "1700000001.0"
        assert row["interpretation"] == "Fix the authentication bug in the login flow"
        assert row["status"] == "pending_confirmation"

    def test_submit_directive_posts_to_slack(self, tools_with_slack, mock_slack):
        """submit_directive posts confirmation request to Slack."""
        tools_with_slack.submit_directive(
            source_ts="1700000001.0",
            source_text="fix the bug",
            interpretation="Fix the login bug",
        )
        mock_slack.post_message.assert_called_once()
        msg = mock_slack.post_message.call_args[0][0]
        assert "Fix the login bug" in msg
        assert "fix the bug" in msg

    def test_submit_directive_no_slack(self, tools, db_conn):
        """submit_directive succeeds without Slack configured."""
        result = tools.submit_directive(
            source_ts="1700000001.0",
            source_text="fix the bug",
            interpretation="Fix the login bug",
        )
        assert "id" in result
        assert result["status"] == "pending_confirmation"

    def test_get_directives_no_filter(self, tools_with_slack, db_conn):
        """get_directives returns all directives when no status filter."""
        tools_with_slack.submit_directive("ts1", "msg1", "interp1")
        tools_with_slack.submit_directive("ts2", "msg2", "interp2")
        result = tools_with_slack.get_directives()
        assert len(result) == 2

    def test_get_directives_filters_by_status(self, tools_with_slack, db_conn):
        """get_directives filters by status."""
        tools_with_slack.submit_directive("ts1", "msg1", "interp1")
        d2 = tools_with_slack.submit_directive("ts2", "msg2", "interp2")
        # Manually confirm one directive
        db_conn.execute(
            "UPDATE directives SET status='confirmed' WHERE id=?", (d2["id"],)
        )
        db_conn.commit()
        confirmed = tools_with_slack.get_directives(status="confirmed")
        assert len(confirmed) == 1
        assert confirmed[0]["interpretation"] == "interp2"
        pending = tools_with_slack.get_directives(status="pending_confirmation")
        assert len(pending) == 1

    def test_update_directive_status_valid(self, tools_with_slack, db_conn):
        """update_directive_status updates status and updated_at."""
        d = tools_with_slack.submit_directive("ts1", "msg1", "interp1")
        tools_with_slack.update_directive_status(d["id"], "confirmed")
        row = db_conn.execute(
            "SELECT status FROM directives WHERE id=?", (d["id"],)
        ).fetchone()
        assert row["status"] == "confirmed"

    def test_update_directive_status_invalid_id(self, tools_with_slack):
        """update_directive_status raises ValueError for nonexistent ID."""
        with pytest.raises(ValueError, match="not found"):
            tools_with_slack.update_directive_status(9999, "confirmed")

    def test_update_directive_status_invalid_status(self, tools_with_slack):
        """update_directive_status raises ValueError for invalid status."""
        d = tools_with_slack.submit_directive("ts1", "msg1", "interp1")
        with pytest.raises(ValueError, match="Invalid status"):
            tools_with_slack.update_directive_status(d["id"], "banana")


class TestDebugSlackConnection:
    """Tests for debug_slack_connection diagnostic tool."""

    @pytest.fixture
    def mock_slack(self):
        return MagicMock()

    @pytest.fixture
    def tools_with_slack(self, registry, mock_tmux, tmp_path, mock_slack, db_conn):
        ledger_path = str(tmp_path / "task-ledger.json")
        return OrchestratorTools(registry, mock_tmux, ledger_path, slack_bot=mock_slack, db_conn=db_conn)

    def test_debug_slack_returns_diagnostics(self, tools_with_slack, mock_slack):
        """debug_slack_connection returns diagnostic dict with message counts."""
        mock_slack.is_reachable.return_value = True
        mock_slack._client.conversations_history.return_value = {
            "messages": [
                {"text": "hello", "ts": "1.0", "user": "U123"},
                {"text": "bot msg", "ts": "2.0", "bot_id": "B456"},
                {"text": "another", "ts": "3.0", "user": "U789"},
            ]
        }
        result = tools_with_slack.debug_slack_connection()
        assert result["reachable"] is True
        assert result["total_messages"] == 3
        assert result["user_messages"] == 2
        assert result["bot_messages"] == 1

    def test_debug_slack_no_slack(self, tools):
        """debug_slack_connection returns error when Slack not configured."""
        result = tools.debug_slack_connection()
        assert result["reachable"] is False
        assert "not configured" in result.get("error", "").lower()
```

**Step 3: Run tests to verify they fail (RED)**

Run:
```bash
python -m pytest tests/test_orchestrator_mcp.py::TestDirectiveLifecycle -v 2>&1 | head -30
```

Expected: FAIL — `OrchestratorTools` does not accept `db_conn` parameter / methods don't exist.

**Step 4: Stage test changes**

Run:
```bash
git add tests/test_orchestrator_mcp.py
```

Expected: Changes staged.

---

## Task 4: Implement directive methods, debug_slack, MCP wrappers, and remove keyword matching (TDD GREEN)

**Description:** Add db_conn parameter to OrchestratorTools. Implement submit_directive, get_directives, update_directive_status, debug_slack_connection. Add MCP wrappers. Remove DIRECTIVE_KEYWORDS and get_outstanding_directives. Update affected tests.

**Files:**
- Modify: `src/tron/orchestrator_mcp.py`
- Modify: `tests/test_orchestrator_mcp.py`

**Step 1: Add db_conn parameter to OrchestratorTools.__init__**

Modify `__init__` (line 64) to accept and store `db_conn`:

```python
def __init__(self, registry, tmux, ledger_path: str, grader_home: str = "~/.tron/grader", slack_bot=None, db_conn=None):
    self.registry = registry
    self.tmux = tmux
    self.ledger_path = ledger_path
    self._grader_session = "tron-grader"
    self._grader_ready = False
    self._grader_home = os.path.expanduser(grader_home)
    self._slack = slack_bot
    self._db = db_conn
```

**Step 2: Delete DIRECTIVE_KEYWORDS**

Remove lines 33-37:

```python
DIRECTIVE_KEYWORDS = frozenset({
    "please", "need you to", "make sure", "fix", "add", "implement",
    "spawn", "investigate", "create", "update", "remove", "delete",
    "change", "move", "check", "review", "refactor", "test", "deploy", "run",
})
```

**Step 3: Replace get_outstanding_directives with directive lifecycle methods**

Remove `get_outstanding_directives` method (lines 224-235). Add the following methods after `get_robert_messages` (after line 222):

```python
VALID_DIRECTIVE_STATUSES = frozenset({
    "pending_confirmation", "confirmed", "rejected", "in_progress", "completed",
})

def submit_directive(self, source_ts: str, source_text: str, interpretation: str) -> dict:
    """Submit a brain-interpreted directive for Robert's confirmation.

    Inserts into directives table with status 'pending_confirmation'.
    Posts confirmation request to Slack if available.
    Returns dict with 'id' and 'status'.
    """
    if self._db is None:
        raise RuntimeError("Database connection required for directive operations")
    cursor = self._db.execute(
        "INSERT INTO directives (source_ts, source_text, interpretation) VALUES (?, ?, ?)",
        (source_ts, source_text, interpretation),
    )
    self._db.commit()
    directive_id = cursor.lastrowid

    if self._slack is not None:
        self._slack.post_message(
            f"Directive detected: '{interpretation}'. "
            f"From your message: '{source_text}'. "
            f"Reply 'yes' to confirm or 'no' to reject."
        )

    return {"id": directive_id, "status": "pending_confirmation"}

def get_directives(self, status: str | None = None) -> list[dict]:
    """Retrieve directives, optionally filtered by status.

    Returns list of directive dicts with all columns.
    """
    if self._db is None:
        raise RuntimeError("Database connection required for directive operations")
    if status:
        rows = self._db.execute(
            "SELECT * FROM directives WHERE status=? ORDER BY created_at DESC",
            (status,),
        ).fetchall()
    else:
        rows = self._db.execute(
            "SELECT * FROM directives ORDER BY created_at DESC"
        ).fetchall()
    return [dict(row) for row in rows]

def update_directive_status(self, directive_id: int, status: str) -> dict:
    """Update a directive's status.

    Validates directive exists and status is valid.
    Returns updated directive dict.
    Raises ValueError on invalid ID or status.
    """
    if self._db is None:
        raise RuntimeError("Database connection required for directive operations")
    if status not in VALID_DIRECTIVE_STATUSES:
        raise ValueError(
            f"Invalid status '{status}'. Must be one of: {', '.join(sorted(VALID_DIRECTIVE_STATUSES))}"
        )
    row = self._db.execute(
        "SELECT * FROM directives WHERE id=?", (directive_id,)
    ).fetchone()
    if row is None:
        raise ValueError(f"Directive {directive_id} not found")
    self._db.execute(
        "UPDATE directives SET status=?, updated_at=datetime('now') WHERE id=?",
        (status, directive_id),
    )
    self._db.commit()
    updated = self._db.execute(
        "SELECT * FROM directives WHERE id=?", (directive_id,)
    ).fetchone()
    return dict(updated)

def debug_slack_connection(self) -> dict:
    """Diagnostic tool to debug Slack API connectivity.

    Returns dict with reachable, total_messages, user_messages, bot_messages.
    """
    if self._slack is None:
        return {"reachable": False, "error": "Slack not configured"}
    reachable = self._slack.is_reachable()
    if not reachable:
        return {"reachable": False, "error": "Slack API unreachable"}
    try:
        result = self._slack._client.conversations_history(
            channel=self._slack._channel_id, limit=20
        )
        messages = result.get("messages", [])
        user_msgs = [m for m in messages if m.get("user") and not m.get("bot_id")]
        bot_msgs = [m for m in messages if m.get("bot_id")]
        return {
            "reachable": True,
            "total_messages": len(messages),
            "user_messages": len(user_msgs),
            "bot_messages": len(bot_msgs),
            "sample_keys": list(messages[0].keys()) if messages else [],
        }
    except Exception as e:
        return {"reachable": True, "error": f"API call failed: {e}"}
```

**Step 4: Update MCP wrappers — remove old, add new**

In `_create_mcp_server` function, remove the `get_outstanding_directives` wrapper (lines 831-839).

Add four new wrappers after the `get_robert_messages` wrapper:

```python
@mcp.tool()
def submit_directive(source_ts: str, source_text: str, interpretation: str) -> str:
    """Submit a brain-interpreted directive for Robert's confirmation.

    Args:
        source_ts: Slack message timestamp of the original message.
        source_text: Robert's original message text.
        interpretation: Brain's LLM interpretation of what Robert wants.

    Returns JSON with directive id and status.
    Daemon posts confirmation to Slack for Robert to approve/reject.
    """
    return json.dumps(tools.submit_directive(source_ts, source_text, interpretation))

@mcp.tool()
def get_directives(status: str | None = None) -> str:
    """Retrieve directives, optionally filtered by status.

    Args:
        status: Optional filter. One of: pending_confirmation, confirmed,
                rejected, in_progress, completed.

    Returns JSON array of directive objects.
    """
    return json.dumps(tools.get_directives(status), indent=2, default=str)

@mcp.tool()
def update_directive_status(directive_id: int, status: str) -> str:
    """Update a directive's status.

    Args:
        directive_id: ID of the directive to update.
        status: New status. One of: confirmed, rejected, in_progress, completed.

    Returns JSON with updated directive.
    """
    return json.dumps(tools.update_directive_status(directive_id, status), default=str)

@mcp.tool()
def debug_slack_connection() -> str:
    """Diagnose Slack API connectivity issues.

    Returns JSON with: reachable (bool), total_messages, user_messages,
    bot_messages, and sample_keys from the first message.
    Use when get_robert_messages returns empty to understand why.
    """
    return json.dumps(tools.debug_slack_connection())
```

**Step 5: Update main() to pass db_conn to OrchestratorTools**

In `main()` (line 865), update the OrchestratorTools construction:

```python
tools = OrchestratorTools(registry, tmux, ledger_path, slack_bot=slack_bot, db_conn=conn)
```

**Step 6: Update import in test file**

In `tests/test_orchestrator_mcp.py` line 15, remove `WORKER_COMMANDS` from the DIRECTIVE_KEYWORDS removal — wait, the import is `from tron.orchestrator_mcp import OrchestratorTools, WORKER_COMMANDS`. This stays the same since we're only removing DIRECTIVE_KEYWORDS which wasn't imported in tests.

**Step 7: Update TestSlackTools to remove get_outstanding_directives test**

In `tests/test_orchestrator_mcp.py`, remove `test_get_outstanding_directives_filters_directives` (lines 915-930) and update the `test_get_robert_messages_returns_empty_when_slack_unavailable` test (lines 932-939) to remove the `get_outstanding_directives` call:

Replace lines 932-939:
```python
def test_get_robert_messages_returns_empty_when_slack_unavailable(self, tools):
    """get_robert_messages returns [] when slack_bot is None."""
    assert tools._slack is None
    result = tools.get_robert_messages(limit=20, hours_back=24)
    assert result == []
```

**Step 8: Run all tests to verify GREEN**

Run:
```bash
python -m pytest tests/test_orchestrator_mcp.py -v
```

Expected: All tests pass (new directive tests + existing tests).

**Step 9: Stage changes**

Run:
```bash
git add src/tron/orchestrator_mcp.py tests/test_orchestrator_mcp.py
```

Expected: Changes staged.

---

## Task 5: Add daemon directive confirmation handling

**Description:** Add directive confirmation logic to the daemon's `poll_slack_commands` in main.py. When Robert replies "yes" or "no" in Slack and there's a `pending_confirmation` directive, update its status. No tests required: daemon integration tested via manual Slack interaction (no test framework for Socket Mode handler).

**Files:**
- Modify: `src/tron/main.py`

**Step 1: Add db_conn to TronDaemon.__init__ and store it**

Modify `__init__` (line 89) to accept and store `db_conn`:

```python
def __init__(self, config: dict, slack: SlackBot, socket_handler: SlackSocketHandler | None,
             registry: WorkerRegistry, tmux_manager: TmuxManager, brain: BrainClient,
             db_conn=None):
    self.config = config
    self.slack = slack
    self.socket_handler = socket_handler
    self.registry = registry
    self.tmux = tmux_manager
    self.brain = brain
    self._running = True
    self._paused = False
    self._brain_paused = False
    self._last_heartbeat = 0.0
    self._decisions_dir = os.path.join(config.get("tmp_dir", "/tmp/tron"), "brain-decisions")
    self._ledger_path = os.path.join(config.get("tmp_dir", "/tmp/tron"), "task-ledger.json")
    self._db = db_conn
```

**Step 2: Add _handle_directive_confirmation method**

After `poll_slack_commands` method (after line 165), add:

```python
def _handle_directive_confirmation(self, text: str) -> bool:
    """Check if text is a yes/no reply to a pending directive confirmation.

    Returns True if handled (caller should skip normal processing).
    """
    if self._db is None:
        return False
    normalized = text.strip().lower()
    if normalized not in ("yes", "no"):
        return False
    row = self._db.execute(
        "SELECT id, interpretation FROM directives WHERE status='pending_confirmation' "
        "ORDER BY created_at DESC LIMIT 1"
    ).fetchone()
    if row is None:
        return False
    directive_id = row[0]
    interpretation = row[1]
    if normalized == "yes":
        self._db.execute(
            "UPDATE directives SET status='confirmed', updated_at=datetime('now') WHERE id=?",
            (directive_id,),
        )
        self._db.commit()
        self.slack.post_message(f"Directive #{directive_id} confirmed: {interpretation}")
        self.brain.send_message(f"Directive #{directive_id} confirmed by Robert: {interpretation}")
    else:
        self._db.execute(
            "UPDATE directives SET status='rejected', updated_at=datetime('now') WHERE id=?",
            (directive_id,),
        )
        self._db.commit()
        self.slack.post_message(f"Directive #{directive_id} rejected.")
    return True
```

**Step 3: Wire confirmation handling into poll_slack_commands**

In `poll_slack_commands`, at the top of the `for item in self.socket_handler.drain()` loop (after line 113), add a check before the existing command processing:

```python
# Check for directive confirmation before command parsing
raw_text = item.get("original_text", "").strip()
if self._handle_directive_confirmation(raw_text):
    continue
```

**Step 4: Update TronDaemon construction in main() to pass db_conn**

In `main()` (line 463), update:

```python
daemon = TronDaemon(
    config=config, slack=slack, socket_handler=socket_handler,
    registry=registry, tmux_manager=tmux, brain=brain,
    db_conn=conn,
)
```

**Step 5: Add sqlite3 import if not already present**

Check line 1-10 of main.py — `sqlite3` is not imported. It's not needed since we pass the conn object. No import needed.

**Step 6: Stage changes**

Run:
```bash
git add src/tron/main.py
```

Expected: Changes staged.
