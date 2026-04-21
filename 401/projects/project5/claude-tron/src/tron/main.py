# src/tron/main.py
"""Main entry point and loop for the Tron daemon."""

from __future__ import annotations

import fcntl
import json
import logging
import os
import re
import signal
import sqlite3
import subprocess
import sys
import time
from pathlib import Path

from tron.config import load_config
from tron.slack_interface import SlackBot
from tron.slack_commands import SlackSocketHandler, format_help_text
from tron.db import init_db
from tron.tmux_manager import TmuxManager
from tron.brain_client import BrainClient
from tron.worker_registry import WorkerRegistry
from tron.protocol import read_pending_decisions, read_task_ledger, write_decision
from tron.notifications import (
    format_worker_spawned, format_worker_completed, format_worker_failed,
    format_worker_idle, format_worker_checkin,
    format_heartbeat, format_brain_restarted, format_brain_circuit_breaker,
    format_objective_received,
    format_task_progress, format_plan_ready, format_blocked,
)

logger = logging.getLogger("tron")

WORKER_COMMANDS = {
    "claude-opus": "claude --model opus --dangerously-skip-permissions",
    "claude-sonnet": "claude --model sonnet --dangerously-skip-permissions",
}

CHECKIN_CADENCE = {
    "idle": 60,
    "undecided": 60,
    "brainstorming": 120,
    "debugging": 120,
    "design_ready": 120,
    "design_marked_for_use": 120,
    "writing_plans": 300,
    "plan_ready": 300,
    "final_plan_prep": 300,
    "executing": 600,
    "reviewing": 600,
    "execution_complete": 120,
}
DEFAULT_CADENCE = 300

PROMPT_PATTERNS = [
    "AskUserQuestion",
    "Submit answers",
    "options:",
    "Which approach",
    "How would you like",
    "question:",
    re.compile(r"^\s*[1-4]\.", re.MULTILINE),
]

_daemon = None


def _substitute_prompt(text: str, config: dict) -> str:
    """Replace template placeholders in brain prompt text with config values."""
    text = text.replace("{OPERATOR_NAME}", config.get("operator_name", "Operator"))
    text = text.replace("{AUTONOMY_LEVEL}", str(config.get("autonomy_level", "3")))
    return text


def _handle_shutdown(signum, frame):
    logger.info(f"Received signal {signum}, shutting down...")
    if _daemon:
        _daemon.shutdown()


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


