# Slack search.messages Integration Design

> **Created:** 2026-03-07
> **Status:** Design Complete

## Summary

Replace client-side bot filtering in `get_robert_messages` with Slack's native `search.messages` API for server-side user filtering. The current approach uses `conversations_history` with `limit=20`, which returns all messages (bot + human) capped at 20, then filters client-side. In a bot-heavy channel, bot messages consume all 20 slots and Robert's messages are silently dropped.

The fix uses a user OAuth token (`xoxp-`) with `search:read` scope to call `search.messages` with `from:<robert_user_id> in:<channel_id>`, which returns only Robert's messages server-side. This also enhances `debug_slack_connection` to report search API availability.

## Architecture

Dual-token `SlackBot`: the existing bot token (`xoxb-`) continues handling `post_message`, `conversations_history`, and `auth_test`. A new user token (`xoxp-`) with `search:read` scope powers a second `WebClient` for `search.messages` calls. If the user token is not configured, `get_robert_messages` falls back to the existing `conversations_history` path.

Affected MCP tools:
- **`get_robert_messages`** — switches to `search.messages` when user token available
- **`debug_slack_connection`** — enhanced with search API diagnostics
- **`submit_directive`**, **`get_directives`**, **`update_directive_status`** — no changes (post-only or DB-only)

## Components

### 1. `SlackBot.__init__` changes

Add optional `user_token: str = ""` and `robert_user_id: str = ""` parameters.

```python
def __init__(self, token: str, channel_id: str, user_token: str = "", robert_user_id: str = ""):
    self._client = WebClient(token=token)
    self._channel_id = channel_id
    self._prefix = "[TRON] "
    self._notification_queue: list[str] = []
    self._robert_user_id = robert_user_id
    self._user_client = WebClient(token=user_token) if user_token else None
```

### 2. New method: `SlackBot.search_robert_messages(limit, hours_back)`

Uses `self._user_client.search_messages()` with server-side filtering.

```python
def search_robert_messages(self, limit: int = 20, hours_back: float = 24) -> list[dict]:
    """Fetch Robert's messages using search.messages API (server-side filtering).

    Requires user_token and robert_user_id to be configured.
    Returns list of {"text", "ts", "user"} dicts in reverse chronological order.
    Falls back to get_recent_messages if user token not configured.
    """
    if self._user_client is None or not self._robert_user_id:
        return self.get_recent_messages(limit=limit, oldest=str(time.time() - hours_back * 3600))

    # Compute after: date filter (coarse, 1 day buffer for timezone safety)
    import math
    from datetime import datetime, timedelta
    days_back = math.ceil(hours_back / 24) + 1
    after_date = (datetime.now() - timedelta(days=days_back)).strftime("%Y-%m-%d")
    oldest_ts = time.time() - hours_back * 3600

    query = f"from:<@{self._robert_user_id}> in:<#{self._channel_id}> after:{after_date}"

    result = self._user_client.search_messages(
        query=query, sort="timestamp", sort_dir="desc", count=limit
    )

    matches = result.get("messages", {}).get("matches", [])
    return [
        {"text": m["text"], "ts": m["ts"], "user": m.get("user", "")}
        for m in matches
        if float(m["ts"]) >= oldest_ts
    ]
```

No try/except — errors propagate to caller per hard-fail mandate. The `get_recent_messages` fallback path retains its existing exception handling.

### 3. `OrchestratorTools.get_robert_messages` change

Switch from `get_recent_messages` to `search_robert_messages`:

```python
def get_robert_messages(self, limit: int = 20, hours_back: float = 24) -> list[dict]:
    if self._slack is None:
        return []
    return self._slack.search_robert_messages(limit=limit, hours_back=hours_back)
```

The `oldest` timestamp computation moves into `SlackBot.search_robert_messages` since it now handles both paths internally.

### 4. `debug_slack_connection` enhancement

Add search API diagnostics after the existing `conversations_history` section:

