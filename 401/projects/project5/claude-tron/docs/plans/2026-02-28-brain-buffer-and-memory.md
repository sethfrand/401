# Brain Buffer Fix and Episodic Memory Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use robertpowers:executing-plans to implement this plan task-by-task.

**Goal:** Fix brain non-responsiveness caused by SDK 1MB buffer overflow and give the brain access to episodic memory for cross-session context recovery.

**Architecture:** Raise SDK transport buffer to 50MB (letting CLI compaction work naturally) + pass episodic memory MCP server config to brain's ClaudeAgentOptions + update system prompt with memory usage instructions.

**Tech Stack:** Claude Agent SDK (`ClaudeAgentOptions.max_buffer_size`, `mcp_servers`), Python `glob`, Node.js MCP server

---

## Task 1: Buffer Size Constant and MCP Path Discovery (TDD)

**Files:**
- Modify: `tests/test_brain_client.py`
- Modify: `src/tron/brain_client.py`

**Step 1: Add tests for MAX_BUFFER_SIZE and discover_episodic_memory_path**

Add a new test class to `tests/test_brain_client.py` after the existing `TestBrainToolRestrictions` class (after line 88):

```python
class TestBrainBufferAndMemory:
    def test_max_buffer_size_exceeds_default(self):
        """Buffer must be larger than SDK's 1MB default."""
        assert BrainClient.MAX_BUFFER_SIZE > 1024 * 1024

    def test_max_buffer_size_is_50mb(self):
        """Buffer must be exactly 50MB."""
        assert BrainClient.MAX_BUFFER_SIZE == 50 * 1024 * 1024

    def test_discover_episodic_memory_path_finds_plugin(self, tmp_path):
        """Discovers MCP server path when plugin is installed."""
        # Create fake plugin structure
        mcp_dir = tmp_path / "robertpowers" / "1.0.33" / "mcp-servers" / "episodic-memory" / "cli"
        mcp_dir.mkdir(parents=True)
        wrapper = mcp_dir / "mcp-server-wrapper.js"
        wrapper.write_text("// fake")
        path = BrainClient.discover_episodic_memory_path(
            plugin_base=str(tmp_path / "robertpowers")
        )
        assert path == str(wrapper)

    def test_discover_episodic_memory_path_raises_when_missing(self, tmp_path):
        """Raises FileNotFoundError when no plugin installed."""
        with pytest.raises(FileNotFoundError):
            BrainClient.discover_episodic_memory_path(
                plugin_base=str(tmp_path / "nonexistent")
            )

    def test_discover_episodic_memory_path_picks_latest_version(self, tmp_path):
        """Picks the latest version when multiple versions exist."""
        for version in ["1.0.31", "1.0.33", "1.0.32"]:
            mcp_dir = tmp_path / "robertpowers" / version / "mcp-servers" / "episodic-memory" / "cli"
            mcp_dir.mkdir(parents=True)
            (mcp_dir / "mcp-server-wrapper.js").write_text("// fake")
        path = BrainClient.discover_episodic_memory_path(
            plugin_base=str(tmp_path / "robertpowers")
        )
        assert "1.0.33" in path
```

**Step 2: Run tests to verify they fail (RED)**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && python3 -m pytest tests/test_brain_client.py::TestBrainBufferAndMemory -v
```

Expected: FAIL — `AttributeError: type object 'BrainClient' has no attribute 'MAX_BUFFER_SIZE'`

**Step 3: Implement MAX_BUFFER_SIZE and discover_episodic_memory_path**

In `src/tron/brain_client.py`, add imports at the top (after line 14):

```python
from glob import glob
from pathlib import Path
```

Add class constant after `ALLOWED_TOOLS` (after line 22):

```python
    MAX_BUFFER_SIZE = 50 * 1024 * 1024  # 50MB — prevent SDK transport buffer overflow

    @staticmethod
    def discover_episodic_memory_path(
        plugin_base: str | None = None,
    ) -> str:
        """Discover the episodic memory MCP server path from the plugin cache.

        Globs for mcp-server-wrapper.js across plugin versions and returns
        the path from the latest version.

        Args:
            plugin_base: Override base path for testing. Defaults to
                ~/.claude/plugins/cache/robertpowers/robertpowers

        Raises:
            FileNotFoundError: If no plugin installation found.
        """
        if plugin_base is None:
            plugin_base = str(
                Path.home() / ".claude" / "plugins" / "cache" / "robertpowers" / "robertpowers"
            )
        pattern = f"{plugin_base}/*/mcp-servers/episodic-memory/cli/mcp-server-wrapper.js"
        matches = sorted(glob(pattern))
        if not matches:
            raise FileNotFoundError(
                f"Episodic memory MCP server not found. "
                f"Pattern: {pattern}. "
                f"Install the robertpowers plugin."
            )
        return matches[-1]  # sorted() puts latest version last
```

**Step 4: Run tests to verify they pass (GREEN)**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && python3 -m pytest tests/test_brain_client.py -v
```

Expected: 21 passed (16 existing + 5 new)

**Step 5: Run full test suite to verify no regressions**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && python3 -m pytest tests/ -v
```

Expected: 97 passed (92 existing + 5 new)

**Step 6: Stage changes**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && git add tests/test_brain_client.py src/tron/brain_client.py
```

Expected: Changes staged

---

## Task 2: Wire Buffer and MCP into BrainClient Session

**Files:**
- Modify: `src/tron/brain_client.py`

Depends on: Task 1

No tests required: wiring `max_buffer_size` and `mcp_servers` into `ClaudeAgentOptions` is SDK plumbing that cannot be unit tested without a live Claude Code subprocess. The `MAX_BUFFER_SIZE` constant and `discover_episodic_memory_path` are already tested in Task 1. Integration verified via `make run`.

**Step 1: Update start() to resolve MCP path**

In `src/tron/brain_client.py`, add `_episodic_memory_path` to `__init__` (after line 40):

```python
        self._episodic_memory_path: str | None = None
```

In `start()` (after line 44, before `self._running = True`), add MCP path resolution:

```python
        # Resolve episodic memory MCP server path (fail hard if not found)
        self._episodic_memory_path = self.discover_episodic_memory_path()
```

**Step 2: Update _brain_session() ClaudeAgentOptions**

In `src/tron/brain_client.py`, replace the `options = ClaudeAgentOptions(...)` block (lines 88-96) with:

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

**Step 3: Run full test suite to verify no regressions**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && python3 -m pytest tests/ -v
```

Expected: 97 passed (no change from Task 1 — this task adds no new tests)

**Step 4: Stage changes**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && git add src/tron/brain_client.py
```

Expected: Changes staged

---

## Task 3: Update Brain System Prompt with Episodic Memory Section

**Files:**
- Modify: `src/brain/system_prompt.md`

No tests required: system prompt is a documentation/configuration file with no executable code.

**Step 1: Add episodic memory section after Safety Rules**

In `src/brain/system_prompt.md`, add the following after the last Safety Rule (after line 111):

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

**Step 2: Stage changes**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && git add src/brain/system_prompt.md
```

Expected: Changes staged
