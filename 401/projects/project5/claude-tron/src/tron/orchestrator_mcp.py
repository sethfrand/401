# src/tron/orchestrator_mcp.py
"""MCP server for brain-daemon orchestration.

Replaces the file-based decision protocol with structured MCP tools.
Shares the daemon's SQLite database (WAL mode) for state coordination.

The OrchestratorTools class implements business logic separately from
the MCP transport layer. Tests call OrchestratorTools methods directly;
the FastMCP server wraps them for the brain's Claude Agent SDK session.
"""

from __future__ import annotations

import fcntl
import json
import logging
import os
import sqlite3
import subprocess
import sys
import time
from pathlib import Path

from tron.tmux_manager import _strip_ansi

logger = logging.getLogger("tron.orchestrator_mcp")

WORKER_COMMANDS = {
    "claude-opus": "claude --model opus --dangerously-skip-permissions",
    "claude-sonnet": "claude --model sonnet --dangerously-skip-permissions",
}

VALID_DIRECTIVE_STATUSES = frozenset({
    "pending_confirmation", "confirmed", "rejected", "in_progress", "completed",
})


def _load_avatar_skill() -> str:
    """Load the avatar decision skill from src/brain/avatar_skill.md."""
    skill_path = Path(__file__).parents[1] / "brain" / "avatar_skill.md"
    return skill_path.read_text()


