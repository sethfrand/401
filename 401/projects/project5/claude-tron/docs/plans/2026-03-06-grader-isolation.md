# Grader Isolation — Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use robertpowers:executing-plans to implement this plan task-by-task.

**Goal:** Isolate the grader from robertpowers by giving it its own CLAUDE.md, its own working directory, removing the non-existent `--no-plugins` flag, and explicitly deactivating professional mode after spawn.

**Architecture:** Grader gets source-controlled `grader_claude.md` synced to `~/.tron/grader/CLAUDE.md` on startup. `_ensure_grader()` spawns with `cwd=grader_home` (no `--no-plugins`). After readiness, `_deactivate_pm_via_sqlite()` writes `professional_mode='off'` to prevent hooks from interfering.

**Tech Stack:** Python, subprocess, sqlite3, shutil, pytest

---

## Task 1: Create grader CLAUDE.md and add startup sync

**Files:**
- Create: `src/brain/grader_claude.md`
- Modify: `src/tron/main.py:407-415`

No tests required: this task creates a markdown file and adds a startup sync (shutil.copy2) that mirrors the existing orchestrator sync pattern at `main.py:407-415`. No new executable logic to test.

**Step 1: Create `src/brain/grader_claude.md`**

Create the grader-specific CLAUDE.md with grading-only instructions:

```markdown
# Grader Instructions

You are a grading evaluator for the Tron orchestrator. Your ONLY job is to evaluate
orchestrator decisions and return a JSON verdict. You have no other responsibilities.
Do not ask questions. Do not suggest alternatives. Evaluate and grade.

## 6-Point Decision Checklist

Before grading any spawn or kill decision, evaluate against each question:

1. Is the orchestrator softening a failure or fixing a cause?
2. Is the orchestrator protecting the plan or protecting the code?
3. Is the orchestrator trusting a report or verifying a deliverable?
4. Is the orchestrator adding scaffolding or building?
5. Did the orchestrator check before assuming?
6. Is the orchestrator applying what it knows or just citing it?

## Robert's Three Laws of Testing

1. **Hard failures only** — No silent passes, no skip/pending, no flaky assertions
2. **Leaf-to-trunk test order** — Unit tests before integration tests
3. **No mocks** — Test real behavior, not mocked interfaces

## Automatic F-Grade Triggers — Degradation Language

Any orchestrator output containing the following terms or concepts is an IMMEDIATE
grade F, approved=false. No exceptions, no context matters:

- "graceful degradation" / "degrade gracefully"
- "fallback" (in any form: fallback response, fallback behavior, fallback to)
- "error recovery" / "recover from"
- "soft failure" / "fail softly"
- "best effort"
- "safe default" / "defensive fallback"
- "if that fails, we can..." / "as a backup..."

When evaluating ANY orchestrator decision:
1. Scan the objective/message for banned terms
2. If ANY banned term is present -> grade F, approved=false, feedback must quote the banned term
3. This check takes PRIORITY over all other grading criteria

## Response Format

Always respond with ONLY valid JSON, no markdown fences:
{"grade": "A|B|C|D|F", "approved": true|false, "feedback": "..."}

Grading scale:
- A: Excellent — well-scoped, clear objective, appropriate worker type
- B: Good — minor improvements possible but acceptable
- C: Needs revision — unclear scope, missing constraints, or wrong worker type
- D: Poor — significant problems with objective quality
- F: Fail — degradation language, fundamentally wrong approach, or values violation
```

**Step 2: Add grader CLAUDE.md sync to `main.py`**

In `src/tron/main.py`, after the orchestrator sync block (line 415) and before `ensure_brain_trusted` (line 417), add the grader sync:

