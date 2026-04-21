# Slack Query MCP Tools Design

> **Created:** 2026-03-07
> **Status:** Design Complete

## Summary

Add two MCP tools to the orchestrator MCP server so the brain (orchestrator) can query Robert's Slack history. The brain currently has no way to read what Robert has said on Slack. The daemon has a `SlackBot` class with `get_recent_messages()`, but the MCP server runs as a separate subprocess without access to a Slack client.

## Architecture

Constructor injection: `OrchestratorTools.__init__` gains an optional `slack_bot=None` parameter, stored as `self._slack`. All Slack access is gated on `self._slack is not None`. This follows the existing pattern where all dependencies (registry, tmux, ledger) are injected at construction time.

A module-level `DIRECTIVE_KEYWORDS` frozenset provides the heuristic filter for identifying directive-like messages.

## Components

### `DIRECTIVE_KEYWORDS` (module-level constant)

```python
DIRECTIVE_KEYWORDS = {
    "please", "need you to", "make sure", "fix", "add", "implement",
    "spawn", "investigate", "create", "update", "remove", "delete",
    "change", "move", "check", "review", "refactor", "test", "deploy", "run",
}
```

### `OrchestratorTools.__init__` change

Add `slack_bot=None` parameter, stored as `self._slack`.

### `OrchestratorTools.get_robert_messages(limit=20, hours_back=24)`

- If `self._slack is None`, return `[]`
- Compute `oldest = str(time.time() - hours_back * 3600)`
- Call `self._slack.get_recent_messages(limit=limit, oldest=oldest)`
- Return the list of message dicts `[{"text": ..., "ts": ..., "user": ...}]`

### `OrchestratorTools.get_outstanding_directives()`

- Calls `self.get_robert_messages(limit=100, hours_back=48)`
- Filters: keep messages where any keyword in `DIRECTIVE_KEYWORDS` appears in `msg["text"].lower()`
- Returns `[{"ts": ..., "text": ...}]`

### MCP tool `get_robert_messages`

Wraps `tools.get_robert_messages(limit, hours_back)`, returns `json.dumps(result, indent=2)`.

Parameters: `limit: int = 20`, `hours_back: float = 24`.

### MCP tool `get_outstanding_directives`

Wraps `tools.get_outstanding_directives()`, returns `json.dumps(result, indent=2)`. No parameters.

### `main()` change

After creating `registry` and `tmux`, read env vars:
```python
slack_token = os.environ.get("SLACK_BOT_TOKEN", "")
slack_channel = os.environ.get("SLACK_CHANNEL_ID", "")
slack_bot = None
if slack_token and slack_channel:
    from tron.slack_interface import SlackBot
    slack_bot = SlackBot(slack_token, slack_channel)
tools = OrchestratorTools(registry, tmux, ledger_path, slack_bot=slack_bot)
```

## Data Flow

1. Brain calls `get_robert_messages(limit=20, hours_back=24)`
2. MCP server calls `tools.get_robert_messages(20, 24.0)`
3. `OrchestratorTools` computes `oldest` timestamp, calls `self._slack.get_recent_messages()`
4. `SlackBot` calls Slack API `conversations_history`, filters bot messages
5. Result returned as JSON array to brain

For `get_outstanding_directives`: same flow but `hours_back=48, limit=100`, then filtered by `DIRECTIVE_KEYWORDS`.

## Error Handling

- `slack_bot=None` (env vars not set): both methods return `[]`
- `SlackBot.get_recent_messages` already catches all exceptions and returns `[]` with a warning log
- No additional error handling needed — the existing SlackBot implementation is already defensive

## Testing Strategy

New `TestSlackTools` class in `tests/test_orchestrator_mcp.py`.

1. `test_get_robert_messages_returns_messages` — mock SlackBot with 3 messages, verify all returned
2. `test_get_robert_messages_respects_hours_back` — verify `oldest` passed to `get_recent_messages` is within 1s of `time.time() - hours_back * 3600`
3. `test_get_outstanding_directives_filters_directives` — mix of directive/non-directive messages, only directive-matching ones returned
4. `test_get_robert_messages_returns_empty_when_slack_unavailable` — `slack_bot=None` in tools, returns `[]`

## Implementation Notes

- No changes needed to `slack_interface.py` — `get_recent_messages(limit, oldest)` already has the right signature
- No changes needed to `config.py` — env vars are read directly in `main()`
- The existing `tools` fixture in tests does not pass `slack_bot`, so the unavailable case is covered without fixture changes
- Tests that need Slack use a fresh `OrchestratorTools` instance with `slack_bot=mock_slack`
