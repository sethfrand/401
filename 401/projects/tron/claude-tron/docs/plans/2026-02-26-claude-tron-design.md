# Claude-Tron: AI Orchestrator System Design

> **Created:** 2026-02-26
> **Status:** Design Complete

## Summary

Claude-Tron is an orchestrator system that acts as the user's avatar, managing Claude Code worker instances to accomplish high-level objectives. The user communicates with Tron via a Slack bot from any device. Tron decomposes objectives into tasks, spawns and monitors workers, enforces the robertpowers professional mode workflow on workers, and reports progress back via Slack.

Tron runs under a new "orchestrator mode" in robertpowers — distinct from professional mode — where the brain can read, review, and commit code but never write it directly. All code changes flow through workers running standard professional mode.

## Architecture

### Three-Process Model

**1. The Daemon** (`tron-daemon`)
A Python process modeled on claudetraderbot's architecture:
- Slack Socket Mode connection (always alive, daemon thread with reconnect backoff)
- SQLite state database (objectives, tasks, workers, events, brain state)
- tmux session manager (spawn, kill, monitor workers and brain)
- Main loop: `while running: poll_slack(); check_workers(); check_brain(); heartbeat(); sleep(interval)`
- Signal handlers (SIGTERM, SIGINT) for graceful shutdown

**2. The Brain** (`tron-brain`)
A Claude Code session running in tmux under orchestrator mode:
- Receives messages from daemon via `tmux send-keys`
- Writes decisions to files at known paths
- Reviews worker plan files on disk
- Makes tactical decisions within strategic boundaries set by user
- Maintains a task ledger (objective breakdown, progress, active assignments)
- Never writes code — delegates all implementation to workers

**3. Workers**
Claude Code sessions (Claude Max) or Ollama API calls:
- Claude Max workers: run in tmux under professional mode with full robertpowers workflow
- Ollama workers: direct HTTP API calls (no Claude Code wrapper), brain validates output
- Each worker has a named tmux session, log capture, and scope constraints
- Workers write brainstorm designs and plans to `docs/plans/` in their target repo
- The brain acts as their "human" — approves plans, answers questions, reviews output

### Communication Flow

```
User (phone/desktop)
  |
  v
Slack (Socket Mode WebSocket)
  |
  v
Daemon (Python main loop)
  |--- tmux send-keys ---> Brain (Claude Code session)
  |--- tmux send-keys ---> Workers (Claude Code sessions)
  |--- HTTP POST ---------> Ollama API (direct calls)
  |
Brain
  |--- writes decision files ---> Daemon reads them
  |--- writes task ledger ------> Daemon reads for Slack updates
  |--- reads worker plan files --> Reviews and approves/rejects
  |
Workers
  |--- write plan files to repo -> Brain reads them
  |--- terminal output via pipe-pane -> Log files -> Brain + Daemon read
```

### Process Supervision

- Daemon monitors brain heartbeat (brain writes timestamp to `/tmp/tron-brain-heartbeat`)
- If brain dies: daemon posts to Slack, restarts brain, brain recovers from state snapshot
- If a worker dies: daemon detects via `tmux has-session`, reports to brain + Slack
- If daemon dies: systemd/launchd can restart it (optional configuration)

## Slack Bot & Communication

### Slack App Configuration

- Socket Mode enabled (requires `SLACK_APP_TOKEN` + `SLACK_BOT_TOKEN`)
- Single channel for all Tron communication (`SLACK_CHANNEL_ID`)
- Implementation pattern: `SlackSocketHandler` daemon thread (from slack-bolt) with reconnect backoff, `SlackBot` class for outbound messages with retry queue

### Slash Commands

| Command | Description |
|---|---|
| `/status` | Current state: brain alive, active workers, current objective, task progress |
| `/detail <worker>` | Last N lines from worker, current task, elapsed time |
| `/approve <plan-id>` | Approve a worker's plan for execution |
| `/reject <plan-id>` | Reject plan, brain tells worker to revise |
| `/stop` | Kill all workers, pause brain, report final state |
| `/pause` | Stop spawning new work, let current workers finish |
| `/resume` | Resume from pause |
| `/log <worker> <n>` | Last N lines from a worker's log file |
| `/objective <text>` | Set a new high-level objective for Tron |
| `/help` | List all commands |
| Free text | Forwarded to brain for interpretation |