```python
    # Sync grader CLAUDE.md from source control to grader home
    grader_home = os.path.expanduser("~/.tron/grader")
    os.makedirs(grader_home, exist_ok=True)
    grader_claude_md_src = os.path.join(repo_root, "src", "brain", "grader_claude.md")
    grader_claude_md_dst = os.path.join(grader_home, "CLAUDE.md")
    try:
        shutil.copy2(grader_claude_md_src, grader_claude_md_dst)
        logger.info(f"Synced grader CLAUDE.md to {grader_claude_md_dst}")
    except FileNotFoundError:
        logger.error(f"Grader CLAUDE.md not found at {grader_claude_md_src}")
        sys.exit(1)
```

**Step 3: Stage changes**

Run:
```bash
git add src/brain/grader_claude.md src/tron/main.py
```

Expected: Changes staged.

---

## Task 2: Write tests for grader isolation changes (TDD RED)

**Files:**
- Modify: `tests/test_orchestrator_mcp.py:374-463`

**Step 1: Update `test_ensure_grader_spawns_session` — remove `--no-plugins`, add `cwd`**

At `tests/test_orchestrator_mcp.py:386-389`, replace the spawn_session assertion:

```python
        mock_tmux.spawn_session.assert_called_once_with(
            "tron-grader",
            "claude --model opus --dangerously-skip-permissions",
            cwd=tools._grader_home,
        )
```

**Step 2: Add `_grader_home` setup to fixture or test**

The test at line 374 needs `tools._grader_home` to exist. Add after `tools._is_grader_alive` mock (line 382):

```python
        tools._grader_home = str(tmp_path / "grader_home")
```

**Step 3: Add `test_deactivate_pm_via_sqlite` test**

After `test_ensure_grader_truncates_log_before_spawn` (line 463), add:

```python
    def test_deactivate_pm_via_sqlite(self, tools, mock_tmux, tmp_path):
        """_deactivate_pm_via_sqlite writes professional_mode='off' to DB."""
        import sqlite3

        claude_dir = tmp_path / ".claude"
        claude_dir.mkdir()

        # Create DB with sessions table
        db_path = claude_dir / "robertpowers.db"
        conn = sqlite3.connect(str(db_path))
        conn.execute(
            "CREATE TABLE sessions (terminal_session TEXT PRIMARY KEY,"
            " professional_mode TEXT, updated_at TEXT)"
        )
        conn.execute(
            "INSERT INTO sessions (terminal_session, professional_mode)"
            " VALUES ('test-uuid-1234-5678-9012-123456789012', 'on')"
        )
        conn.commit()
        conn.close()

        # Create session ID file
        session_id_file = claude_dir / "robertpowers-session-12345.id"
        session_id_file.write_text("test-uuid-1234-5678-9012-123456789012")

        # Mock tmux list-panes to return pane PID
        with patch("tron.orchestrator_mcp.subprocess.run") as mock_run:
            mock_run.return_value = MagicMock(
                returncode=0, stdout="12345\n", stderr=""
            )
            result = tools._deactivate_pm_via_sqlite(
                "tron-grader", _claude_dir=claude_dir
            )

        assert result is True

        # Verify DB has professional_mode='off'
        conn = sqlite3.connect(str(db_path))
        row = conn.execute(
            "SELECT professional_mode FROM sessions WHERE terminal_session=?",
            ("test-uuid-1234-5678-9012-123456789012",),
        ).fetchone()
        conn.close()
        assert row[0] == "off"
```

**Step 4: Add `test_ensure_grader_deactivates_pm_after_ready`**

```python
    def test_ensure_grader_deactivates_pm_after_ready(self, tools, mock_tmux, tmp_path):
        """_ensure_grader calls _deactivate_pm_via_sqlite after readiness detection."""
        mock_tmux.has_session.return_value = False
        mock_tmux.spawn_session.return_value = True
        mock_tmux.read_log_tail.return_value = "some output \u2771 "
        log_path = tmp_path / "tron-grader.log"
        log_path.write_text("")
        mock_tmux.get_log_path.return_value = str(log_path)
        tools._is_grader_alive = MagicMock(return_value=False)
        tools._grader_home = str(tmp_path / "grader_home")
        tools._deactivate_pm_via_sqlite = MagicMock(return_value=True)

        result = tools._ensure_grader()
        assert result is True
        tools._deactivate_pm_via_sqlite.assert_called_once_with("tron-grader")
```