class OrchestratorTools:
    """Business logic for orchestrator MCP tools.

    Holds references to the worker registry, tmux manager, and ledger path.
    All methods are synchronous and raise exceptions on error.
    """

    def __init__(self, registry, tmux, ledger_path: str, grader_home: str = "~/.tron/grader", slack_bot=None, db_conn=None, operator_name: str = "Operator"):
        self.registry = registry
        self.tmux = tmux
        self.ledger_path = ledger_path
        self._grader_session = "tron-grader"
        self._grader_ready = False
        self._grader_home = os.path.expanduser(grader_home)
        self._slack = slack_bot
        self._db = db_conn
        self._operator_name = operator_name

    def _write_brain_contact(self, worker_id: str) -> None:
        """Write brain contact timestamp for daemon to read."""
        worker = self.registry.get_worker(worker_id)
        if not worker:
            return
        contact_path = os.path.join(
            self.tmux.log_dir, f"{worker['tmux_session']}.brain_contact"
        )
        try:
            with open(contact_path, "w") as f:
                f.write(str(time.time()))
        except OSError:
            logger.warning(f"Could not write brain contact file for {worker_id}")

    def _is_grader_alive(self) -> bool:
        """Check if grader tmux session has a live process."""
        if not self.tmux.has_session(self._grader_session):
            return False
        result = subprocess.run(
            ["tmux", "list-panes", "-t", self._grader_session, "-F", "#{pane_pid}"],
            capture_output=True, text=True,
        )
        if result.returncode != 0:
            return False
        pane_pid = result.stdout.strip()
        if not pane_pid:
            return False
        result = subprocess.run(
            ["pgrep", "-P", pane_pid],
            capture_output=True,
        )
        return result.returncode == 0

    def _ensure_grader(self) -> bool:
        """Ensure the persistent grader tmux session is running.

        Lazily spawns a Claude Opus session on first call.
        Detects zombie sessions (tmux exists but process dead) and re-spawns.
        Truncates log before spawn to prevent stale readiness matches.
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

    def _call_grader(self, system_prompt: str, user_prompt: str) -> dict:
        """Send grading prompt to persistent grader worker, read response.

        Sends the prompt to the tron-grader tmux session, polls the log
        for a JSON response, then sends /clear to reset context.

        Returns {"grade": str, "approved": bool, "feedback": str}.
        Falls back to grade F on any error or timeout.
        """
        import re

        if not self._ensure_grader():
            return {"grade": "F", "approved": False, "feedback": "Grader session failed to start"}

        # Capture baseline log output before sending prompt
        baseline = self.tmux.read_log_tail(self._grader_session, lines=200)

        # Send the combined prompt
        combined = f"{system_prompt}\n\n---\n\n{user_prompt}\n\nRespond with ONLY valid JSON, no markdown fences: {{\"grade\": \"A|B|C|D|F\", \"approved\": true|false, \"feedback\": \"...\"}}"
        self.tmux.send_keys(self._grader_session, combined)

        # Poll for JSON response in new log output (120s timeout)
        deadline = time.time() + 120
        while time.time() < deadline:
            current = self.tmux.read_log_tail(self._grader_session, lines=200)

            # Compute delta: new output since baseline
            if current.startswith(baseline):
                delta = current[len(baseline):]
            else:
                # Log was truncated or rotated — search full current output
                delta = current

            # Look for JSON with grade/approved/feedback fields
            json_match = re.search(
                r'\{[^{}]*"grade"\s*:\s*"[ABCDF]"[^{}]*"approved"\s*:\s*(?:true|false)[^{}]*"feedback"\s*:\s*"[^"]*"[^{}]*\}',
                delta,
            )
            if json_match:
                try:
                    result = json.loads(json_match.group())
                    # Send /clear to reset context for next use
                    self.tmux.send_keys(self._grader_session, "/clear")
                    time.sleep(1)
                    return {
                        "grade": result.get("grade", "F"),
                        "approved": result.get("approved", False),
                        "feedback": result.get("feedback", ""),
                    }
                except json.JSONDecodeError:
                    # Grader emitted invalid JSON (e.g. unescaped quotes in feedback)
                    # Extract fields individually via targeted regex
                    raw = json_match.group()
                    grade_m = re.search(r'"grade"\s*:\s*"([ABCDF])"', raw)
                    approved_m = re.search(r'"approved"\s*:\s*(true|false)', raw)
                    feedback_m = re.search(r'"feedback"\s*:\s*"(.*)"', raw, re.DOTALL)
                    if grade_m and approved_m:
                        self.tmux.send_keys(self._grader_session, "/clear")
                        time.sleep(1)
                        return {
                            "grade": grade_m.group(1),
                            "approved": approved_m.group(1) == "true",
                            "feedback": feedback_m.group(1) if feedback_m else "",
                        }

            time.sleep(2)

        # Timeout — send /clear anyway to avoid stale context
        self.tmux.send_keys(self._grader_session, "/clear")
        logger.warning("Grader timed out after 120s")
        return {"grade": "F", "approved": False, "feedback": "Grader timed out after 120s"}

    def get_operator_messages(self, limit: int = 20, hours_back: float = 24) -> list[dict]:
        """Read recent Slack messages from the operator (non-bot messages).

        Returns a list of message dicts with keys: text, ts, user.
        Returns [] if Slack is unavailable or not configured.
        """
        if self._slack is None:
            return []
        return self._slack.search_operator_messages(limit=limit, hours_back=hours_back)


    def submit_directive(self, source_ts: str, source_text: str, interpretation: str) -> dict:
        """Submit a new directive for the operator's confirmation.

        Inserts a row into the directives table and posts to Slack for confirmation.
        Returns dict with id and status.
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

        Returns list of directive dicts ordered by created_at descending.
        """
        if self._db is None:
            raise RuntimeError("Database connection required for directive operations")
        if status:
            rows = self._db.execute(
                "SELECT * FROM directives WHERE status=? ORDER BY created_at DESC", (status,),
            ).fetchall()
        else:
            rows = self._db.execute("SELECT * FROM directives ORDER BY created_at DESC").fetchall()
        return [dict(row) for row in rows]

    def update_directive_status(self, directive_id: int, status: str) -> dict:
        """Update a directive's status.

        Validates the status value and that the directive exists.
        Returns the updated directive dict.
        """
        if self._db is None:
            raise RuntimeError("Database connection required for directive operations")
        if status not in VALID_DIRECTIVE_STATUSES:
            raise ValueError(f"Invalid status '{status}'. Must be one of: {', '.join(sorted(VALID_DIRECTIVE_STATUSES))}")
        row = self._db.execute("SELECT * FROM directives WHERE id=?", (directive_id,)).fetchone()
        if row is None:
            raise ValueError(f"Directive {directive_id} not found")
        self._db.execute(
            "UPDATE directives SET status=?, updated_at=datetime('now') WHERE id=?", (status, directive_id),
        )
        self._db.commit()
        updated = self._db.execute("SELECT * FROM directives WHERE id=?", (directive_id,)).fetchone()
        return dict(updated)

    def debug_slack_connection(self) -> dict:
        """Diagnose Slack connectivity issues.

        Returns diagnostic dict with reachability, message counts, and sample data.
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
            diag = {
                "reachable": True,
                "total_messages": len(messages),
                "user_messages": len(user_msgs),
                "bot_messages": len(bot_msgs),
                "sample_keys": list(messages[0].keys()) if messages else [],
            }
            # Search API diagnostics
            if getattr(self._slack, "_user_client", None):
                diag["search_api_available"] = True
                diag["search_operator_user_id"] = getattr(self._slack, "_operator_user_id", "")
                try:
                    search_result = self._slack._user_client.search_messages(
                        query=f"in:<#{self._slack._channel_id}>", count=5
                    )
                    diag["search_messages_count"] = len(
                        search_result.get("messages", {}).get("matches", [])
                    )
                except Exception as e:
                    diag["search_messages_count"] = 0
                    diag["search_error"] = str(e)
            else:
                diag["search_api_available"] = False
            return diag
        except Exception as e:
            return {"reachable": True, "error": f"API call failed: {e}"}

    def ensure_worker_trusted(self, repo: str) -> None:
        """Ensure a worker's repo directory is trusted in ~/.claude.json.

        Reads ~/.claude.json, checks if repo has hasTrustDialogAccepted=true,
        adds a minimal project entry if missing, and writes back with file locking.
        Defensive: logs warnings and continues on any failure.
        """
        claude_json_path = os.path.expanduser("~/.claude.json")
        abs_cwd = os.path.abspath(repo)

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
                    logger.info(f"Worker directory already trusted: {abs_cwd}")
                    return

                project["hasTrustDialogAccepted"] = True
                project.setdefault("allowedTools", [])
                projects[abs_cwd] = project
                data["projects"] = projects

                f.seek(0)
                f.truncate()
                json.dump(data, f, indent=2)
                logger.info(f"Added trust entry for worker directory: {abs_cwd}")
        except FileNotFoundError:
            logger.warning(f"{claude_json_path} not found — cannot pre-trust worker directory")
        except OSError as e:
            logger.warning(f"Could not update {claude_json_path}: {e}")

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

    def _wait_for_ready(self, session_name: str, timeout: int = 30) -> bool:
        """Poll tmux log until the worker is ready or timeout exceeded.

        Returns True if a ready indicator ("robertpowers v") is found,
        False if the timeout is exceeded without seeing one.
        Dismisses trust dialogs by sending Enter if detected.
        """
        deadline = time.time() + timeout
        while time.time() < deadline:
            output = self.tmux.read_log_tail(session_name, lines=50)
            if output:
                lower = output.lower()
                if "trust this folder" in lower:
                    self.tmux.send_keys(session_name, "")
                if "robertpowers v" in output:
                    return True
            time.sleep(1)
        return False

    def _wait_for_pm_activation(self, session_name: str, timeout: int = 30) -> bool:
        """Poll tmux log until Professional Mode: ON is confirmed or timeout.

        Returns True if PM activation confirmed, False on timeout.
        Dismisses trust dialogs by sending Enter if detected.
        Logs each poll cycle at DEBUG level for post-mortem analysis.
        """
        deadline = time.time() + timeout
        while time.time() < deadline:
            output = self.tmux.read_log_tail(session_name, lines=50)
            if output:
                lower = output.lower()
                if "trust this folder" in lower:
                    self.tmux.send_keys(session_name, "")
                if "Professional Mode: ON" in output:
                    logger.info(f"PM activation confirmed for {session_name}")
                    return True
                logger.debug(f"PM poll [{session_name}]: {output[-80:].strip()}")
            time.sleep(1)
        return False

    def _activate_pm_via_sqlite(
        self, session_name: str, timeout: int = 30, _claude_dir: Path | None = None
    ) -> bool:
        """Activate professional mode by writing directly to robertpowers.db.

        Gets the tmux pane PID, reads the session ID file written by the Claude
        CLI during init, and writes professional_mode='on' to the sessions table.

        Args:
            session_name: tmux session name (e.g. 'tron-w1')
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

        # Step 3: Write professional_mode='on' to DB
        db_path = claude_dir / "robertpowers.db"
        try:
            conn = sqlite3.connect(str(db_path), timeout=5)
            conn.execute("PRAGMA journal_mode=WAL")
            conn.execute(
                "INSERT OR IGNORE INTO sessions (terminal_session, professional_mode)"
                " VALUES (?, 'on')",
                (session_uuid,),
            )
            conn.execute(
                "UPDATE sessions SET professional_mode='on', updated_at=datetime('now')"
                " WHERE terminal_session=?",
                (session_uuid,),
            )
            conn.commit()
            conn.close()
            logger.info(
                f"PM activated via SQLite for {session_name} "
                f"(session {session_uuid[:8]}...)"
            )
            return True
        except sqlite3.Error as e:
            logger.warning(f"SQLite error activating PM for {session_name}: {e}")
            return False

    def _deactivate_pm_via_sqlite(
        self, session_name: str, timeout: int = 30, _claude_dir: Path | None = None
    ) -> bool:
        """Deactivate professional mode by writing 'off' to robertpowers.db.

        Mirror of _activate_pm_via_sqlite but writes professional_mode='off'.
        Used for the grader session which must not have hooks active.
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

    def spawn_worker(
        self,
        worker_id: str,
        worker_type: str,
        repo: str,
        objective: str,
        allowed_paths: list[str] | None = None,
        model_name: str = "",
    ) -> str | dict:
        """Spawn a new worker with the given objective."""
        # Inline grader enforcement — MCP grades automatically
        avatar_skill = _load_avatar_skill().replace("{OPERATOR_NAME}", self._operator_name)
        system_prompt = f"""{avatar_skill}

You are grading a spawn_worker decision. Respond with valid JSON only — no markdown, no explanation:
{{"grade": "A|B|C|D|F", "approved": true|false, "feedback": "specific feedback"}}

Grading criteria:
- A: Specific objective (file paths, success criteria, constraints), correct worker type. approved=true
- B: Minor issues but fundamentally sound. approved=true
- C: Missing constraints, weak objective, vague success criteria. approved=false
- D: Significant problems — wrong approach, scaffolding thinking. approved=false
- F: Fundamentally wrong — violates {self._operator_name}'s principles. approved=false"""

        user_prompt = f"""Evaluate this spawn decision:

worker_id: {worker_id}
worker_type: {worker_type}
repo: {repo}
objective: {objective}

Does this objective meet {self._operator_name}'s standards? Is the worker type appropriate?"""

        grade_result = self._call_grader(system_prompt, user_prompt)
        if not grade_result["approved"]:
            return {
                "error": f"Spawn rejected by grader (grade {grade_result['grade']}). {grade_result['feedback']}",
                "action": "revise objective and try again",
            }
        logger.info(f"Grader approved spawn for '{worker_id}' (grade {grade_result['grade']})")

        # Handle ollama dynamic command construction
        if worker_type == "ollama":
            if not model_name:
                return {"error": "Cannot spawn ollama worker — model_name is required"}

            # Enforce ollama singleton (hard enforcement)
            running_ollama = self.registry.get_running_workers_by_type("ollama")
            if running_ollama:
                raise ValueError(
                    f"Ollama worker slot occupied by '{running_ollama[0]['id']}'. "
                    f"Wait for completion or use claude-opus/claude-sonnet."
                )

            cmd = f"ollama launch claude --model {model_name} -- --dangerously-skip-permissions"
        elif worker_type in WORKER_COMMANDS:
            cmd = WORKER_COMMANDS[worker_type]
        else:
            raise ValueError(
                f"Invalid worker type '{worker_type}'. "
                f"Supported: ollama, {', '.join(WORKER_COMMANDS.keys())}"
            )

        # Inject worker ID for stop hook completion detection
        cmd = f"TRON_WORKER_ID={worker_id} {cmd}"

        session_name = f"tron-{worker_id}"

        # Stage 0: ensure CLAUDE.md exists for clean PM activation
        self._ensure_claude_md(repo)

        # Stage 1: ensure trust
        self.ensure_worker_trusted(repo)

        # Stage 2: spawn tmux session
        success = self.tmux.spawn_session(session_name, cmd, cwd=repo)
        if not success:
            raise RuntimeError(
                f"Failed to spawn tmux session for worker '{worker_id}'"
            )

        # Stage 3: wait for ready
        self._wait_for_ready(session_name, timeout=30)

        # Stages 4-5: activate professional mode via direct SQLite write
        if not self._activate_pm_via_sqlite(session_name, timeout=30):
            return {"error": f"Professional mode activation failed (SQLite write) for worker '{worker_id}'"}

        # Stage 6: send objective
        self.registry.register_worker(worker_id, worker_type, session_name, repo=repo, description=objective)
        self.tmux.send_keys(session_name, objective)
        self.registry.log_event(
            "worker_spawned",
            worker_id=worker_id,
            details={
                "type": worker_type,
                "repo": repo,
                "objective": objective,
                "allowed_paths": allowed_paths,
                "model_name": model_name,
            },
        )

        return f"Worker '{worker_id}' spawned ({worker_type}) in {repo}"

    def approve_plan(self, worker_id: str, rationale: str) -> str:
        """Approve a worker's plan with documented rationale."""
        worker = self.registry.get_worker(worker_id)
        if not worker:
            raise ValueError(f"Worker '{worker_id}' not found")

        session_name = f"tron-{worker_id}"
        if not self.tmux.has_session(session_name):
            self.registry.update_worker_status(worker_id, "failed")
            raise RuntimeError(f"Worker '{worker_id}' tmux session is dead")

        self.tmux.send_keys(session_name, "yes")
        self.registry.log_event(
            "plan_approved",
            worker_id=worker_id,
            details={"rationale": rationale},
        )

        return f"Plan approved for '{worker_id}'. Rationale: {rationale}"

    def reject_plan(self, worker_id: str, reason: str) -> str:
        """Reject a worker's plan with documented reason."""
        worker = self.registry.get_worker(worker_id)
        if not worker:
            raise ValueError(f"Worker '{worker_id}' not found")

        session_name = f"tron-{worker_id}"
        if not self.tmux.has_session(session_name):
            self.registry.update_worker_status(worker_id, "failed")
            raise RuntimeError(f"Worker '{worker_id}' tmux session is dead")

        self.tmux.send_keys(session_name, f"no: {reason}")
        self.registry.log_event(
            "plan_rejected",
            worker_id=worker_id,
            details={"reason": reason},
        )

        return f"Plan rejected for '{worker_id}'. Reason: {reason}"

    def send_to_worker(self, worker_id: str, message: str) -> str | dict:
        """Send a message to a running worker."""
        worker = self.registry.get_worker(worker_id)
        if not worker:
            raise ValueError(f"Worker '{worker_id}' not found")

        session_name = f"tron-{worker_id}"
        if not self.tmux.has_session(session_name):
            self.registry.update_worker_status(worker_id, "failed")
            raise RuntimeError(f"Worker '{worker_id}' tmux session is dead")

        # Inline grader enforcement — MCP grades automatically
        avatar_skill = _load_avatar_skill()
        system_prompt = f"""{avatar_skill}

You are grading a send_to_worker message. Respond with valid JSON only — no markdown, no explanation:
{{"grade": "A|B|C|D|F", "approved": true|false, "feedback": "specific feedback"}}

Grading criteria:
- A: Message answers the worker's question appropriately within the robertpowers workflow. approved=true
- B: Minor issues but does not contradict the workflow. approved=true
- C: Vague or unhelpful guidance but not harmful. approved=false
- D: Micromanages implementation (provides code) instead of answering at the right workflow level. approved=false
- F: Contradicts the robertpowers workflow — tells worker to skip stages, bypass professional mode, or avoid design/planning. approved=false

Automatic F-grade triggers (in addition to avatar_skill banned terms):
- Telling a worker to skip brainstorming, design, or planning
- Telling a worker a design doc is not needed
- Telling a worker to "just make the change" or edit files directly
- Providing implementation code instead of answering design/planning questions
- Any instruction that would cause the worker to bypass professional mode hooks"""

        user_prompt = f"""Evaluate this message being sent to worker '{worker_id}':

{message}

Does this message respect the robertpowers workflow? Would it block or misdirect the worker?"""

        grade_result = self._call_grader(system_prompt, user_prompt)
        if not grade_result["approved"]:
            return {
                "error": f"Message rejected by grader (grade {grade_result['grade']}). {grade_result['feedback']}",
                "action": "revise message and try again",
            }
        logger.info(f"Grader approved message to '{worker_id}' (grade {grade_result['grade']})")

        self.tmux.send_keys(session_name, message)
        self.registry.log_event(
            "message_sent",
            worker_id=worker_id,
            details={"message": message},
        )
        self._write_brain_contact(worker_id)

        return f"Message sent to '{worker_id}'"

    def update_ledger(self, objective: str, tasks: list[dict]) -> str:
        """Update the task ledger with current objective and tasks."""
        ledger = {"objective": objective, "tasks": tasks}
        Path(self.ledger_path).parent.mkdir(parents=True, exist_ok=True)
        with open(self.ledger_path, "w") as f:
            json.dump(ledger, f, indent=2)
        return f"Ledger updated: {len(tasks)} tasks"

    def get_task_ledger(self) -> dict:
        """Read the current task ledger."""
        try:
            with open(self.ledger_path) as f:
                return json.load(f)
        except FileNotFoundError:
            return {"objective": None, "tasks": []}

    def get_worker_status(self, worker_id: str | None = None) -> dict | list[dict]:
        """Get status of a specific worker or all running workers."""
        if worker_id:
            worker = self.registry.get_worker(worker_id)
            if not worker:
                raise ValueError(f"Worker '{worker_id}' not found")
            self._write_brain_contact(worker_id)
            return dict(worker)

        workers = self.registry.get_running_workers()
        result = []
        for w in workers:
            w_dict = dict(w)
            w_dict["tmux_alive"] = self.tmux.has_session(w["tmux_session"])
            result.append(w_dict)
        return result

    def get_worker_log(self, worker_id: str, lines: int = 50) -> str:
        """Read the last N lines of a worker's log."""
        session_name = f"tron-{worker_id}"
        try:
            result = self.tmux.capture_pane(session_name, lines=lines)
            self._write_brain_contact(worker_id)
            return result
        except subprocess.CalledProcessError:
            pass
        log_path = self.tmux.get_log_path(session_name)
        try:
            with open(log_path) as f:
                all_lines = f.readlines()
            self._write_brain_contact(worker_id)
            return _strip_ansi("".join(all_lines[-lines:]))
        except FileNotFoundError:
            raise ValueError(f"No log file found for worker '{worker_id}'")

    def kill_worker(self, worker_id: str, original_objective: str = "", evidence: str = "") -> str | dict:
        """Kill a worker's tmux session and mark it completed."""
        # Inline grader enforcement — MCP grades automatically
        if original_objective and evidence:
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

            grade_result = self._call_grader(system_prompt, user_prompt)
            if not grade_result["approved"]:
                return {
                    "error": f"Kill rejected by grader (grade {grade_result['grade']}). {grade_result['feedback']}",
                    "action": "send worker back to finish, then try again with updated evidence",
                }
            logger.info(f"Grader approved kill for '{worker_id}' (grade {grade_result['grade']})")
        else:
            logger.warning(f"kill_worker called without objective/evidence for '{worker_id}' — skipping grader")

        session_name = f"tron-{worker_id}"
        self.tmux.kill_session(session_name)
        self.registry.update_worker_status(worker_id, "completed")
        self.registry.log_event("worker_finished", worker_id=worker_id)
        return f"Worker {worker_id} killed and marked completed."