class TronDaemon:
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
        self._last_checkin_sent: dict[str, float] = {}
        self._claude_dir: Path | None = None

    def shutdown(self):
        self._running = False

    def poll_slack_commands(self):
        """Drain and process Slack commands."""
        if not self.socket_handler:
            return
        for item in self.socket_handler.drain():
            # Check for directive confirmation before command parsing
            raw_text = item.get("original_text", "").strip()
            if self._handle_directive_confirmation(raw_text):
                continue
            parsed = item["parsed"]
            cmd_type = parsed["type"]
            logger.info(f"Slack command: {item.get('original_text', cmd_type)}")

            if cmd_type == "help":
                self.slack.post_message(format_help_text())
            elif cmd_type == "status":
                self._handle_status()
            elif cmd_type == "stop":
                self.slack.post_message("Stopping all work and shutting down.")
                self.shutdown()
            elif cmd_type == "pause":
                self._paused = True
                self.slack.post_message("Paused. No new work will be started.")
            elif cmd_type == "resume":
                self._paused = False
                self.slack.post_message("Resumed.")
            elif cmd_type == "message":
                text = parsed.get("text", "")
                self.brain.send_message(text)
                self.slack.post_message(f"Forwarded to brain: {text}")
            elif cmd_type == "detail":
                self._handle_detail(parsed)
            elif cmd_type == "log":
                self._handle_log(parsed)
            elif cmd_type == "objective":
                text = parsed.get("text", "")
                obj_id = self.registry.create_objective(text)
                self.slack.post_message(format_objective_received(text))
                self.brain.send_message(f"NEW OBJECTIVE: {text}")
                self.registry.log_event("objective_received", details={"text": text, "id": obj_id})
            elif cmd_type == "approve":
                worker_id = parsed.get("target", "")
                write_decision(self._decisions_dir, {"action": "approve_plan", "worker_id": worker_id})
                self.slack.post_message(f"Approval queued for `{worker_id}`.")
            elif cmd_type == "reject":
                worker_id = parsed.get("target", "")
                write_decision(self._decisions_dir, {"action": "reject_plan", "worker_id": worker_id, "reason": "User rejected via Slack"})
                self.slack.post_message(f"Rejection queued for `{worker_id}`.")
            else:
                self.slack.post_message(f"Command `{cmd_type}` acknowledged (not yet implemented).")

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
            operator = self.config.get("operator_name", "Operator")
            self.brain.send_message(f"Directive #{directive_id} confirmed by {operator}: {interpretation}")
        else:
            self._db.execute(
                "UPDATE directives SET status='rejected', updated_at=datetime('now') WHERE id=?",
                (directive_id,),
            )
            self._db.commit()
            self.slack.post_message(f"Directive #{directive_id} rejected.")
        return True

    def poll_brain_responses(self):
        """Drain brain responses and post to Slack."""
        for text in self.brain.get_pending_responses():
            logger.info(f"Brain response: {text[:100]}...")
            if len(text) > 39000:
                chunks = [text[i:i+39000] for i in range(0, len(text), 39000)]
                for chunk in chunks:
                    self.slack.post_message(f"*Brain:* {chunk}")
            else:
                self.slack.post_message(f"*Brain:* {text}")

    def _handle_status(self):
        running = self.registry.get_running_workers()
        obj = self.registry.get_active_objective()
        ledger = read_task_ledger(self._ledger_path)
        progress = f"{ledger['current_task']}/{ledger['total_tasks']}" if ledger else "N/A"
        status_lines = [
            "*Tron Status*",
            f"State: {'paused' if self._paused else 'running'}",
            f"Workers: {len(running)} active",
            f"Brain: {'alive' if self.brain.is_alive() else 'dead/stale'}",
            f"Objective: {obj['text'] if obj else 'none'}",
            f"Progress: {progress}",
        ]
        self.slack.post_message("\n".join(status_lines))

    def check_brain(self):
        """Check brain health, restart if needed."""
        if self._brain_paused:
            return
        if not self.brain.needs_restart():
            return
        if self.brain.circuit_breaker_tripped():
            self._brain_paused = True
            self.slack.post_message(format_brain_circuit_breaker(
                self.brain.restart_count,
                self.brain.max_restarts,
                self.brain.restart_window_seconds,
            ))
            logger.error(
                f"Brain circuit breaker tripped: {self.brain.restart_count} restarts. "
                f"Brain paused until manual intervention."
            )
            return
        repo_root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
        brain_cwd = os.path.expanduser(self.config.get("brain_cwd", "~/.tron/brain"))
        os.makedirs(brain_cwd, exist_ok=True)
        prompt_path = self.config.get("brain_prompt_path") or os.path.join(repo_root, "src", "brain", "system_prompt.md")
        try:
            with open(prompt_path) as f:
                system_prompt = _substitute_prompt(f.read(), self.config)
        except FileNotFoundError:
            logger.error(f"Brain system prompt not found: {prompt_path}")
            return
        success = self.brain.restart(system_prompt, cwd=brain_cwd)
        if success:
            self.slack.post_message(format_brain_restarted(self.brain.restart_count))
            logger.info("Brain restarted fresh (compaction not possible)")

    def process_brain_decisions(self):
        """Read and act on brain decision files."""
        decisions = read_pending_decisions(self._decisions_dir)
        for decision in decisions:
            action = decision.get("action")
            logger.info(f"Brain decision: {action}")
            self.registry.log_event("brain_decision", details=decision)

            if action == "spawn_worker":
                self._handle_spawn_worker(decision)
            elif action == "approve_plan":
                worker_id = decision.get("worker_id", "")
                self.tmux.send_keys(f"tron-{worker_id}", "yes")
                self.slack.post_message(f"Approved plan for `{worker_id}`.")
            elif action == "reject_plan":
                worker_id = decision.get("worker_id", "")
                reason = decision.get("reason", "No reason given")
                self.tmux.send_keys(f"tron-{worker_id}", f"no: {reason}")
                self.slack.post_message(f"Rejected plan for `{worker_id}`: {reason}")
            elif action == "send_to_worker":
                worker_id = decision.get("worker_id", "")
                message = decision.get("message", "")
                self.tmux.send_keys(f"tron-{worker_id}", message)

    def _wait_for_ready(self, session_name: str, timeout: int = 30) -> bool:
        """Poll tmux log until the worker is ready or timeout exceeded.

        Returns True if a ready indicator ("robertpowers v") is found,
        False if the timeout is exceeded without seeing one.
        Dismisses trust dialogs by sending Enter if detected.
        """
        deadline = time.time() + timeout
        while time.time() < deadline:
            output = self.tmux.read_log_tail(session_name, lines=20)
            if output:
                lower = output.lower()
                if "trust this folder" in lower:
                    self.tmux.send_keys(session_name, "")
                if "robertpowers v" in output:
                    return True
            time.sleep(1)
        return False

    def _handle_spawn_worker(self, decision: dict):
        """Spawn a worker from a brain decision."""
        worker_id = decision.get("worker_id", "")
        worker_type = decision.get("type", "claude-sonnet")
        repo = decision.get("repo", "")
        objective = decision.get("objective", "")
        model_name = decision.get("model_name", "")
        session_name = f"tron-{worker_id}"

        # Handle ollama dynamic command construction
        if worker_type == "ollama":
            if not model_name:
                self.slack.post_message(
                    f"Cannot spawn ollama worker `{worker_id}` — model_name is required."
                )
                return

            # Enforce ollama singleton
            existing = self.registry.get_running_workers_by_type("ollama")
            if existing:
                self.slack.post_message(
                    f"Local LLM worker slot occupied by `{existing[0]['id']}`. "
                    f"Wait for completion or use claude-opus/claude-sonnet."
                )
                return

            cmd = f"ollama launch claude --model {model_name} -- --dangerously-skip-permissions"
        elif worker_type in WORKER_COMMANDS:
            cmd = WORKER_COMMANDS[worker_type]
        else:
            self.slack.post_message(
                f"Unknown worker type `{worker_type}`. "
                f"Supported: ollama, {', '.join(WORKER_COMMANDS.keys())}"
            )
            return

        # Inject worker ID for stop hook completion detection
        cmd = f"TRON_WORKER_ID={worker_id} {cmd}"

        # Stage 1: ensure trust
        ensure_brain_trusted(repo)

        # Stage 2: spawn tmux session
        success = self.tmux.spawn_session(session_name, cmd, cwd=repo)
        if not success:
            self.slack.post_message(f"Failed to spawn worker `{worker_id}`.")
            return

        # Stage 3: wait for ready
        self._wait_for_ready(session_name, timeout=30)

        # Stage 4: activate professional mode
        self.tmux.send_keys(session_name, "/activate-professional-mode")

        # Stage 5: wait for professional mode
        self._wait_for_ready(session_name, timeout=15)

        # Stage 6: register and send objective
        self.registry.register_worker(worker_id, worker_type, session_name, repo=repo, description=objective)
        self.tmux.send_keys(session_name, objective)
        self.slack.post_message(format_worker_spawned(worker_id, worker_type, repo, objective))
        self.registry.log_event("worker_spawned", worker_id=worker_id, details=decision)

    def _get_worker_workflow_stage(
        self, session_name: str, _claude_dir: Path | None = None
    ) -> str | None:
        """Read worker's workflow stage from robertpowers.db.

        Follows the pane_pid → session_id file → DB query pattern.
        Returns the workflow_stage string, or None if any step fails.
        """
        claude_dir = _claude_dir if _claude_dir is not None else Path("~/.claude").expanduser()

        # Step 1: Get pane PID
        pane_pid = self.tmux.list_pane_pid(session_name)
        if not pane_pid:
            return None

        # Step 2: Read session ID file
        session_id_file = claude_dir / f"robertpowers-session-{pane_pid}.id"
        if not session_id_file.exists():
            return None
        session_id = session_id_file.read_text().strip()
        if len(session_id) != 36:
            return None

        # Step 3: Query DB for workflow_stage
        db_path = claude_dir / "robertpowers.db"
        if not db_path.exists():
            return None
        try:
            conn = sqlite3.connect(str(db_path), timeout=2)
            row = conn.execute(
                "SELECT workflow_stage FROM sessions WHERE terminal_session = ?",
                (session_id,),
            ).fetchone()
            conn.close()
            return row[0] if row else None
        except sqlite3.Error:
            return None

    def _detect_prompt_waiting(self, log_tail: str) -> bool:
        """Heuristic: scan log tail for patterns indicating worker awaits input."""
        for pattern in PROMPT_PATTERNS:
            if isinstance(pattern, re.Pattern):
                if pattern.search(log_tail):
                    return True
            elif pattern in log_tail:
                return True
        return False

    def check_workers(self):
        """Check running workers for completion signals."""
        for worker in self.registry.get_running_workers():
            worker_id = worker["id"]
            session_name = worker["tmux_session"]

            # Primary: check for .done marker from stop hook
            marker_path = os.path.join(self.tmux.log_dir, f"{session_name}.done")
            if os.path.exists(marker_path):
                # Do NOT kill session or update registry — brain controls lifecycle
                self.slack.post_message(format_worker_idle(worker_id))
                delivered = self.brain.send_message(
                    f"Worker {worker_id} went idle (stop hook fired). "
                    f"Use get_worker_log to review its output, then either "
                    f"kill_worker to release it or send_to_worker to give it more work."
                )
                if delivered:
                    os.remove(marker_path)
                    logger.info(f"Idle notification delivered for {worker_id}, marker removed")
                else:
                    logger.warning(f"Brain unreachable, keeping marker for {worker_id} (will retry)")
                continue

            # Fallback: session died (crash, OOM, etc.)
            if not self.tmux.has_session(session_name):
                self.registry.update_worker_status(worker_id, "completed")
                self.registry.log_event("worker_finished", worker_id=worker_id)
                self.slack.post_message(format_worker_completed(worker_id, "Session ended"))
                self.brain.send_message(
                    f"Worker {worker_id} has completed. "
                    f"Use get_worker_log to review its output."
                )
                continue

            # Proactive check-in: notify brain when cadence elapses
            claude_dir = self._claude_dir if self._claude_dir is not None else Path("~/.claude").expanduser()
            stage = self._get_worker_workflow_stage(session_name, _claude_dir=claude_dir)

            cadence = CHECKIN_CADENCE.get(stage, DEFAULT_CADENCE) if stage else DEFAULT_CADENCE

            # Check brain contact file (written by MCP server)
            contact_path = os.path.join(self.tmux.log_dir, f"{session_name}.brain_contact")
            last_contact = 0.0
            if os.path.exists(contact_path):
                try:
                    last_contact = float(open(contact_path).read().strip())
                except (ValueError, OSError):
                    pass

            # Also check when we last sent a check-in
            last_sent = self._last_checkin_sent.get(worker_id, 0.0)
            most_recent = max(last_contact, last_sent)

            if time.time() - most_recent < cadence:
                continue

            # Cadence expired — send proactive notification
            try:
                log_tail = self.tmux.capture_pane(session_name, lines=5)
            except Exception:
                log_tail = "(could not capture output)"

            prompt_waiting = self._detect_prompt_waiting(log_tail)

            spawned_at = worker.get("spawned_at", "")
            try:
                from datetime import datetime
                spawn_time = datetime.fromisoformat(spawned_at.replace("Z", "+00:00"))
                elapsed = int((datetime.now(spawn_time.tzinfo or None) - spawn_time.replace(tzinfo=None)).total_seconds() / 60)
            except (ValueError, TypeError):
                elapsed = 0

            message = format_worker_checkin(worker_id, elapsed, stage or "unknown", log_tail, prompt_waiting)
            self.brain.send_message(message)
            self._last_checkin_sent[worker_id] = time.time()

    def _handle_detail(self, parsed: dict):
        """Handle /detail command — show worker status and log."""
        worker_id = parsed.get("target", "")
        w = self.registry.get_worker(worker_id)
        if not w:
            self.slack.post_message(f"Worker `{worker_id}` not found.")
            return
        try:
            log_tail = self.tmux.capture_pane(w["tmux_session"], lines=20)
        except subprocess.CalledProcessError:
            log_tail = self.tmux.read_log_tail(w["tmux_session"], lines=20)
        self.slack.post_message(f"*Worker {worker_id}:* status={w['status']}\n```{log_tail}```")

    def _handle_log(self, parsed: dict):
        """Handle /log command — show worker log."""
        worker_id = parsed.get("target", "")
        lines = parsed.get("lines", 20)
        w = self.registry.get_worker(worker_id)
        if not w:
            self.slack.post_message(f"Worker `{worker_id}` not found.")
            return
        try:
            log_tail = self.tmux.capture_pane(w["tmux_session"], lines=lines)
        except subprocess.CalledProcessError:
            log_tail = self.tmux.read_log_tail(w["tmux_session"], lines=lines)
        self.slack.post_message(f"```{log_tail}```")

    def post_heartbeat(self):
        """Post heartbeat to Slack at configured interval."""
        heartbeat_interval = self.config.get("heartbeat_interval_seconds", 900)
        now = time.time()
        if now - self._last_heartbeat < heartbeat_interval:
            return
        self._last_heartbeat = now

        running = self.registry.get_running_workers()
        worker_details = []
        for w in running:
            stage = self._get_worker_workflow_stage(w["tmux_session"])
            worker_details.append({
                "id": w["id"],
                "description": w.get("description"),
                "workflow_stage": stage,
            })

        self.slack.post_message(format_heartbeat(worker_details))

    def run(self):
        """Main daemon loop."""
        poll_interval = self.config.get("poll_interval_seconds", 15)
        while self._running:
            self.poll_slack_commands()
            self.poll_brain_responses()
            if not self._paused:
                self.check_brain()
                self.process_brain_decisions()
                self.check_workers()
            self.post_heartbeat()
            self.slack.flush_queue()
            time.sleep(poll_interval)


