# Brain Engagement, Directive Lifecycle, and Grader Anti-Gaming Design

> **Created:** 2026-03-07
> **Status:** Design Complete

## Summary

Four related issues bundled into one design:

1. **Anti-fire-and-forget engagement protocol** — The brain treats `spawn_worker` as fire-and-forget instead of staying engaged through the full worker lifecycle. Fix: Add "Stay Engaged After Spawning" section to `orchestrator_claude.md` with mandatory monitoring cadence.

2. **`get_robert_messages` returning empty** — Brain reports Slack messages return empty, which is nonsensical. Root cause unverified. Fix: Add a `debug_slack_connection` diagnostic tool and investigate during execution.

3. **Replace keyword-based directive detection with LLM interpretation + SQLite persistence** — `DIRECTIVE_KEYWORDS` and `get_outstanding_directives` use keyword matching to detect directives. This is wrong — the brain should use its own LLM reasoning to interpret what Robert wants, confirm with Robert via Slack, then persist confirmed directives in SQLite with status tracking. The daemon exposes MCP tools for the brain to manage the full directive lifecycle.

4. **Anti-gaming grader protocol** — The brain treats grader rejections as a wordsmithing problem ("let me rewrite without banned terminology") instead of understanding the philosophical objection. Fix: Add guidance to `orchestrator_claude.md` that the grader checks philosophy, not vocabulary.

## Architecture

### Directive Lifecycle (Component 3)

```
Robert posts in Slack
        |
        v
Brain calls get_robert_messages() --> raw messages (no filtering)
        |
        v
Brain uses its own LLM reasoning to interpret directives
        |
        v
Brain calls submit_directive(source_ts, source_text, interpretation) --> MCP tool
        |                                                                  |
        |                                                                  v
        |                                        Daemon posts to Slack:
        |                                        "I interpret this as: X. Correct?"
        |
        v
Robert confirms/rejects in Slack
        |
        v
Daemon detects confirmation --> writes to directives table (status='confirmed')
        |
        v
Brain calls get_directives(status='confirmed') --> MCP tool
        |                                           |
        |                                           v
        |                                   Returns confirmed directives from SQLite
        |
        v
Brain acts on directive, updates status via update_directive_status(id, 'in_progress'|'completed')
```

### CLAUDE.md Changes (Components 1 and 4)

Pure documentation changes to `src/brain/orchestrator_claude.md`. No code changes.

### Slack Debug (Component 2)

Add `debug_slack_connection` method + MCP tool that returns raw Slack API response details for diagnosis.

## Components

### 1. Directives table in `db.py`

Add to SCHEMA:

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

Statuses: `pending_confirmation`, `confirmed`, `rejected`, `in_progress`, `completed`

### 2. New OrchestratorTools methods (`orchestrator_mcp.py`)

**`submit_directive(source_ts, source_text, interpretation)`**
- INSERT into directives table with status `pending_confirmation`
- Post to Slack: `"[TRON] Directive detected: '{interpretation}'. From your message: '{source_text}'. Reply 'yes' to confirm or 'no' to reject."`
- Return `{"id": N, "status": "pending_confirmation"}`

**`get_directives(status=None)`**
- SELECT from directives table
- Optional status filter
- Return list of directive dicts

**`update_directive_status(directive_id, status)`**
- Validate status is one of: `confirmed`, `rejected`, `in_progress`, `completed`
- Validate directive_id exists
- UPDATE status and updated_at
- Raise ValueError on invalid ID or status

**`debug_slack_connection()`**
- Call Slack `conversations_history` with raw response logging
- Return dict with: `reachable` (bool), `message_count` (int), `sample_message_keys` (list of field names from first message), `bot_message_count` (int), `user_message_count` (int)

### 3. MCP tool wrappers (`orchestrator_mcp.py`)

Four new `@mcp.tool()` wrappers:
- `submit_directive` → calls `tools.submit_directive()`
- `get_directives` → calls `tools.get_directives()`
- `update_directive_status` → calls `tools.update_directive_status()`
- `debug_slack_connection` → calls `tools.debug_slack_connection()`

### 4. Daemon confirmation handling (`main.py`)

In `poll_slack_commands`, when a message comes in as "yes" or "no" and there's a `pending_confirmation` directive:
- "yes" → UPDATE status to `confirmed`, post `"[TRON] Directive #N confirmed."`
- "no" → UPDATE status to `rejected`, post `"[TRON] Directive #N rejected."`

This requires the daemon to have access to the directives table. The daemon already has a `conn` (SQLite connection) — query for the most recent `pending_confirmation` directive.

### 5. Remove keyword matching (`orchestrator_mcp.py`)

Delete:
- `DIRECTIVE_KEYWORDS` frozenset (lines 33-37)
- `get_outstanding_directives()` method (lines 224-235)
- `get_outstanding_directives` MCP tool wrapper (lines 831-839)

