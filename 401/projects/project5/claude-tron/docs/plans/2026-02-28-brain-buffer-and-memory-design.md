# Brain Buffer Fix and Episodic Memory Design

> **Created:** 2026-02-28
> **Status:** Design Complete

## Summary

The brain crashes silently when its conversation context grows large enough that a single JSON message from the Claude Code CLI subprocess exceeds the SDK's 1MB transport buffer limit. This triggers a restart death spiral: `continue_session=True` reloads the same oversized context, immediately crashing again. Additionally, the brain has no access to episodic memory, so it cannot recover context after compaction.

This design fixes both: raise the buffer limit to 50MB (letting CLI compaction work naturally) and give the brain access to the episodic memory MCP server for cross-session context recovery.

## Architecture

Two changes to `BrainClient._brain_session()` in `ClaudeAgentOptions`:

1. **Buffer fix:** Set `max_buffer_size=50 * 1024 * 1024`. The SDK's default 1MB buffer is a transport-layer limit on single JSON messages between the CLI subprocess and the Python SDK. Setting it to 50MB ensures the CLI's internal compaction (which triggers at ~80% of context window) always fires before the transport limit is hit.

2. **Episodic memory:** Pass a `McpStdioServerConfig` dict for the episodic-memory MCP server. The SDK translates this to `--mcp-config` on the CLI command line. The brain's Claude Code subprocess starts the MCP server as a child process and gains `episodic-memory_search` and `episodic-memory_read` tools.

## Components

### BrainClient Changes (`src/tron/brain_client.py`)

**New class constant:**
```python
MAX_BUFFER_SIZE = 50 * 1024 * 1024  # 50MB — prevent SDK transport buffer overflow
```

**New static method:**
```python
@staticmethod
def discover_episodic_memory_path() -> str:
    """Discover the episodic memory MCP server path from the plugin cache.

    Globs ~/.claude/plugins/cache/robertpowers/robertpowers/*/mcp-servers/
    episodic-memory/cli/mcp-server-wrapper.js and returns the latest version.

    Raises FileNotFoundError if no plugin installation found.
    """
```

**Updated ClaudeAgentOptions in `_brain_session()`:**
```python
options = ClaudeAgentOptions(
    system_prompt=system_prompt,
    permission_mode="bypassPermissions",
    include_partial_messages=False,
    allowed_tools=self.ALLOWED_TOOLS,
    can_use_tool=_tool_guard,
    cwd=cwd,
    continue_conversation=continue_session,
    max_buffer_size=self.MAX_BUFFER_SIZE,
    mcp_servers={
        "episodic-memory": {
            "command": "node",
            "args": [self._episodic_memory_path],
        }
    },
)
```

The `_episodic_memory_path` is resolved once during `start()` via `discover_episodic_memory_path()`.

### System Prompt Update (`src/brain/system_prompt.md`)

Add after "Safety Rules":

```markdown
## Episodic Memory

You have access to episodic memory tools for searching past conversations:
- `episodic-memory_search`: Search past conversations by topic
- `episodic-memory_read`: Read full conversation transcripts

Use episodic memory when:
- Your context feels incomplete (after compaction)
- You need to recall previous decisions about objectives or workers
- A user references past work you don't remember

Do NOT use episodic memory for routine operations — only when context is missing.
```

## Data Flow

1. Daemon starts → `BrainClient.start()` calls `discover_episodic_memory_path()`
2. If path not found → raise `FileNotFoundError`, daemon fails to start
3. If path found → store as `self._episodic_memory_path`
4. `_brain_session()` passes path in `mcp_servers` dict to `ClaudeAgentOptions`
5. SDK translates to `--mcp-config '{"mcpServers": {"episodic-memory": {...}}}'`
6. CLI subprocess spawns MCP server as child process
7. Brain gains `episodic-memory_search` and `episodic-memory_read` tools
8. After compaction, brain uses episodic memory to recover lost context

## Error Handling

1. **MCP path not found at startup:** Hard failure. `discover_episodic_memory_path()` raises `FileNotFoundError`. Daemon cannot start without brain memory. Operator must install the plugin.

2. **MCP server crashes mid-session:** SDK handles gracefully. Brain loses memory tools but keeps operating. Transient failure — path was valid at startup.

3. **Buffer overflow at 50MB (edge case):** Practically impossible. 50MB ≈ 25 million tokens of JSON. CLI compaction triggers at ~160K tokens. Existing crash-and-restart handles it if it ever occurs.

## Testing Strategy

### Unit Tests (`tests/test_brain_client.py`)

**Buffer size:**
- `test_max_buffer_size_exceeds_default`: Verify `MAX_BUFFER_SIZE > 1024 * 1024`
- `test_max_buffer_size_is_50mb`: Verify `MAX_BUFFER_SIZE == 50 * 1024 * 1024`

**MCP path discovery:**
- `test_discover_episodic_memory_path_finds_plugin`: Mock glob to return a valid path
- `test_discover_episodic_memory_path_raises_when_missing`: Mock glob to return empty, verify `FileNotFoundError`
- `test_discover_episodic_memory_path_picks_latest_version`: Mock glob returning multiple versions, verify latest is returned

### Integration Testing
- Via `make run` — verify brain responds after extended conversation
- Verify episodic memory tools appear in brain tool list (check brain logs)

## Implementation Notes

- `ALLOWED_TOOLS` does not need updating — MCP tools are auto-exposed by the SDK separately from the built-in tool allowlist
- The glob pattern for discovery: `~/.claude/plugins/cache/robertpowers/robertpowers/*/mcp-servers/episodic-memory/cli/mcp-server-wrapper.js`
- Version sorting should be semantic (e.g., `1.0.33` < `1.0.34` < `1.1.0`), using Python's `packaging.version` or simple string sort (versions are dot-separated numbers)
- The `_episodic_memory_path` is resolved once at `start()` time, not on every restart, to avoid filesystem churn during restart loops