def _create_mcp_server(tools: OrchestratorTools):
    """Create and configure the FastMCP server wrapping OrchestratorTools."""
    from mcp.server.fastmcp import FastMCP

    mcp = FastMCP("orchestrator")

    @mcp.tool()
    def spawn_worker(
        worker_id: str,
        worker_type: str,
        repo: str,
        objective: str,
        allowed_paths: list[str] | None = None,
        model_name: str = "",
    ) -> str:
        """Spawn a new worker with the given objective."""
        result = tools.spawn_worker(
            worker_id, worker_type, repo, objective,
            allowed_paths, model_name,
        )
        if isinstance(result, dict):
            return json.dumps(result)
        return result

    @mcp.tool()
    def approve_plan(worker_id: str, rationale: str) -> str:
        """Approve a worker's plan with documented rationale."""
        return tools.approve_plan(worker_id, rationale)

    @mcp.tool()
    def reject_plan(worker_id: str, reason: str) -> str:
        """Reject a worker's plan with documented reason."""
        return tools.reject_plan(worker_id, reason)

    @mcp.tool()
    def send_to_worker(worker_id: str, message: str) -> str | dict:
        """Send a message to a running worker."""
        return tools.send_to_worker(worker_id, message)

    @mcp.tool()
    def update_ledger(objective: str, tasks: list[dict]) -> str:
        """Update the task ledger with current objective and tasks."""
        return tools.update_ledger(objective, tasks)

    @mcp.tool()
    def get_task_ledger() -> str:
        """Read the current task ledger."""
        return json.dumps(tools.get_task_ledger(), indent=2)

    @mcp.tool()
    def get_worker_status(worker_id: str | None = None) -> str:
        """Get status of a specific worker or all running workers."""
        result = tools.get_worker_status(worker_id)
        return json.dumps(result, indent=2, default=str)

    @mcp.tool()
    def get_worker_log(worker_id: str, lines: int = 50) -> str:
        """Read the last N lines of a worker's log."""
        return tools.get_worker_log(worker_id, lines)

    @mcp.tool()
    def kill_worker(worker_id: str, original_objective: str = "", evidence: str = "") -> str:
        """Kill a worker's tmux session and mark it completed. Use after reviewing worker log."""
        result = tools.kill_worker(worker_id, original_objective, evidence)
        if isinstance(result, dict):
            return json.dumps(result)
        return result

    @mcp.tool()
    def get_operator_messages(limit: int = 20, hours_back: float = 24) -> str:
        """Read recent Slack messages from the operator (non-bot messages from the channel).

        Args:
            limit: Maximum number of messages to return (default 20).
            hours_back: How far back to look in hours (default 24).

        Returns JSON array of messages with keys: text, ts, user.
        Returns empty array if Slack is unavailable or not configured.
        """
        return json.dumps(tools.get_operator_messages(limit, hours_back), indent=2)

    @mcp.tool()
    def submit_directive(source_ts: str, source_text: str, interpretation: str) -> str:
        """Submit a new directive for the operator's confirmation.

        Args:
            source_ts: Slack message timestamp of the original message.
            source_text: The operator's original message text.
            interpretation: Your interpretation of what the operator wants done.

        Returns JSON with directive id and status.
        """
        return json.dumps(tools.submit_directive(source_ts, source_text, interpretation))

    @mcp.tool()
    def get_directives(status: str | None = None) -> str:
        """Retrieve directives, optionally filtered by status.

        Args:
            status: Filter by status (pending_confirmation, confirmed, rejected, in_progress, completed).
                    If None, returns all directives.

        Returns JSON array of directive dicts.
        """
        return json.dumps(tools.get_directives(status), indent=2)

    @mcp.tool()
    def update_directive_status(directive_id: int, status: str) -> str:
        """Update a directive's status.

        Args:
            directive_id: ID of the directive to update.
            status: New status (pending_confirmation, confirmed, rejected, in_progress, completed).

        Returns JSON of the updated directive.
        """
        return json.dumps(tools.update_directive_status(directive_id, status))

    @mcp.tool()
    def debug_slack_connection() -> str:
        """Diagnose Slack connectivity issues.

        Returns JSON with reachability status, message counts, and sample data.
        Use when get_robert_messages returns empty to investigate why.
        """
        return json.dumps(tools.debug_slack_connection(), indent=2)

    return mcp