All commands also work as plain text messages (e.g., type `STATUS` or `HELP`).

### Proactive Notifications

**Worker lifecycle (daemon → Slack):**

| Event | Message |
|---|---|
| Worker spawned | "Started worker-1 (Claude Max) on repo X: <objective>. Reason: <why>" |
| Worker status update | "worker-1 [15m elapsed]: Completed brainstorm, writing plan..." |
| Worker plan ready | "worker-1 produced plan: <summary>. `/approve worker-1` or `/reject worker-1`" |
| Worker completed | "worker-1 finished: <summary of changes>. Committed to branch X." |
| Worker failed | "worker-1 failed after 3 attempts: <error>. Paused. `/detail worker-1`" |

**Brain thinking (brain → task ledger → daemon → Slack):**

| Event | Message |
|---|---|
| Objective received | "Objective: <text>. Decomposing into tasks..." |
| Task breakdown | "Objective decomposed into N tasks: 1. <task>, 2. <task>... Starting with task 1." |
| Task progress | "Task 1/N: <description>. Worker assigned. Waiting for brainstorm output." |
| Task milestone | "Task 1/N: Worker plan approved. Executing." |
| Task completion | "Task 1/N complete. Result: <summary>. Moving to task 2." |
| Decision made | "Decision: <what and why>. Proceeding with <action>." |
| Blocked | "Blocked on task N: <reason>. Need your input: <question>" |
| Objective complete | "All N tasks complete. Objective achieved: <summary>." |

**System events (daemon → Slack):**

| Event | Message |
|---|---|
| Brain restarted | "Brain context limit reached. Restarting with state recovery." |
| Heartbeat | Every 15min: "Tron alive. Workers: N active. Objective: <current>. Progress: task M/N." |
| Slack unreachable | (Written to disk log) Pauses all work until reconnected. |

## Worker Management

### Worker Types

| Type | How spawned | Use case |
|---|---|---|
| Claude Max (Claude Code) | `claude --dangerously-skip-permissions --system-prompt '<prompt>'` in tmux | Complex tasks: architecture, multi-file changes, reasoning |
| Ollama (direct API) | Brain requests daemon to call `POST http://<host>:11434/api/generate` | Text processing, extraction, classification, simple generation |

Ollama workers do NOT run inside Claude Code. If a model isn't smart enough for the full professional mode workflow, wrapping it in Claude Code adds overhead for no benefit. Ollama = raw API. Claude = full Claude Code workflow.

If a local model proves capable of the full professional mode workflow in the future, it graduates to a full Claude Code worker via: `ollama launch claude --model <model> -- --dangerously-skip-permissions`

### Worker Spawn Flow

1. Brain decides a task needs a worker
2. Brain writes a worker spec file to `/tmp/tron-worker-specs/<worker-id>.json`:
   ```json
   {
     "id": "worker-1",
     "type": "claude-max",
     "repo": "/Users/roberthyatt/Code/roleplaying-agents",
     "objective": "Implement task 3 from the plan",
     "plan_file": "docs/plans/2026-02-26-feature-x.md",
     "task_ids": [3],
     "allowed_paths": ["src/component/", "tests/test_component.py"],
     "system_prompt": "<injected instructions>"
   }
   ```
3. Daemon reads spec, spawns tmux session:
   ```bash
   tmux new-session -d -s worker-1 -c <repo> \
     "claude --dangerously-skip-permissions --system-prompt '<prompt>'"
   tmux pipe-pane -t worker-1 "cat > /tmp/tron-logs/worker-1.log"
   ```
4. Daemon registers worker in SQLite, posts to Slack

### Worker Monitoring

**Daemon checks (every 30s):**
- `tmux has-session -t <worker>` — is the session alive?
- Log file modification time — is the worker producing output?
- If session gone: mark dead in SQLite, notify brain + Slack
- If log stale >5min: flag as potentially stuck, notify brain

**Brain checks (on its own schedule):**
- Reads worker log files to understand progress
- Watches for plan files in worker's repo `docs/plans/`
- When plan file appears: reads, evaluates, sends approval/rejection via daemon