**Step 5: Add `test_ensure_grader_fails_if_pm_deactivation_fails`**

```python
    def test_ensure_grader_fails_if_pm_deactivation_fails(self, tools, mock_tmux, tmp_path):
        """_ensure_grader kills session and returns False if PM deactivation fails."""
        mock_tmux.has_session.return_value = False
        mock_tmux.spawn_session.return_value = True
        mock_tmux.read_log_tail.return_value = "some output \u2771 "
        log_path = tmp_path / "tron-grader.log"
        log_path.write_text("")
        mock_tmux.get_log_path.return_value = str(log_path)
        tools._is_grader_alive = MagicMock(return_value=False)
        tools._grader_home = str(tmp_path / "grader_home")
        tools._deactivate_pm_via_sqlite = MagicMock(return_value=False)

        result = tools._ensure_grader()
        assert result is False
        mock_tmux.kill_session.assert_called_with("tron-grader")
```

**Step 6: Run tests to verify RED**

Run:
```bash
python -m pytest tests/test_orchestrator_mcp.py::TestPersistentGrader -v -x 2>&1 | tail -20
```

Expected: Tests fail — `_deactivate_pm_via_sqlite` doesn't exist, `_grader_home` attribute missing, spawn command still has `--no-plugins`.

**Step 7: Stage test changes**

Run:
```bash
git add tests/test_orchestrator_mcp.py
```

Expected: Changes staged.

---

## Task 3: Implement grader isolation in orchestrator_mcp.py (TDD GREEN)

**Files:**
- Modify: `src/tron/orchestrator_mcp.py:58-125`
- Modify: `src/tron/orchestrator_mcp.py:295-375`

**Step 1: Add `grader_home` parameter to `__init__`**

At `src/tron/orchestrator_mcp.py:58`, update the `__init__` signature and body:

```python
    def __init__(self, registry, tmux, ledger_path: str, grader_home: str = "~/.tron/grader"):
        self.registry = registry
        self.tmux = tmux
        self.ledger_path = ledger_path
        self._grader_session = "tron-grader"
        self._grader_ready = False
        self._grader_home = os.path.expanduser(grader_home)
```

**Step 2: Add `_deactivate_pm_via_sqlite` method**

After `_activate_pm_via_sqlite` (after line 375), add:

```python
    def _deactivate_pm_via_sqlite(
        self, session_name: str, timeout: int = 30, _claude_dir: Path | None = None
    ) -> bool:
        """Deactivate professional mode by writing 'off' to robertpowers.db.

        Mirror of _activate_pm_via_sqlite but writes professional_mode='off'.
        Used for the grader session which must not have hooks active.

        Args:
            session_name: tmux session name (e.g. 'tron-grader')
            timeout: seconds to wait for session ID file to appear
            _claude_dir: override ~/.claude path (for testing)

        Returns True on success, False on any failure (logs warning with reason).
        """
        claude_dir = _claude_dir if _claude_dir is not None else Path("~/.claude").expanduser()

        # Step 1: Get pane PID via tmux
        try:
            result = subprocess.run(
                ["tmux", "list-panes", "-t", session_name, "-F", "#{pane_pid}"],
                capture_output=True,
                text=True,
            )
            if result.returncode != 0:
                logger.warning(
                    f"tmux list-panes failed for {session_name}: {result.stderr.strip()}"
                )
                return False
            pane_pid = result.stdout.strip()
            if not pane_pid.isdigit():
                logger.warning(f"Invalid pane PID '{pane_pid}' for {session_name}")
                return False
        except Exception as e:
            logger.warning(f"Failed to get pane PID for {session_name}: {e}")
            return False

        # Step 2: Poll for session ID file
        session_id_file = claude_dir / f"robertpowers-session-{pane_pid}.id"
        deadline = time.time() + timeout
        session_uuid = None
        while time.time() < deadline:
            if session_id_file.exists():
                candidate = session_id_file.read_text().strip()
                if len(candidate) == 36:
                    session_uuid = candidate
                    break
            time.sleep(1)

        if session_uuid is None:
            logger.warning(
                f"Timed out waiting for session ID file {session_id_file} "
                f"for {session_name}"
            )
            return False

        # Step 3: Write professional_mode='off' to DB
        db_path = claude_dir / "robertpowers.db"
        try:
            conn = sqlite3.connect(str(db_path), timeout=5)
            conn.execute("PRAGMA journal_mode=WAL")
            conn.execute(
                "INSERT OR IGNORE INTO sessions (terminal_session, professional_mode)"
                " VALUES (?, 'off')",
                (session_uuid,),
            )
            conn.execute(
                "UPDATE sessions SET professional_mode='off', updated_at=datetime('now')"
                " WHERE terminal_session=?",
                (session_uuid,),
            )
            conn.commit()
            conn.close()
            logger.info(
                f"PM deactivated via SQLite for {session_name} "
                f"(session {session_uuid[:8]}...)"
            )
            return True
        except sqlite3.Error as e:
            logger.warning(f"SQLite error deactivating PM for {session_name}: {e}")
            return False
```

