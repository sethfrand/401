# claude-tron

Make claude into "tron": the user's avatar and hero, keeping the other programs in the system in line!

## Why

The [robertpowers](https://github.com/robertpowers) plugin enforces a disciplined brainstorm → plan → execute workflow on individual Claude Code sessions. Claude-tron takes this one level higher: a **brain** session orchestrates multiple **worker** sessions, each running under professional mode, while you supervise from Slack.

The brain acts as your **avatar** — making the same tactical decisions you would (decompose objectives, review plans, assign work) so you can step away and come back to finished work. It's Claude orchestrating Claude, with you as the ultimate authority.

This project was inspired by the "Claude orchestrating Claude" pattern. With Slack, tmux, and professional mode already in place, all the pieces were there — claude-tron connects them.

## Architecture

Claude-tron is a three-process system:

- **Daemon** — Python service handling Slack I/O, SQLite state tracking, and tmux process supervision. This is the only thing you start manually.
- **Brain** — A Claude Code session that makes tactical decisions: decompose objectives into tasks, assign work to workers, review plans. The brain never writes code directly.
- **Workers** — Claude Code sessions that execute implementation tasks under the brain's oversight, each running with professional mode enforced.

You interact via Slack. The daemon does the rest.

## Prerequisites

- [Python 3.11+](https://www.python.org/downloads/)
- [tmux](https://github.com/tmux/tmux/wiki/Installing)
- [Claude Code CLI](https://docs.anthropic.com/en/docs/claude-code)
- A Slack workspace where you can create apps

## Slack App Setup

### 1. Create a Slack App

1. Go to [api.slack.com/apps](https://api.slack.com/apps)
2. Click **Create New App** → **From scratch**
3. Name it (e.g., "Claude-Tron") and select your workspace

### 2. Enable Socket Mode

1. In your app settings, go to **Settings → Socket Mode**
2. Toggle **Enable Socket Mode** on
3. Click **Generate** to create an App-Level Token
4. Give it the `connections:write` scope
5. Copy the token — this is your `SLACK_APP_TOKEN` (starts with `xapp-`)

### 3. Add Bot Token Scopes

Go to **OAuth & Permissions → Bot Token Scopes** and add:

| Scope | Why |
|-------|-----|
| `chat:write` | Post messages to the channel |
| `channels:history` | Read channel message history |
| `channels:read` | List available channels |
| `commands` | Handle slash commands |

### 4. Enable Event Subscriptions

1. Go to **Features → Event Subscriptions**
2. Toggle **Enable Events** on
3. Under **Subscribe to bot events**, add: `message.channels`

### 5. Create Slash Commands

Go to **Features → Slash Commands** and create each command below. All commands use the `tron` prefix to avoid collisions with other Slack apps.

| Command | Short Description |
|---------|-------------------|
| `/tronstatus` | Show current state |
| `/tronobjective` | Set a new objective |
| `/tronapprove` | Approve a worker's plan |
| `/tronreject` | Reject a worker's plan |
| `/trondetail` | Show worker details |
| `/tronlog` | Show worker log |
| `/tronstop` | Kill all workers and pause |
| `/tronpause` | Pause new work |
| `/tronresume` | Resume from pause |
| `/tronhelp` | Show available commands |

For each command, the **Request URL** is not needed — Socket Mode handles routing.

### 6. Install to Workspace

1. Go to **OAuth & Permissions**
2. Click **Install to Workspace** → **Allow**
3. Copy the **Bot User OAuth Token** — this is your `SLACK_BOT_TOKEN` (starts with `xoxb-`)

### 7. Get Your Channel ID

1. In Slack, right-click the channel name → **Copy Link**
2. The channel ID is the last segment of the URL (starts with `C`)

## Installation

```bash
git clone <repo-url>
cd claude-tron
cp .env.example .env
```

Edit `.env` with your Slack credentials and operator identity:

```bash
# Slack [REQUIRED]
SLACK_BOT_TOKEN=xoxb-...      # From OAuth & Permissions (Step 6)
SLACK_APP_TOKEN=xapp-...      # From Socket Mode (Step 2)
SLACK_CHANNEL_ID=C0123456789  # Your channel ID (Step 7)

# Slack [OPTIONAL] — for operator message search
SLACK_USER_TOKEN=xoxp-...     # User token with search:read scope
SLACK_OPERATOR_USER_ID=U...   # Your Slack user ID

# Operator Identity
OPERATOR_NAME=YourName        # Brain uses this in prompts and decisions
AUTONOMY_LEVEL=3              # 1-5 scale (see Configuration below)

# Database
DB_PATH=data/db/tron.db       # SQLite database path

# Daemon
POLL_INTERVAL_SECONDS=15      # How often the daemon checks workers
HEARTBEAT_INTERVAL_SECONDS=900 # How often heartbeat posts to Slack
```

Then install dependencies:

```bash
make install
```

## Running

```bash
make run
```

This starts the daemon, which connects to Slack via Socket Mode. The daemon spawns the brain automatically. Use Slack to give objectives and monitor progress.

## Slack Commands

All commands use the `tron` prefix to avoid collisions with other Slack apps. Plain text messages (without the `/tron` prefix) also work — type `status` or `objective fix the bug` directly in the channel.

| Command | Description |
|---------|-------------|
| `/tronstatus` | Current state: brain, workers, objective, progress |
| `/tronobjective <text>` | Set a new objective for the brain to decompose |
| `/tronapprove <worker-id>` | Approve a worker's plan |
| `/tronreject <worker-id>` | Reject a worker's plan |
| `/trondetail <worker-id>` | Worker details and recent log output |
| `/tronlog <worker-id> [lines]` | Worker log output (default: 20 lines) |
| `/tronstop` | Kill all workers and pause the daemon |
| `/tronpause` | Stop spawning new work, let current finish |
| `/tronresume` | Resume from pause |
| `/tronhelp` | Show available commands |

## Configuration

### Operator Identity

Set `OPERATOR_NAME` to your name. The brain uses this throughout its prompts and decision-making — it acts as *your* avatar, making decisions the way you would.

### Autonomy Level

`AUTONOMY_LEVEL` controls how independently the brain operates on a 1-5 scale:

| Level | Name | Behavior |
|-------|------|----------|
| 1 | Always Ask | Confirms every action, even obvious ones |
| 2 | Ask Most | Confirms all non-trivial decisions |
| 3 | Balanced | Confirms strategic decisions, executes tactical ones autonomously |
| 4 | Mostly Autonomous | Only confirms irreversible or high-risk actions |
| 5 | Full Autonomy | Proceeds with best judgment, escalates only when genuinely blocked |

Default is `3` (Balanced). Start there and adjust based on your comfort level.

## Development

```bash
make test    # Run the test suite
```

### Project Structure

```
src/tron/         # Production code
tests/            # Test suite
docs/plans/       # Design docs and implementation plans
data/db/          # SQLite database (created at runtime)
```