def main():
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s [%(name)s] %(levelname)s: %(message)s",
    )

    config = load_config()

    repo_root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    brain_cwd = os.path.expanduser(config.get("brain_cwd", "~/.tron/brain"))
    os.makedirs(brain_cwd, exist_ok=True)

    # Sync orchestrator CLAUDE.md from source control to brain home (with template substitution)
    orchestrator_claude_md_src = os.path.join(repo_root, "src", "brain", "orchestrator_claude.md")
    orchestrator_claude_md_dst = os.path.join(brain_cwd, "CLAUDE.md")
    try:
        with open(orchestrator_claude_md_src) as f:
            content = _substitute_prompt(f.read(), config)
        with open(orchestrator_claude_md_dst, "w") as f:
            f.write(content)
        logger.info(f"Synced orchestrator CLAUDE.md to {orchestrator_claude_md_dst}")
    except FileNotFoundError:
        logger.error(f"Orchestrator CLAUDE.md not found at {orchestrator_claude_md_src}")
        sys.exit(1)

    # Sync grader CLAUDE.md from source control to grader home (with template substitution)
    grader_home = os.path.expanduser("~/.tron/grader")
    os.makedirs(grader_home, exist_ok=True)
    grader_claude_md_src = os.path.join(repo_root, "src", "brain", "grader_claude.md")
    grader_claude_md_dst = os.path.join(grader_home, "CLAUDE.md")
    try:
        with open(grader_claude_md_src) as f:
            content = _substitute_prompt(f.read(), config)
        with open(grader_claude_md_dst, "w") as f:
            f.write(content)
        logger.info(f"Synced grader CLAUDE.md to {grader_claude_md_dst}")
    except FileNotFoundError:
        logger.error(f"Grader CLAUDE.md not found at {grader_claude_md_src}")
        sys.exit(1)

    ensure_brain_trusted(brain_cwd)

    slack_token = config.get("slack_bot_token", "")
    channel_id = config.get("slack_channel_id", "")
    if not slack_token or not channel_id:
        logger.error("SLACK_BOT_TOKEN and SLACK_CHANNEL_ID are required.")
        sys.exit(1)

    user_token = config.get("slack_user_token", "")
    operator_user_id = config.get("slack_operator_user_id", "")
    slack = SlackBot(token=slack_token, channel_id=channel_id, user_token=user_token, operator_user_id=operator_user_id)

    socket_handler = None
    app_token = config.get("slack_app_token", "")
    if app_token:
        socket_handler = SlackSocketHandler(app_token=app_token, bot_token=slack_token)
        socket_handler.start()
        logger.info("Slack Socket Mode enabled")
    else:
        logger.warning("SLACK_APP_TOKEN not set — slash commands disabled")

    conn = init_db(config.get("db_path", "data/db/tron.db"))
    tmux = TmuxManager(log_dir=config.get("log_dir", "/tmp/tron-logs"))
    registry = WorkerRegistry(conn)
    brain = BrainClient(operator_name=config.get("operator_name", "Operator"))

    # Start brain
    prompt_path = config.get("brain_prompt_path") or os.path.join(repo_root, "src", "brain", "system_prompt.md")
    try:
        with open(prompt_path) as f:
            system_prompt = _substitute_prompt(f.read(), config)
        brain.start(system_prompt, cwd=brain_cwd)
        logger.info("Brain SDK client started")
    except FileNotFoundError:
        logger.warning(f"Brain system prompt not found: {prompt_path} — brain will start on first check_brain()")

    daemon = TronDaemon(
        config=config, slack=slack, socket_handler=socket_handler,
        registry=registry, tmux_manager=tmux, brain=brain,
        db_conn=conn,
    )

    global _daemon
    _daemon = daemon

    signal.signal(signal.SIGTERM, _handle_shutdown)
    signal.signal(signal.SIGINT, _handle_shutdown)

    logger.info("Claude-Tron daemon starting.")
    slack.post_message("Claude-Tron daemon started.")

    daemon.run()

    brain.shutdown()
    conn.close()
    if socket_handler:
        socket_handler.stop()
    slack.post_message("Claude-Tron daemon stopped.")
    logger.info("Claude-Tron daemon stopped.")


if __name__ == "__main__":
    main()