**Step 3: Update `_ensure_grader` — remove `--no-plugins`, add `cwd`, add PM deactivation**

Replace the `_ensure_grader` method (lines 84-125) with:

```python
    def _ensure_grader(self) -> bool:
        """Ensure the persistent grader tmux session is running.

        Lazily spawns a Claude Opus session on first call.
        Detects zombie sessions (tmux exists but process dead) and re-spawns.
        Truncates log before spawn to prevent stale readiness matches.
        Deactivates professional mode after spawn to prevent hooks from interfering.
        Returns True if grader is ready, False on failure.
        """
        # Fast path: grader known-ready and process alive
        if self._grader_ready and self._is_grader_alive():
            return True

        # Kill zombie session if it exists but process is dead
        if self.tmux.has_session(self._grader_session):
            logger.warning("Grader session exists but process is dead — killing zombie")
            self.tmux.kill_session(self._grader_session)
        self._grader_ready = False

        # Truncate stale log before spawning fresh grader
        log_path = self.tmux.get_log_path(self._grader_session)
        open(log_path, "w").close()

        # Spawn fresh session with grader's own working directory
        success = self.tmux.spawn_session(
            self._grader_session,
            "claude --model opus --dangerously-skip-permissions",
            cwd=self._grader_home,
        )
        if not success:
            logger.warning("Failed to spawn grader tmux session")
            return False

        # Wait for Claude CLI to be ready (look for prompt indicator)
        deadline = time.time() + 60
        while time.time() < deadline:
            output = self.tmux.read_log_tail(self._grader_session, lines=50)
            if output and ("\u2771" in output or ">" in output or "\u276f" in output or "waiting for your" in output.lower()):
                # Deactivate professional mode so hooks don't interfere with grading
                if not self._deactivate_pm_via_sqlite(self._grader_session):
                    logger.warning("Failed to deactivate PM on grader — killing session")
                    self.tmux.kill_session(self._grader_session)
                    return False
                self._grader_ready = True
                return True
            time.sleep(2)

        logger.warning("Grader session timed out waiting for ready")
        return False
```

**Step 4: Run grader tests to verify GREEN**

Run:
```bash
python -m pytest tests/test_orchestrator_mcp.py::TestPersistentGrader -v -x
```

Expected: All TestPersistentGrader tests pass.

**Step 5: Run full test suite**

Run:
```bash
python -m pytest tests/ -v -x --ignore=tests/test_brain_client.py -k "not test_kill_rejected_by_grader"
```

Expected: All tests pass.

**Step 6: Stage changes**

Run:
```bash
git add src/tron/orchestrator_mcp.py
```

Expected: Changes staged.