### 6. orchestrator_claude.md updates

**Section A: "Stay Engaged After Spawning"** (after Worker Objective Construction, ~line 57)

Post-spawn monitoring cadence:
1. Check worker log within 2 minutes — verify PM activated and brainstorming started
2. Check again within 5 minutes — worker should be asking questions. If waiting for input, ANSWER IT.
3. Continue monitoring every 5 minutes until worker reaches executing stage
4. During execution, check every 10 minutes for completion or blockers

Bans: fire-and-forget, reporting workers as "stuck" when they're waiting for brain input, spawning more workers than you can monitor.

**Section B: "When the Grader Rejects Your Objective"** (in Behavioral Directives area)

Correct response chain: Read feedback → Ask "is the grader right?" → If yes, fix the OBJECTIVE not the WORDS → If no, explain why with evidence.

Bans: Rewriting same bad idea with different vocabulary, treating rejection as wordsmithing, assuming grader is wrong without evidence.

**Section C: "Directive Workflow"** (new section)

Instruct the brain on the new workflow:
1. Call `get_robert_messages` to read raw Slack messages
2. Use LLM reasoning to interpret what Robert wants
3. Call `submit_directive` with your interpretation
4. Wait for Robert's confirmation (check via `get_directives(status='confirmed')`)
5. Act on confirmed directives only
6. Update directive status as you work: `in_progress` → `completed`

## Data Flow

**Directive creation:**
1. Brain calls `get_robert_messages(limit=20)` via MCP
2. Brain interprets messages using LLM reasoning
3. Brain calls `submit_directive(source_ts, source_text, interpretation)` via MCP
4. OrchestratorTools INSERTs row, posts Slack confirmation, returns `{id, status}`

**Confirmation:**
5. Robert replies "yes" in Slack
6. Daemon `poll_slack_commands` drains the reply
7. Daemon matches reply to most recent `pending_confirmation` directive
8. UPDATE directives SET status='confirmed'
9. Slack post: "[TRON] Directive #N confirmed."

**Execution:**
10. Brain calls `get_directives(status='confirmed')` via MCP
11. Brain calls `update_directive_status(id=N, status='in_progress')` via MCP
12. Brain spawns workers, monitors lifecycle
13. Brain calls `update_directive_status(id=N, status='completed')` via MCP

**Rejection:**
5b. Robert replies "no" → status='rejected' → Brain sees no confirmed directives

## Error Handling

| Failure | Behavior |
|---------|----------|
| Brain calls `submit_directive` but Slack post fails | Directive still inserted as `pending_confirmation`, Slack message queued for retry |
| Robert never replies yes/no | Directive stays `pending_confirmation`. Brain can see via `get_directives(status='pending_confirmation')` and re-prompt |
| `update_directive_status` with invalid ID | ValueError — hard error |
| `update_directive_status` with invalid status | ValueError — hard error |
| `get_robert_messages` returns empty (bug) | Debug task investigates root cause |
| Multiple pending confirmations when Robert replies "yes" | Matches most recent `pending_confirmation` directive |

## Testing Strategy

### New tests

- `test_submit_directive_inserts_row` — verify INSERT and Slack post
- `test_submit_directive_no_slack` — verify INSERT succeeds without Slack configured
- `test_get_directives_filters_by_status` — insert multiple statuses, verify filter
- `test_get_directives_no_filter` — verify all directives returned
- `test_update_directive_status_valid` — verify UPDATE and updated_at
- `test_update_directive_status_invalid_id` — verify ValueError
- `test_update_directive_status_invalid_status` — verify ValueError
- `test_debug_slack_connection` — mock Slack API, verify diagnostic output

### No tests needed

- CLAUDE.md changes (Components 1, 4, 6) — pure documentation
- Keyword removal — tested by absence (old tests referencing `get_outstanding_directives` are updated/removed)

## Files Changed

| File | Change |
|------|--------|
| `src/tron/db.py` | Add `directives` table to SCHEMA |
| `src/tron/orchestrator_mcp.py` | Add `submit_directive`, `get_directives`, `update_directive_status`, `debug_slack_connection` methods + MCP wrappers. Remove `DIRECTIVE_KEYWORDS`, `get_outstanding_directives` |
| `src/tron/main.py` | Add directive confirmation handling in `poll_slack_commands` |
| `src/brain/orchestrator_claude.md` | Add "Stay Engaged", "Grader Anti-Gaming", "Directive Workflow" sections |
| `tests/test_orchestrator_mcp.py` | Add directive lifecycle tests, update/remove keyword tests |

## Not Changed

- `src/tron/slack_interface.py` — `get_recent_messages` unchanged (debug task investigates, doesn't modify)
- `src/tron/tmux_manager.py` — no changes
- `src/tron/worker_registry.py` — no changes
