# README Design

> **Created:** 2026-03-09
> **Status:** Design Complete

## Summary

Create a comprehensive README.md for the claude-tron repo, targeted at students who will clone the repo and run the daemon themselves. The README should explain what claude-tron is, why it was built, how to set up a Slack app from scratch, configure `.env`, install, run, and use the system.

## Architecture

The README is a single Markdown file replacing the current 2-line placeholder. It follows a linear narrative: philosophy → architecture → prerequisites → Slack setup → install → run → commands → development.

## Sections

### 1. Title & Tagline
Keep the existing tagline: "Make claude into 'tron': the user's avatar and hero, keeping the other programs in the system in line!"

### 2. Philosophy / Why
- The robertpowers plugin enforces a disciplined brainstorm → plan → execute workflow on individual Claude Code sessions
- Claude-tron takes this one level higher: a brain session orchestrates multiple worker sessions, each running under professional mode
- The brain acts as your avatar — making the same tactical decisions you would (decompose objectives, review plans, assign work) so you can step away and come back to finished work
- Inspired by the "Claude orchestrating Claude" pattern, built with the tools already in place (Slack, tmux, professional mode)

### 3. Architecture Overview
Three-process model:
- **Daemon** — Python service handling Slack I/O, SQLite state, and tmux process supervision
- **Brain** — Claude Code session that makes tactical decisions but never writes code
- **Workers** — Claude Code sessions executing implementation tasks under the brain's oversight

"You interact via Slack. The daemon does the rest."

### 4. Prerequisites
List with links to official install docs (not full install walkthroughs):
- Python 3.11+
- tmux
- Claude Code CLI
- A Slack workspace where you can create apps

### 5. Slack App Setup (Detailed)

**Create a Slack App:**
1. Go to api.slack.com/apps → Create New App → From scratch
2. Name it (e.g., "Claude-Tron") and select workspace

**Enable Socket Mode:**
1. Settings → Socket Mode → Enable
2. Generate an App-Level Token with `connections:write` scope → this is `SLACK_APP_TOKEN` (starts with `xapp-`)

**Bot Token Scopes** (OAuth & Permissions → Bot Token Scopes):
- `chat:write` — post messages to channel
- `channels:history` — read channel messages
- `channels:read` — list channels
- `commands` — handle slash commands

**Event Subscriptions:**
1. Features → Event Subscriptions → Enable
2. Subscribe to bot events: `message.channels`

**Slash Commands** (Features → Slash Commands):
Create each command with the `tron` prefix to avoid collisions:
- `/tronstatus`
- `/tronobjective`
- `/tronapprove`
- `/tronreject`
- `/trondetail`
- `/tronlog`
- `/tronstop`
- `/tronpause`
- `/tronresume`
- `/tronhelp`

Request URL for all: not needed (Socket Mode handles routing).

**Install to Workspace:**
1. OAuth & Permissions → Install to Workspace → Allow
2. Copy the Bot User OAuth Token → this is `SLACK_BOT_TOKEN` (starts with `xoxb-`)

**Get Channel ID:**
1. Right-click channel name in Slack → Copy Link
2. The ID is the last segment (starts with `C`)

### 6. Installation & Configuration

```
git clone <repo-url>
cd claude-tron
cp .env.example .env
# Edit .env with your Slack tokens and channel ID
make install
```

Show `.env` format with inline comments explaining each variable:
- `SLACK_BOT_TOKEN` — From OAuth & Permissions
- `SLACK_APP_TOKEN` — From Socket Mode settings
- `SLACK_CHANNEL_ID` — Your channel ID
- `DB_PATH` — SQLite database path (default: data/db/tron.db)
- `POLL_INTERVAL_SECONDS` — How often daemon checks workers (default: 15)
- `HEARTBEAT_INTERVAL_SECONDS` — How often heartbeat posts (default: 900)

### 7. Running

```
make run
```

"This starts the daemon, which connects to Slack via Socket Mode. The daemon spawns the brain automatically. Use Slack to give objectives and monitor progress."

### 8. Slack Commands Reference

Table of all commands with `tron` prefix:

| Command | Description |
|---------|-------------|
| `/tronstatus` | Current state: brain, workers, objective, progress |
| `/tronobjective <text>` | Set a new objective |
| `/tronapprove <worker-id>` | Approve a worker's plan |
| `/tronreject <worker-id>` | Reject a worker's plan |
| `/trondetail <worker-id>` | Worker details and log |
| `/tronlog <worker-id>` | Worker log output |
| `/tronstop` | Kill all workers and pause |
| `/tronpause` | Stop spawning new work |
| `/tronresume` | Resume from pause |
| `/tronhelp` | Show available commands |

Note: "All commands use the `tron` prefix to avoid collisions with other Slack apps. Plain text messages (without the slash prefix) also work — type `status` or `objective fix the bug` directly in the channel."

### 9. Development

```
make test    # Run test suite
```

Project structure:
```
src/tron/         # Production code
tests/            # Test suite
docs/plans/       # Design docs and implementation plans
data/db/          # SQLite database (created at runtime)
```

## Data Flow

N/A — this is a documentation-only change.

## Error Handling

N/A — no executable code.

## Testing Strategy

No tests required: this is a documentation-only change (README.md).

## Implementation Notes

- Replace the existing 2-line README.md with the full content
- Single task, single file change
- No code changes