```python
# Existing conversations_history diagnostics remain unchanged...

# Add search API diagnostics
diagnostics["search_api_available"] = self._slack._user_client is not None
if self._slack._user_client is not None:
    try:
        search_result = self._slack._user_client.search_messages(
            query=f"from:<@{self._slack._robert_user_id}> in:<#{self._slack._channel_id}>",
            sort="timestamp", sort_dir="desc", count=5,
        )
        search_matches = search_result.get("messages", {}).get("matches", [])
        diagnostics["search_messages_count"] = len(search_matches)
        diagnostics["search_robert_user_id"] = self._slack._robert_user_id
    except Exception as e:
        diagnostics["search_error"] = str(e)
```

### 5. Config changes

Add to `ENV_DIRECT` in `config.py`:

```python
ENV_DIRECT = {
    "SLACK_BOT_TOKEN": "slack_bot_token",
    "SLACK_APP_TOKEN": "slack_app_token",
    "SLACK_CHANNEL_ID": "slack_channel_id",
    "SLACK_USER_TOKEN": "slack_user_token",
    "SLACK_ROBERT_USER_ID": "slack_robert_user_id",
}
```

Update `SlackBot` construction in `main.py` and `orchestrator_mcp.py` `main()`:

```python
slack_bot = SlackBot(
    slack_token, slack_channel,
    user_token=cfg.get("slack_user_token", ""),
    robert_user_id=cfg.get("slack_robert_user_id", ""),
)
```

## Data Flow

1. Brain calls `get_robert_messages(limit=20, hours_back=24)`
2. MCP wrapper calls `tools.get_robert_messages(20, 24.0)`
3. `OrchestratorTools` calls `self._slack.search_robert_messages(20, 24.0)`
4. `SlackBot` checks if `_user_client` and `_robert_user_id` are set
   - **If yes:** builds query `from:<@U...> in:<#C...> after:2026-03-06`, calls `search_messages`, normalizes matches to `{"text", "ts", "user"}`, filters by precise `oldest_ts`
   - **If no:** falls back to `get_recent_messages(limit, oldest)` using `conversations_history`
5. Result returned as JSON array to brain

## Error Handling

- **User token not configured:** silent fallback to `get_recent_messages`. Logged at INFO on first call.
- **User token invalid/expired:** `search_messages` raises `SlackApiError`. Propagates to caller — brain sees error, can call `debug_slack_connection`.
- **`search:read` scope missing:** Slack returns `missing_scope` error. Same propagation path. `debug_slack_connection` reports the specific error.
- **Robert user ID wrong:** `search.messages` returns 0 results. `debug_slack_connection` shows `search_messages_count: 0`.

## Testing Strategy

1. `test_search_robert_messages_returns_messages` — mock `_user_client.search_messages` with match objects, verify normalized `{"text", "ts", "user"}` output
2. `test_search_robert_messages_filters_by_hours_back` — provide matches inside and outside time window, verify only in-window results returned
3. `test_search_robert_messages_fallback_without_user_token` — SlackBot without user_token falls back to `get_recent_messages`
4. `test_get_robert_messages_uses_search_when_available` — OrchestratorTools calls `search_robert_messages` when user token configured
5. `test_debug_slack_includes_search_diagnostics` — diagnostic output includes `search_api_available` and `search_messages_count`
6. `test_debug_slack_no_user_token` — diagnostic shows `search_api_available: False`
7. `test_config_loads_user_token_and_robert_id` — `load_config` picks up `SLACK_USER_TOKEN` and `SLACK_ROBERT_USER_ID`

## Implementation Notes

- `search.messages` response structure: `result["messages"]["matches"]` — each match has `text`, `ts`, `user`, `channel`, `permalink`
- `search.messages` supports `after:YYYY-MM-DD` but not precise Unix timestamps — use coarse date filter server-side, precise `ts` filter client-side
- Free Slack tier: search index may lag by a few seconds after message is posted — acceptable for directive detection (polling interval is 15s)
- The `from:` filter uses `<@USER_ID>` format, the `in:` filter uses `<#CHANNEL_ID>` format
- Bot token scopes unchanged — `search:read` is a User Token Scope only
- `.env.example` should be updated with the new env vars (commented out, optional)