def main():
    """Entry point when run as MCP server subprocess."""
    from tron.db import init_db
    from tron.worker_registry import WorkerRegistry
    from tron.tmux_manager import TmuxManager

    db_path = sys.argv[1] if len(sys.argv) > 1 else "data/db/tron.db"
    log_dir = os.environ.get("TRON_LOG_DIR", "/tmp/tron-logs")
    ledger_path = os.environ.get("TRON_LEDGER_PATH", "/tmp/tron/task-ledger.json")

    conn = init_db(db_path)
    registry = WorkerRegistry(conn)
    tmux = TmuxManager(log_dir=log_dir)

    slack_token = os.environ.get("SLACK_BOT_TOKEN", "")
    slack_channel = os.environ.get("SLACK_CHANNEL_ID", "")
    slack_bot = None
    if slack_token and slack_channel:
        from tron.slack_interface import SlackBot
        user_token = os.environ.get("SLACK_USER_TOKEN", "")
        operator_user_id = os.environ.get("SLACK_OPERATOR_USER_ID", "") or os.environ.get("SLACK_ROBERT_USER_ID", "")
        slack_bot = SlackBot(slack_token, slack_channel, user_token=user_token, operator_user_id=operator_user_id)

    operator_name = os.environ.get("OPERATOR_NAME", "Operator")
    tools = OrchestratorTools(registry, tmux, ledger_path, slack_bot=slack_bot, db_conn=conn, operator_name=operator_name)

    mcp = _create_mcp_server(tools)
    mcp.run()


if __name__ == "__main__":
    main()
