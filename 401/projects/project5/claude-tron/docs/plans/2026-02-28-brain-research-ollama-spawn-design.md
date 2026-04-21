# Brain Research, Ollama Management & Worker Spawn Improvements Design

> **Created:** 2026-02-28
> **Status:** Design Complete

## Summary

The brain orchestrator currently has no ability to look up external information (API docs, model specs, changelogs) and no ability to manage local Ollama models. It also has a broken Ollama worker spawn flow (interactive model selector consumes the objective text) and no automatic professional mode activation for workers.

This design adds two new MCP servers (research and ollama-manager), fixes the worker spawn pipeline with polling-based readiness detection, and ensures every worker starts in professional mode before receiving its objective.

## Architecture

Four capabilities, integrated into the existing brain architecture:

1. **Research MCP Server** (`research_mcp.py`) — web search and URL fetch for information gathering during brainstorming with Robert
2. **Ollama Management MCP Server** (`ollama_mcp.py`) — model lifecycle tools (pull, remove, create variants with custom context windows)
3. **Worker Spawn Readiness Polling** — replace fire-and-forget `send_keys` with tmux pane polling using the robertpowers plugin statusline as the ready indicator
4. **Auto Professional Mode + Model-Specific Spawning** — daemon injects `/activate-professional-mode` before objective; ollama workers require explicit `model_name`

After changes, brain has 4 MCP servers: episodic-memory, orchestrator, research, ollama-manager.

### Tool Guard Classification

**Ungated (read-only, no memory search required):**
- Existing: Read, Grep, Glob, git read commands via Bash, orchestrator query tools
- New: `research.web_search`, `research.web_fetch`
- New: `ollama-manager.list_models`, `ollama-manager.show_model`, `ollama-manager.list_running`

**Gated (require episodic memory search first):**
- Existing: orchestrator action tools (spawn_worker, approve_plan, reject_plan, send_to_worker)
- New: `ollama-manager.pull_model`, `ollama-manager.remove_model`, `ollama-manager.create_model`

## Components

### Research MCP Server (`src/tron/research_mcp.py`)

Standalone Python MCP server. Two tools:

**`web_search(query: str, max_results: int = 5) → list[dict]`**
- Performs web search using `duckduckgo_search` Python library (no API key required)
- Returns: `[{title: str, url: str, snippet: str}]`
- Brain sees clean structured data, no raw HTML

**`web_fetch(url: str, prompt: str = "") → str`**
- Fetches URL, converts HTML to text via `html2text` or `beautifulsoup4`
- Returns extracted text content, truncated to 10K chars
- `prompt` parameter is optional context stored for audit trail
- Brain applies its own judgment to the content

Both tools are **ungated** — classified alongside Read/Grep/Glob in the tool guard.

### Ollama Management MCP Server (`src/tron/ollama_mcp.py`)

Standalone Python MCP server wrapping the `ollama` CLI via subprocess. Six tools:

**Ungated (read-only query tools):**

| Tool | Parameters | Returns | Wraps |
|------|-----------|---------|-------|
| `list_models()` | none | `[{name, size, modified, quantization}]` | `ollama list` |
| `show_model(name)` | `name: str` | `{name, parameters, template, system, license, modelfile}` | `ollama show <name>` |
| `list_running()` | none | `[{name, size, processor, until}]` | `ollama ps` |

**Gated (mutating — require memory search first):**

| Tool | Parameters | Returns | Wraps |
|------|-----------|---------|-------|
| `pull_model(name)` | `name: str` | `{success, name, size}` or `{error, message}` | `ollama pull <name>` |
| `remove_model(name)` | `name: str` | `{success, name}` or `{error, message}` | `ollama rm <name>` |
| `create_model(name, from_model, num_ctx, system)` | `name: str, from_model: str, num_ctx: int|None, system: str|None` | `{success, name}` or `{error, message}` | Generates Modelfile, runs `ollama create <name> -f <tempfile>` |

`create_model` generates a Modelfile dynamically:
```
FROM <from_model>
PARAMETER num_ctx <num_ctx>
SYSTEM <system>
```
This is how the brain creates custom variants like `qwen3:8b-maxctx` with extended context windows.

### Worker Spawn Pipeline Changes (`src/tron/main.py`)

**Pre-trust worker directory:**
Call `ensure_brain_trusted(repo)` before spawning. This writes trust entries to `~/.claude.json` so the trust dialog doesn't appear. If it appears anyway (edge case), the polling logic detects and dismisses it.

**Readiness polling via `_wait_for_ready()`:**
```python
def _wait_for_ready(self, session_name: str, timeout: int = 30) -> bool:
    """Poll tmux pane until Claude Code is ready.

    Ready indicator: 'robertpowers v' in statusline.
    Also handles trust dialog if it appears unexpectedly.
    """
    deadline = time.time() + timeout
    while time.time() < deadline:
        output = self.tmux.read_log_tail(session_name, lines=20)

        # Trust dialog appeared despite pre-trust — dismiss it
        if "trust this folder" in output.lower():
            self.tmux.send_keys(session_name, "")  # Enter to confirm
            time.sleep(1)
            continue

        # Ready: robertpowers plugin statusline visible
        if "robertpowers v" in output:
            return True

        time.sleep(1)
    return False
```