### Worker Communication

- Brain → Worker: tmux send-keys (daemon executes on brain's behalf)
- Worker → Brain: files on disk (plan files, status files at known paths)
- Workers never communicate with each other directly

### Worker Isolation

- **Serial** (default): one worker at a time. Simple, safe.
- **Parallel on disjoint files**: multiple workers, each assigned non-overlapping file sets. Brain ensures no two workers touch the same files via `allowed_paths` in worker spec.
- **Git worktrees**: future option for full branch isolation. Not in initial implementation.

### Machine Registry

```json
{
  "machines": [
    {"name": "laptop", "url": "http://localhost:11434", "model": "qwen3-coder-next:q2_k", "max_workers": 1},
    {"name": "gaming-1", "url": "http://<tailscale-ip-1>:11434", "model": "qwen3:8b", "max_workers": 1},
    {"name": "gaming-2", "url": "http://<tailscale-ip-2>:11434", "model": "qwen3:8b", "max_workers": 1},
    {"name": "gaming-3", "url": "http://<tailscale-ip-3>:11434", "model": "qwen3:8b", "max_workers": 1}
  ]
}
```

Brain decides which machine to use based on task type. Complex reasoning → Claude Max. Text processing → Ollama on available machine.

## Orchestrator Mode in robertpowers

### State Manager Changes

The robertpowers state manager (source: `/Users/roberthyatt/Code/robertpowers/`) currently stores `professional_mode TEXT NOT NULL DEFAULT 'undecided'` in the sessions table.

Add a new column: `orchestrator_mode TEXT NOT NULL DEFAULT 'off'`

Values: `off`, `on`

A session can have: `professional_mode: on, orchestrator_mode: off` (normal Marcus) or `professional_mode: on, orchestrator_mode: on` (Tron brain). This avoids migrating existing sessions.

### Hook Behavior

| Hook | Professional mode | Orchestrator mode |
|---|---|---|
| Code writes (Edit/Write/NotebookEdit) | Blocked unless executing plan | **Blocked entirely** — brain never writes code |
| Git commit | Blocked | Allowed (brain commits reviewed worker output) |
| Git push | Blocked | Requires user Slack approval first |
| Test suite | Blocked | Blocked (same rule) |
| Destructive ops | Warn + block | Warn + log to Slack, proceed if in approved scope |

### New MCP Tools

- `set_orchestrator_mode(value: "on" | "off")` — sets orchestrator mode for current session
- `get_orchestrator_mode()` — returns current orchestrator mode state

### New Skills

- `robertpowers:activate-orchestrator-mode` — activation skill (like activate-professional-mode)
- Worker management skills (spawn, monitor, kill) — loaded by brain on activation
- Plan review skill — brain evaluates worker plans
- Task decomposition skill — brain breaks objectives into worker tasks

## Safety Model

### Escalation Tiers

| Tier | Trigger | Action |
|---|---|---|
| INFO | Task complete, status update, worker spawned | Post to Slack, continue |
| WARN | Worker stale >5min, retry needed, unexpected output | Post to Slack, continue but flag |
| ALERT | Worker failed 3x, files outside scope, git anomaly | Post to Slack, **pause all work**, wait for user |
| EMERGENCY | Slack unreachable 5min, brain context exhaustion, disk full | Kill all workers, write state to disk, exit cleanly |

### Context Exhaustion Detection

- Brain monitors its own context usage
- When approaching limits, brain writes state snapshot to `/tmp/tron-brain-state.json`:
  - Current objective and task breakdown
  - Active workers and assignments
  - Pending decisions
  - Progress state
- Brain signals daemon via file: "restart needed"
- Daemon kills brain tmux session, spawns fresh one
- New brain reads state snapshot and resumes
- Daemon posts to Slack: "Brain context limit reached. Restarting with state recovery."

### Worker Scope Enforcement

- Each worker spec includes `allowed_paths` (files/directories the worker may modify)
- Brain reviews worker diffs before committing
- If worker modified files outside scope: brain rejects, kills worker, reports to Slack
- Workers run `--dangerously-skip-permissions` (needed for autonomous operation) but scope is enforced by brain review

### Abort Conditions (Hard Stops)

1. Worker modifies files outside `allowed_paths` → kill worker, revert, report
2. Three consecutive worker failures on same task → pause all work, ask user
3. Slack unreachable for 5 minutes → pause all work, write to disk log
4. Brain cannot understand a worker's output → pause, ask user
5. User sends `/stop` → immediate halt of all workers and brain
6. Unknown tmux sessions detected → alert user (possible rogue process)

### Principle

**When in doubt, stop and report rather than continue autonomously.** The cost of pausing is low. The cost of autonomous misbehavior is high.

## SQLite Database Schema

### `objectives` table

| Column | Type | Purpose |
|---|---|---|
| id | INTEGER PK | Auto-increment |
| text | TEXT | User's original instruction from Slack |
| status | TEXT | `active`, `completed`, `paused`, `failed` |
| created_at | TEXT | ISO timestamp |
| completed_at | TEXT | ISO timestamp or NULL |

### `tasks` table

| Column | Type | Purpose |
|---|---|---|
| id | INTEGER PK | Auto-increment |
| objective_id | INTEGER FK | Links to objective |
| description | TEXT | What this task accomplishes |
| status | TEXT | `pending`, `assigned`, `in_progress`, `completed`, `failed` |
| worker_id | TEXT | Which worker is doing this (NULL if unassigned) |
| order_index | INTEGER | Sequence within the objective |
| created_at | TEXT | ISO timestamp |
| completed_at | TEXT | ISO timestamp or NULL |

### `workers` table

| Column | Type | Purpose |
|---|---|---|
| id | TEXT PK | Worker name (e.g., `worker-1`) |
| type | TEXT | `claude-max`, `ollama-api` |
| machine | TEXT | Machine name from config |
| repo | TEXT | Target repo path |
| tmux_session | TEXT | tmux session name |
| status | TEXT | `running`, `completed`, `failed`, `killed` |
| task_id | INTEGER FK | Which task this worker is executing |
| spawned_at | TEXT | ISO timestamp |
| finished_at | TEXT | ISO timestamp or NULL |

### `events` table

| Column | Type | Purpose |
|---|---|---|
| id | INTEGER PK | Auto-increment |
| timestamp | TEXT | ISO timestamp |
| event_type | TEXT | `worker_spawned`, `plan_approved`, `plan_rejected`, `task_completed`, `error`, `slack_command`, etc. |
| worker_id | TEXT | Related worker (NULL for system events) |
| details | TEXT | JSON blob with event-specific data |

### `brain_state` table

| Column | Type | Purpose |
|---|---|---|
| id | INTEGER PK | Always 1 (singleton row) |
| session_active | INTEGER | 1 if brain is alive |
| last_heartbeat | TEXT | ISO timestamp |
| state_snapshot_path | TEXT | Path to latest state snapshot file |
| restart_count | INTEGER | Times brain has been restarted |

## File-Based Communication

| Path | Writer | Reader | Purpose |
|---|---|---|---|
| `/tmp/tron-brain-decisions/<id>.json` | Brain | Daemon | Decisions (spawn worker, approve plan, etc.) |
| `/tmp/tron-brain-heartbeat` | Brain | Daemon | Timestamp file, checked every 30s |
| `/tmp/tron-brain-state.json` | Brain | Brain (restart) | State snapshot for context recovery |
| `/tmp/tron-worker-specs/<worker-id>.json` | Brain | Daemon | Worker spawn specifications |
| `/tmp/tron-logs/<worker-id>.log` | tmux pipe-pane | Brain + Daemon | Worker terminal output |
| `/tmp/tron-task-ledger.json` | Brain | Daemon | Objective, task breakdown, progress |
| `<repo>/docs/plans/*-design.md` | Worker | Brain | Worker brainstorm/plan output |

## Repo Structure

```
claude-tron/
  src/
    daemon/
      main.py              # Entry point, main loop
      slack_interface.py    # SlackBot class (adapted from claudetraderbot)
      slack_commands.py     # Socket Mode handler + command parsing
      tmux_manager.py       # Spawn, kill, monitor tmux sessions
      worker_registry.py    # SQLite state management
      brain_monitor.py      # Brain heartbeat + restart logic
      ollama_client.py      # Raw Ollama API calls
      config.py             # Configuration loading
    brain/
      system_prompt.md      # Base system prompt for brain session
      state_recovery.py     # Script brain runs on startup to load snapshot
  config/
    tron.json               # Machine registry, intervals, defaults
  docs/
    plans/                  # Design + implementation plans
  tests/
    test_slack_interface.py
    test_slack_commands.py
    test_tmux_manager.py
    test_worker_registry.py
    test_ollama_client.py
    test_brain_monitor.py
  .env                      # Secrets (Slack tokens, not committed)
  .env.example              # Template for .env
  CLAUDE.md                 # Brain behavioral directives (orchestrator mode)
  Makefile
  README.md
  pyproject.toml
```

## Testing Strategy

| Component | Test approach |
|---|---|
| Slack interface | Unit tests with mocked WebClient (adapted from claudetraderbot) |
| Command parsing | Unit tests: every slash command → correct parsed dict |
| tmux manager | Integration tests that spawn/kill real tmux sessions |
| Worker registry (SQLite) | Unit tests for CRUD, state transitions |
| Brain monitor | Unit tests for heartbeat detection, restart logic |
| Ollama client | Unit tests with mocked HTTP responses |
| Brain system prompt | Manual validation: run brain, verify orchestrator mode compliance |
| End-to-end | Manual: user gives objective via Slack, observe full flow |

## Implementation Phases

### Phase 1: Slack bot + daemon skeleton
- Slack Socket Mode handler (adapted from claudetraderbot)
- Command parsing for all slash commands
- SlackBot class for outbound messages
- Main loop skeleton: `while running: poll_slack(); sleep()`
- Docker + env setup
- Tests for Slack + command parsing

### Phase 2: tmux manager + worker lifecycle
- Spawn/kill/monitor tmux sessions
- Worker registry in SQLite
- Log file capture via pipe-pane
- Daemon posts worker lifecycle events to Slack
- Tests for tmux operations and registry

### Phase 3: Brain integration
- Brain system prompt (orchestrator mode behavioral directives)
- Brain spawn/restart/heartbeat monitoring
- File-based communication (decision files, task ledger)
- State snapshot and recovery on restart
- Brain ↔ daemon message flow

### Phase 4: Orchestrator mode in robertpowers
- New `orchestrator_mode` column in state manager (`/Users/roberthyatt/Code/robertpowers/`)
- Hook behavior changes for orchestrator sessions
- Activation skill: `robertpowers:activate-orchestrator-mode`
- Code write blocking for brain
- Git commit allowed, push requires Slack approval

### Phase 5: Worker orchestration
- Brain reviews worker plan files
- Brain sends approval/rejection to workers via daemon
- Task decomposition and assignment logic
- Multi-worker parallel support (disjoint file sets)
- Ollama Level 1 API integration

### Phase 6: End-to-end hardening
- Context exhaustion detection + clean restart
- Slack unreachable handling
- Worker scope enforcement (allowed_paths)
- Full audit logging
- Manual end-to-end testing with real objective

## Implementation Notes

- The claudetraderbot at `/Users/roberthyatt/Code/claudetraderbot/` is the reference for Slack patterns. Key files: `src/traderbot/slack_interface.py`, `src/traderbot/slack_commands.py`, `src/traderbot/main.py` (main loop pattern at line 2918).
- Previous tron work at `/Users/roberthyatt/Code/roleplaying-agents/tron/` provides tmux patterns: `spawn_tron_grid.sh`, `inject_message.py`, `tron_control.py`, `repeat_until_response.py`.
- The robertpowers plugin source at `/Users/roberthyatt/Code/robertpowers/` is where orchestrator mode changes go. State manager schema is in `mcp-servers/state-manager/dist/db.js`.
- Brain runs `--dangerously-skip-permissions` for autonomous operation. Safety is enforced by orchestrator mode hooks (no code writes) and scope review (brain checks worker diffs before committing).
- Ollama workers are API-only (no Claude Code wrapper). The hook validation latency makes Claude Code + Ollama impractical for models that can't handle the full professional mode workflow.