**Revised spawn flow (3-stage):**
1. `ensure_brain_trusted(repo)` — pre-trust directory
2. `tmux.spawn_session(session_name, cmd, cwd=repo)` — start Claude Code
3. `_wait_for_ready(timeout=30)` — poll for `"robertpowers v"` (dismiss trust dialog if seen)
4. `tmux.send_keys(session_name, "/activate-professional-mode")` — activate professional mode
5. `_wait_for_ready(timeout=15)` — poll for professional mode confirmation
6. ONLY THEN: `tmux.send_keys(session_name, objective)` — send objective
7. Register worker, notify Slack

**Worker is NOT considered spawned until professional mode is confirmed active.** The brain only gets the spawn notification after step 6.

**Model-specific ollama spawning:**
- `model_name` is **required** for `worker_type="ollama"` — validated at MCP level and daemon level
- Command constructed dynamically: `ollama launch claude --model <model_name> -- --dangerously-skip-permissions`
- Static `"ollama"` entry removed from `WORKER_COMMANDS`
- If `model_name` missing, daemon returns error to Slack: "Cannot spawn ollama worker — model_name is required"

**Updated WORKER_COMMANDS:**
```python
WORKER_COMMANDS = {
    "claude-opus": "claude --model opus --dangerously-skip-permissions",
    "claude-sonnet": "claude --model sonnet --dangerously-skip-permissions",
    # ollama: constructed dynamically in _handle_spawn_worker()
}
```

### Tool Guard Updates (`src/tron/brain_client.py`)

Extend `_tool_guard_logic()` to classify new MCP tool prefixes:

- `mcp__research__*` → ungated (always allowed)
- `mcp__ollama-manager__list_models`, `show_model`, `list_running` → ungated
- `mcp__ollama-manager__pull_model`, `remove_model`, `create_model` → gated (add to `GATED_TOOLS` set)

### Brain System Prompt Updates (`src/brain/system_prompt.md`)

Add documentation for:
- Research tools section (web_search, web_fetch) under query tools
- Ollama management tools section (all 6 tools) with gated/ungated classification
- Updated tool inventory counts

### Orchestrator MCP Updates (`src/tron/orchestrator_mcp.py`)

Add `model_name` optional parameter to `spawn_worker` tool:
- When `worker_type="ollama"`, `model_name` is required — return error if missing
- Pass `model_name` through to decision file for daemon to read

## Data Flow

### Research flow:
```
Brain → research MCP → duckduckgo_search / requests → structured results → Brain
```

### Ollama management flow:
```
Brain → ollama-manager MCP → subprocess(ollama CLI) → parsed output → Brain
```

### Worker spawn flow:
```
Brain → orchestrator MCP (spawn_worker with model_name)
  → decision file written
Daemon reads decision →
  ensure_brain_trusted(repo) →
  tmux.spawn_session(cmd with --model) →
  poll for "robertpowers v" (handle trust dialog) →
  send "/activate-professional-mode" →
  poll for professional mode confirmation →
  send objective →
  register worker, notify Slack
```

## Error Handling

- **Research MCP:** Network errors return `{error: "message"}` — brain decides whether to retry or inform Robert
- **Ollama MCP:** Subprocess failures return `{error: "message"}` with stderr content — brain can diagnose (model not found, disk full, etc.)
- **Worker spawn polling:** 30-second timeout with graceful degradation — if timeout, log warning to Slack and send commands anyway (better than blocking indefinitely)
- **Trust dialog:** Detected and dismissed automatically; if `ensure_brain_trusted()` fails, polling handles the fallback
- **Missing model_name:** Rejected at MCP level (orchestrator_mcp.py) and daemon level (main.py) — never reaches interactive model selector

## Testing Strategy

- **Research MCP:** Unit tests with mocked HTTP responses (no real web calls in tests)
- **Ollama MCP:** Unit tests with mocked subprocess calls (no real ollama commands in tests)
- **Tool guard:** Extend existing `TestMemoryToggle` and add new test classes for research and ollama tool classification
- **Worker spawn:** Test `_wait_for_ready()` with mocked tmux output, test `_handle_spawn_worker()` with and without model_name
- **Integration:** Manual testing with actual brain + Slack

## Implementation Notes

- `duckduckgo_search` Python library: install via `pip install duckduckgo_search`
- `html2text` Python library: install via `pip install html2text`
- Both MCP servers follow the same pattern as `orchestrator_mcp.py` (FastMCP framework)
- The `_wait_for_ready()` polling is specific to Claude Code workers — if other worker types are added later, they'll need their own ready indicators
- The `create_model` Modelfile is written to a tempfile and cleaned up after `ollama create` completes
- `pull_model` can be long-running — subprocess timeout should be generous (10+ minutes for large models)
