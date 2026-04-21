# Brain Research, Ollama Management & Worker Spawn Improvements Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use robertpowers:executing-plans to implement this plan task-by-task.

**Goal:** Add research MCP server (web search/fetch), ollama management MCP server (model lifecycle), fix worker spawn pipeline with readiness polling and auto professional mode, and model-specific ollama spawning.

**Architecture:** Two new standalone MCP servers following the orchestrator_mcp.py pattern (FastMCP + business logic class). Worker spawn pipeline in orchestrator_mcp.py gets readiness polling via tmux pane output, professional mode activation before objective, and dynamic ollama command construction. Tool guard extended with new gated/ungated classifications.

**Tech Stack:** Python, FastMCP, duckduckgo_search, html2text, subprocess (ollama CLI), pytest

---

## Task 1: Research MCP Server + Dependencies (TDD)

**Files:**
- Modify: `pyproject.toml:7`
- Create: `tests/test_research_mcp.py`
- Create: `src/tron/research_mcp.py`

**Step 1: Add dependencies to pyproject.toml**

In `pyproject.toml`, add `duckduckgo_search` and `html2text` to the dependencies list:

```python
dependencies = [
    "slack-sdk>=3.30.0",
    "slack-bolt>=1.18.0",
    "claude-agent-sdk>=0.1.0",
    "mcp>=1.0.0",
    "duckduckgo_search>=7.0.0",
    "html2text>=2024.2.26",
]
```

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && pip install -e ".[dev]"
```

Expected: Successfully installed duckduckgo_search and html2text

**Step 2: Write tests for research MCP (RED)**

Create `tests/test_research_mcp.py`:

```python
# tests/test_research_mcp.py
"""Tests for the research MCP server business logic."""

import pytest
from unittest.mock import patch, MagicMock

from tron.research_mcp import ResearchTools


class TestWebSearch:
    @patch("tron.research_mcp.DDGS")
    def test_web_search_returns_structured_results(self, mock_ddgs_cls):
        """web_search returns list of {title, url, snippet} dicts."""
        mock_ddgs = MagicMock()
        mock_ddgs_cls.return_value.__enter__ = MagicMock(return_value=mock_ddgs)
        mock_ddgs_cls.return_value.__exit__ = MagicMock(return_value=False)
        mock_ddgs.text.return_value = [
            {"title": "Result 1", "href": "https://example.com/1", "body": "Snippet 1"},
            {"title": "Result 2", "href": "https://example.com/2", "body": "Snippet 2"},
        ]
        tools = ResearchTools()
        results = tools.web_search("test query", max_results=2)
        assert len(results) == 2
        assert results[0]["title"] == "Result 1"
        assert results[0]["url"] == "https://example.com/1"
        assert results[0]["snippet"] == "Snippet 1"

    @patch("tron.research_mcp.DDGS")
    def test_web_search_respects_max_results(self, mock_ddgs_cls):
        """max_results limits the number of results returned."""
        mock_ddgs = MagicMock()
        mock_ddgs_cls.return_value.__enter__ = MagicMock(return_value=mock_ddgs)
        mock_ddgs_cls.return_value.__exit__ = MagicMock(return_value=False)
        mock_ddgs.text.return_value = [
            {"title": f"R{i}", "href": f"https://example.com/{i}", "body": f"S{i}"}
            for i in range(10)
        ]
        tools = ResearchTools()
        results = tools.web_search("test", max_results=3)
        mock_ddgs.text.assert_called_once_with("test", max_results=3)

    @patch("tron.research_mcp.DDGS")
    def test_web_search_handles_error(self, mock_ddgs_cls):
        """web_search returns error dict on failure."""
        mock_ddgs = MagicMock()
        mock_ddgs_cls.return_value.__enter__ = MagicMock(return_value=mock_ddgs)
        mock_ddgs_cls.return_value.__exit__ = MagicMock(return_value=False)
        mock_ddgs.text.side_effect = Exception("Network error")
        tools = ResearchTools()
        result = tools.web_search("test")
        assert "error" in result
        assert "Network error" in result["error"]


class TestWebFetch:
    @patch("tron.research_mcp.requests")
    @patch("tron.research_mcp.html2text")
    def test_web_fetch_returns_text(self, mock_h2t, mock_requests):
        """web_fetch returns extracted text from URL."""
        mock_response = MagicMock()
        mock_response.text = "<html><body><p>Hello world</p></body></html>"
        mock_response.raise_for_status = MagicMock()
        mock_requests.get.return_value = mock_response

        mock_converter = MagicMock()
        mock_converter.handle.return_value = "Hello world\n"
        mock_h2t.HTML2Text.return_value = mock_converter

        tools = ResearchTools()
        result = tools.web_fetch("https://example.com")
        assert "Hello world" in result
        mock_requests.get.assert_called_once()

    @patch("tron.research_mcp.requests")
    @patch("tron.research_mcp.html2text")
    def test_web_fetch_truncates_long_content(self, mock_h2t, mock_requests):
        """web_fetch truncates output to MAX_FETCH_CHARS."""
        mock_response = MagicMock()
        mock_response.text = "<html><body>x</body></html>"
        mock_response.raise_for_status = MagicMock()
        mock_requests.get.return_value = mock_response

        long_text = "x" * 20000
        mock_converter = MagicMock()
        mock_converter.handle.return_value = long_text
        mock_h2t.HTML2Text.return_value = mock_converter

        tools = ResearchTools()
        result = tools.web_fetch("https://example.com")
        assert len(result) <= ResearchTools.MAX_FETCH_CHARS + 50  # allow for truncation message

    @patch("tron.research_mcp.requests")
    def test_web_fetch_handles_error(self, mock_requests):
        """web_fetch returns error dict on network failure."""
        mock_requests.get.side_effect = Exception("Connection refused")
        tools = ResearchTools()
        result = tools.web_fetch("https://bad-url.example.com")
        assert "error" in result
        assert "Connection refused" in result["error"]
```

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && python3 -m pytest tests/test_research_mcp.py -v
```

Expected: FAIL — `ModuleNotFoundError: No module named 'tron.research_mcp'`

**Step 3: Implement research MCP server (GREEN)**

Create `src/tron/research_mcp.py`:

```python
# src/tron/research_mcp.py
"""MCP server for web research capabilities.

Provides structured web search and URL fetching tools for the brain
to look up external information (API docs, model specs, changelogs)
during brainstorming sessions.
"""

from __future__ import annotations

import json
import logging
import sys

import html2text
import requests
from duckduckgo_search import DDGS

logger = logging.getLogger("tron.research_mcp")


class ResearchTools:
    """Business logic for research MCP tools."""

    MAX_FETCH_CHARS = 10000

    def web_search(self, query: str, max_results: int = 5) -> list[dict] | dict:
        """Search the web and return structured results.

        Returns list of {title, url, snippet} dicts, or {error} on failure.
        """
        try:
            with DDGS() as ddgs:
                raw = ddgs.text(query, max_results=max_results)
            return [
                {
                    "title": r.get("title", ""),
                    "url": r.get("href", ""),
                    "snippet": r.get("body", ""),
                }
                for r in raw
            ]
        except Exception as e:
            logger.error(f"Web search failed: {e}")
            return {"error": str(e)}

    def web_fetch(self, url: str, prompt: str = "") -> str | dict:
        """Fetch a URL and return extracted text content.

        Args:
            url: URL to fetch.
            prompt: Optional context about what to extract (for audit trail).

        Returns text content truncated to MAX_FETCH_CHARS, or {error} on failure.
        """
        try:
            response = requests.get(url, timeout=15, headers={
                "User-Agent": "TronResearch/1.0"
            })
            response.raise_for_status()

            converter = html2text.HTML2Text()
            converter.ignore_links = False
            converter.ignore_images = True
            converter.body_width = 0
            text = converter.handle(response.text)

            if len(text) > self.MAX_FETCH_CHARS:
                text = text[:self.MAX_FETCH_CHARS] + "\n\n[Content truncated]"

            return text
        except Exception as e:
            logger.error(f"Web fetch failed for {url}: {e}")
            return {"error": str(e)}


def _create_mcp_server(tools: ResearchTools):
    """Create and configure the FastMCP server wrapping ResearchTools."""
    from mcp.server.fastmcp import FastMCP

    mcp = FastMCP("research")

    @mcp.tool()
    def web_search(query: str, max_results: int = 5) -> str:
        """Search the web for information. Returns structured results."""
        result = tools.web_search(query, max_results)
        return json.dumps(result, indent=2)

    @mcp.tool()
    def web_fetch(url: str, prompt: str = "") -> str:
        """Fetch a URL and extract text content."""
        result = tools.web_fetch(url, prompt)
        if isinstance(result, dict):
            return json.dumps(result)
        return result

    return mcp


def main():
    """Entry point when run as MCP server subprocess."""
    tools = ResearchTools()
    mcp = _create_mcp_server(tools)
    mcp.run()


if __name__ == "__main__":
    main()
```

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && python3 -m pytest tests/test_research_mcp.py -v
```

Expected: 6 passed

**Step 4: Run full test suite to verify no regressions**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && python3 -m pytest tests/ -v
```

Expected: All tests pass (existing 120 + 6 new = 126), 0 warnings

**Step 5: Stage changes**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && git add pyproject.toml src/tron/research_mcp.py tests/test_research_mcp.py
```

Expected: Changes staged

---

## Task 2: Ollama Management MCP Server (TDD)

**Files:**
- Create: `tests/test_ollama_mcp.py`
- Create: `src/tron/ollama_mcp.py`

**Step 1: Write tests for ollama MCP (RED)**

Create `tests/test_ollama_mcp.py`:

```python
# tests/test_ollama_mcp.py
"""Tests for the ollama management MCP server business logic."""

import json
import pytest
from unittest.mock import patch, MagicMock

from tron.ollama_mcp import OllamaTools


class TestListModels:
    @patch("tron.ollama_mcp.subprocess")
    def test_list_models_returns_structured_output(self, mock_sub):
        """list_models parses ollama list output into structured data."""
        mock_sub.run.return_value = MagicMock(
            returncode=0,
            stdout="NAME                 ID           SIZE     MODIFIED\nqwen3:8b             abc123       4.9 GB   2 hours ago\nllama3.2:3b          def456       2.0 GB   3 days ago\n",
        )
        tools = OllamaTools()
        result = tools.list_models()
        assert len(result) == 2
        assert result[0]["name"] == "qwen3:8b"
        assert result[1]["name"] == "llama3.2:3b"

    @patch("tron.ollama_mcp.subprocess")
    def test_list_models_handles_empty(self, mock_sub):
        """list_models returns empty list when no models installed."""
        mock_sub.run.return_value = MagicMock(
            returncode=0,
            stdout="NAME                 ID           SIZE     MODIFIED\n",
        )
        tools = OllamaTools()
        result = tools.list_models()
        assert result == []


class TestShowModel:
    @patch("tron.ollama_mcp.subprocess")
    def test_show_model_returns_info(self, mock_sub):
        """show_model returns model details."""
        mock_sub.run.return_value = MagicMock(
            returncode=0,
            stdout='  Model\n    architecture    qwen3\n    parameters      8.2B\n    quantization    Q4_K_M\n    context length  40960\n',
        )
        tools = OllamaTools()
        result = tools.show_model("qwen3:8b")
        assert result["name"] == "qwen3:8b"
        assert "raw_output" in result
        mock_sub.run.assert_called_once()

    @patch("tron.ollama_mcp.subprocess")
    def test_show_model_error(self, mock_sub):
        """show_model returns error when model not found."""
        mock_sub.run.return_value = MagicMock(
            returncode=1,
            stderr="Error: model 'nonexistent' not found",
        )
        tools = OllamaTools()
        result = tools.show_model("nonexistent")
        assert "error" in result


class TestListRunning:
    @patch("tron.ollama_mcp.subprocess")
    def test_list_running_returns_processes(self, mock_sub):
        """list_running parses ollama ps output."""
        mock_sub.run.return_value = MagicMock(
            returncode=0,
            stdout="NAME        ID           SIZE     PROCESSOR    UNTIL\nqwen3:8b    abc123       6.4 GB   100% GPU     4 minutes from now\n",
        )
        tools = OllamaTools()
        result = tools.list_running()
        assert len(result) == 1
        assert result[0]["name"] == "qwen3:8b"


class TestPullModel:
    @patch("tron.ollama_mcp.subprocess")
    def test_pull_model_success(self, mock_sub):
        """pull_model returns success on successful pull."""
        mock_sub.run.return_value = MagicMock(returncode=0, stdout="pulling manifest\nsuccess\n", stderr="")
        tools = OllamaTools()
        result = tools.pull_model("qwen3:8b")
        assert result["success"] is True
        assert result["name"] == "qwen3:8b"

    @patch("tron.ollama_mcp.subprocess")
    def test_pull_model_failure(self, mock_sub):
        """pull_model returns error on failure."""
        mock_sub.run.return_value = MagicMock(returncode=1, stdout="", stderr="Error: pull failed")
        tools = OllamaTools()
        result = tools.pull_model("nonexistent:model")
        assert "error" in result


class TestRemoveModel:
    @patch("tron.ollama_mcp.subprocess")
    def test_remove_model_success(self, mock_sub):
        """remove_model returns success."""
        mock_sub.run.return_value = MagicMock(returncode=0, stdout="deleted 'qwen3:8b'\n", stderr="")
        tools = OllamaTools()
        result = tools.remove_model("qwen3:8b")
        assert result["success"] is True
        assert result["name"] == "qwen3:8b"

    @patch("tron.ollama_mcp.subprocess")
    def test_remove_model_failure(self, mock_sub):
        """remove_model returns error when model not found."""
        mock_sub.run.return_value = MagicMock(returncode=1, stdout="", stderr="Error: model 'x' not found")
        tools = OllamaTools()
        result = tools.remove_model("x")
        assert "error" in result


class TestCreateModel:
    @patch("tron.ollama_mcp.subprocess")
    def test_create_model_generates_modelfile(self, mock_sub):
        """create_model generates a Modelfile with FROM and num_ctx."""
        mock_sub.run.return_value = MagicMock(returncode=0, stdout="success\n", stderr="")
        tools = OllamaTools()
        result = tools.create_model("qwen3:8b-maxctx", from_model="qwen3:8b", num_ctx=131072)
        assert result["success"] is True
        assert result["name"] == "qwen3:8b-maxctx"
        # Verify the subprocess call included -f flag with a temp file
        call_args = mock_sub.run.call_args
        assert "create" in call_args[0][0]
        assert "-f" in call_args[0][0]

    @patch("tron.ollama_mcp.subprocess")
    def test_create_model_with_system_prompt(self, mock_sub):
        """create_model includes SYSTEM directive when system param provided."""
        mock_sub.run.return_value = MagicMock(returncode=0, stdout="success\n", stderr="")
        tools = OllamaTools()
        result = tools.create_model("custom:v1", from_model="qwen3:8b", system="You are a helpful assistant.")
        assert result["success"] is True

    @patch("tron.ollama_mcp.subprocess")
    def test_create_model_failure(self, mock_sub):
        """create_model returns error on failure."""
        mock_sub.run.return_value = MagicMock(returncode=1, stdout="", stderr="Error: invalid model")
        tools = OllamaTools()
        result = tools.create_model("bad:model", from_model="nonexistent")
        assert "error" in result
```

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && python3 -m pytest tests/test_ollama_mcp.py -v
```

Expected: FAIL — `ModuleNotFoundError: No module named 'tron.ollama_mcp'`

**Step 2: Implement ollama MCP server (GREEN)**

Create `src/tron/ollama_mcp.py`:

```python
# src/tron/ollama_mcp.py
"""MCP server for Ollama model management.

Provides tools for listing, pulling, removing, and creating Ollama models.
Wraps the ollama CLI via subprocess with structured input/output.
"""

from __future__ import annotations

import json
import logging
import os
import subprocess
import sys
import tempfile

logger = logging.getLogger("tron.ollama_mcp")


class OllamaTools:
    """Business logic for ollama management MCP tools."""

    def _run_ollama(self, args: list[str], timeout: int = 60) -> subprocess.CompletedProcess:
        """Run an ollama CLI command and return the result."""
        return subprocess.run(
            ["ollama"] + args,
            capture_output=True,
            text=True,
            timeout=timeout,
        )

    def list_models(self) -> list[dict]:
        """List installed models. Returns list of {name, id, size, modified}."""
        result = self._run_ollama(["list"])
        if result.returncode != 0:
            return []
        lines = result.stdout.strip().split("\n")
        if len(lines) <= 1:
            return []
        models = []
        for line in lines[1:]:  # skip header
            parts = line.split()
            if parts:
                models.append({
                    "name": parts[0],
                    "raw_line": line.strip(),
                })
        return models

    def show_model(self, name: str) -> dict:
        """Show model details. Returns {name, raw_output} or {error}."""
        result = self._run_ollama(["show", name])
        if result.returncode != 0:
            return {"error": result.stderr.strip() or f"Failed to show model '{name}'"}
        return {
            "name": name,
            "raw_output": result.stdout,
        }

    def list_running(self) -> list[dict]:
        """List running models. Returns list of {name, raw_line}."""
        result = self._run_ollama(["ps"])
        if result.returncode != 0:
            return []
        lines = result.stdout.strip().split("\n")
        if len(lines) <= 1:
            return []
        models = []
        for line in lines[1:]:
            parts = line.split()
            if parts:
                models.append({
                    "name": parts[0],
                    "raw_line": line.strip(),
                })
        return models

    def pull_model(self, name: str) -> dict:
        """Pull a model. Returns {success, name} or {error}."""
        result = self._run_ollama(["pull", name], timeout=600)
        if result.returncode != 0:
            return {"error": result.stderr.strip() or f"Failed to pull '{name}'"}
        return {"success": True, "name": name}

    def remove_model(self, name: str) -> dict:
        """Remove a model. Returns {success, name} or {error}."""
        result = self._run_ollama(["rm", name])
        if result.returncode != 0:
            return {"error": result.stderr.strip() or f"Failed to remove '{name}'"}
        return {"success": True, "name": name}

    def create_model(
        self,
        name: str,
        from_model: str,
        num_ctx: int | None = None,
        system: str | None = None,
    ) -> dict:
        """Create a model variant from a Modelfile. Returns {success, name} or {error}."""
        modelfile_lines = [f"FROM {from_model}"]
        if num_ctx is not None:
            modelfile_lines.append(f"PARAMETER num_ctx {num_ctx}")
        if system is not None:
            modelfile_lines.append(f'SYSTEM """{system}"""')

        modelfile_content = "\n".join(modelfile_lines) + "\n"

        with tempfile.NamedTemporaryFile(mode="w", suffix=".Modelfile", delete=False) as f:
            f.write(modelfile_content)
            modelfile_path = f.name

        try:
            result = self._run_ollama(["create", name, "-f", modelfile_path], timeout=120)
            if result.returncode != 0:
                return {"error": result.stderr.strip() or f"Failed to create '{name}'"}
            return {"success": True, "name": name}
        finally:
            os.unlink(modelfile_path)


def _create_mcp_server(tools: OllamaTools):
    """Create and configure the FastMCP server wrapping OllamaTools."""
    from mcp.server.fastmcp import FastMCP

    mcp = FastMCP("ollama-manager")

    @mcp.tool()
    def list_models() -> str:
        """List all installed Ollama models."""
        return json.dumps(tools.list_models(), indent=2)

    @mcp.tool()
    def show_model(name: str) -> str:
        """Show details for a specific model (parameters, context length, quantization)."""
        return json.dumps(tools.show_model(name), indent=2)

    @mcp.tool()
    def list_running() -> str:
        """List currently running Ollama models."""
        return json.dumps(tools.list_running(), indent=2)

    @mcp.tool()
    def pull_model(name: str) -> str:
        """Pull (download) a model from the Ollama registry."""
        return json.dumps(tools.pull_model(name))

    @mcp.tool()
    def remove_model(name: str) -> str:
        """Remove an installed model."""
        return json.dumps(tools.remove_model(name))

    @mcp.tool()
    def create_model(
        name: str,
        from_model: str,
        num_ctx: int | None = None,
        system: str | None = None,
    ) -> str:
        """Create a custom model variant with adjusted parameters (e.g., extended context window)."""
        return json.dumps(tools.create_model(name, from_model, num_ctx, system))

    return mcp


def main():
    """Entry point when run as MCP server subprocess."""
    tools = OllamaTools()
    mcp = _create_mcp_server(tools)
    mcp.run()


if __name__ == "__main__":
    main()
```

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && python3 -m pytest tests/test_ollama_mcp.py -v
```

Expected: 11 passed

**Step 3: Run full test suite**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && python3 -m pytest tests/ -v
```

Expected: All tests pass, 0 warnings

**Step 4: Stage changes**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && git add src/tron/ollama_mcp.py tests/test_ollama_mcp.py
```

Expected: Changes staged

---

## Task 3: Worker Spawn Pipeline (TDD)

**Files:**
- Modify: `src/tron/orchestrator_mcp.py:22-26,41-86`
- Modify: `tests/test_orchestrator_mcp.py`
- Modify: `src/tron/main.py:30-34,230-266`

**Step 1: Write tests for spawn improvements (RED)**

Add new test classes to `tests/test_orchestrator_mcp.py`:

```python
# Append to tests/test_orchestrator_mcp.py

class TestSpawnWorkerModelName:
    def test_ollama_requires_model_name(self, tools):
        """Ollama spawn without model_name raises ValueError."""
        with pytest.raises(ValueError, match="model_name is required"):
            tools.spawn_worker(
                worker_id="w1",
                worker_type="ollama",
                repo="/tmp/repo",
                objective="Do something",
            )

    def test_ollama_with_model_name_constructs_command(self, tools, mock_tmux):
        """Ollama spawn with model_name constructs dynamic command."""
        tools.spawn_worker(
            worker_id="w1",
            worker_type="ollama",
            repo="/tmp/repo",
            objective="Do something",
            model_name="qwen3:8b-maxctx",
        )
        # Verify tmux.spawn_session was called with the dynamic command
        call_args = mock_tmux.spawn_session.call_args
        cmd = call_args[0][1]  # second positional arg is the command
        assert "qwen3:8b-maxctx" in cmd
        assert "--model" in cmd

    def test_claude_does_not_require_model_name(self, tools, mock_tmux):
        """Claude worker types don't require model_name."""
        result = tools.spawn_worker(
            worker_id="w1",
            worker_type="claude-sonnet",
            repo="/tmp/repo",
            objective="Do something",
        )
        assert "w1" in result


class TestSpawnWorkerProfessionalMode:
    def test_spawn_sends_professional_mode_before_objective(self, tools, mock_tmux):
        """Spawn sends /activate-professional-mode then objective."""
        tools.spawn_worker(
            worker_id="w1",
            worker_type="claude-sonnet",
            repo="/tmp/repo",
            objective="Build feature X",
        )
        calls = mock_tmux.send_keys.call_args_list
        # First send_keys should be professional mode activation
        assert "/activate-professional-mode" in calls[0][0][1]
        # Second send_keys should be the objective
        assert "Build feature X" in calls[1][0][1]


class TestSpawnWorkerTrust:
    def test_spawn_calls_ensure_trusted(self, tools, mock_tmux):
        """Spawn pre-trusts the worker's repo directory."""
        with patch("tron.orchestrator_mcp.ensure_worker_trusted") as mock_trust:
            tools.spawn_worker(
                worker_id="w1",
                worker_type="claude-sonnet",
                repo="/tmp/my-repo",
                objective="Do something",
            )
            mock_trust.assert_called_once_with("/tmp/my-repo")
```

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && python3 -m pytest tests/test_orchestrator_mcp.py -v
```

Expected: 3+ FAIL — model_name not implemented, professional mode not sent, trust not called

**Step 2: Implement spawn improvements in orchestrator_mcp.py (GREEN)**

Modify `src/tron/orchestrator_mcp.py`:

(a) Replace WORKER_COMMANDS (line 22-26) — remove static ollama entry:
```python
WORKER_COMMANDS = {
    "claude-opus": "claude --model opus --dangerously-skip-permissions",
    "claude-sonnet": "claude --model sonnet --dangerously-skip-permissions",
}

VALID_WORKER_TYPES = {"claude-opus", "claude-sonnet", "ollama"}
```

(b) Add `ensure_worker_trusted` function after the imports (~line 20):
```python
import fcntl

def ensure_worker_trusted(cwd: str) -> None:
    """Pre-trust a worker's directory in ~/.claude.json to skip trust dialog."""
    claude_json_path = os.path.expanduser("~/.claude.json")
    abs_cwd = os.path.abspath(cwd)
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
                return
            project["hasTrustDialogAccepted"] = True
            project.setdefault("allowedTools", [])
            projects[abs_cwd] = project
            data["projects"] = projects
            f.seek(0)
            f.truncate()
            json.dump(data, f, indent=2)
            logger.info(f"Added trust entry for worker directory: {abs_cwd}")
    except FileNotFoundError:
        logger.warning(f"{claude_json_path} not found — cannot pre-trust worker directory")
    except OSError as e:
        logger.warning(f"Could not update {claude_json_path}: {e}")
```

(c) Add `_wait_for_ready` method to OrchestratorTools:
```python
    def _wait_for_ready(self, session_name: str, timeout: int = 30) -> bool:
        """Poll tmux pane until Claude Code is ready.

        Ready indicator: 'robertpowers v' in the statusline.
        Also handles trust dialog if it appears unexpectedly.
        """
        import time
        deadline = time.time() + timeout
        while time.time() < deadline:
            output = self.tmux.read_log_tail(session_name, lines=20)
            if "trust this folder" in output.lower():
                self.tmux.send_keys(session_name, "")
                time.sleep(1)
                continue
            if "robertpowers v" in output:
                return True
            time.sleep(1)
        logger.warning(f"Timed out waiting for {session_name} to be ready")
        return False
```

(d) Rewrite `spawn_worker` method to include model_name, trust, polling, and professional mode:
```python
    def spawn_worker(
        self,
        worker_id: str,
        worker_type: str,
        repo: str,
        objective: str,
        allowed_paths: list[str] | None = None,
        model_name: str | None = None,
    ) -> str:
        """Spawn a new worker with the given objective."""
        if worker_type not in VALID_WORKER_TYPES:
            raise ValueError(
                f"Invalid worker type '{worker_type}'. "
                f"Supported: {', '.join(sorted(VALID_WORKER_TYPES))}"
            )

        # Ollama requires model_name
        if worker_type == "ollama" and not model_name:
            raise ValueError(
                "model_name is required for ollama workers. "
                "Use list_models to see available models."
            )

        # Enforce ollama singleton
        if worker_type == "ollama":
            running_ollama = self.registry.get_running_workers_by_type("ollama")
            if running_ollama:
                raise ValueError(
                    f"Ollama worker slot occupied by '{running_ollama[0]['id']}'. "
                    f"Wait for completion or use claude-opus/claude-sonnet."
                )

        # Pre-trust worker directory
        ensure_worker_trusted(repo)

        # Build command
        if worker_type == "ollama":
            cmd = f"ollama launch claude --model {model_name} -- --dangerously-skip-permissions"
        else:
            cmd = WORKER_COMMANDS[worker_type]

        session_name = f"tron-{worker_id}"
        success = self.tmux.spawn_session(session_name, cmd, cwd=repo)
        if not success:
            raise RuntimeError(
                f"Failed to spawn tmux session for worker '{worker_id}'"
            )

        self.registry.register_worker(worker_id, worker_type, session_name, repo=repo)

        # Wait for Claude Code to initialize
        if not self._wait_for_ready(session_name, timeout=30):
            logger.warning(f"Worker {worker_id} slow to start — sending commands anyway")

        # Activate professional mode first
        self.tmux.send_keys(session_name, "/activate-professional-mode")

        # Wait for professional mode to activate
        if not self._wait_for_ready(session_name, timeout=15):
            logger.warning(f"Worker {worker_id} slow to activate professional mode")

        # Send objective
        self.tmux.send_keys(session_name, objective)

        self.registry.log_event(
            "worker_spawned",
            worker_id=worker_id,
            details={
                "type": worker_type,
                "repo": repo,
                "objective": objective,
                "model_name": model_name,
                "allowed_paths": allowed_paths,
            },
        )

        return f"Worker '{worker_id}' spawned ({worker_type}) in {repo}"
```

(e) Update the FastMCP spawn_worker wrapper to include model_name:
```python
    @mcp.tool()
    def spawn_worker(
        worker_id: str,
        worker_type: str,
        repo: str,
        objective: str,
        allowed_paths: list[str] | None = None,
        model_name: str | None = None,
    ) -> str:
        """Spawn a new worker with the given objective."""
        return tools.spawn_worker(worker_id, worker_type, repo, objective, allowed_paths, model_name)
```

(f) Update main.py WORKER_COMMANDS (line 30-34) to remove ollama:
```python
WORKER_COMMANDS = {
    "claude-opus": "claude --model opus --dangerously-skip-permissions",
    "claude-sonnet": "claude --model sonnet --dangerously-skip-permissions",
}
```

And update `_handle_spawn_worker` in main.py (line 230-266) to handle ollama dynamically and match the new orchestrator pattern (this is the fallback path for Slack-initiated spawns, if any):
```python
    def _handle_spawn_worker(self, decision: dict):
        """Spawn a worker from a brain decision."""
        worker_id = decision.get("worker_id", "")
        worker_type = decision.get("type", "claude-sonnet")
        repo = decision.get("repo", "")
        objective = decision.get("objective", "")
        model_name = decision.get("model_name", "")
        session_name = f"tron-{worker_id}"

        valid_types = {"claude-opus", "claude-sonnet", "ollama"}
        if worker_type not in valid_types:
            self.slack.post_message(
                f"Unknown worker type `{worker_type}`. "
                f"Supported: {', '.join(sorted(valid_types))}"
            )
            return

        if worker_type == "ollama" and not model_name:
            self.slack.post_message(
                f"Cannot spawn ollama worker `{worker_id}` — model_name is required."
            )
            return

        # Enforce ollama singleton
        if worker_type == "ollama":
            existing = self.registry.get_running_workers_by_type("ollama")
            if existing:
                self.slack.post_message(
                    f"Local LLM worker slot occupied by `{existing[0]['id']}`. "
                    f"Wait for completion or use claude-opus/claude-sonnet."
                )
                return

        # Build command
        if worker_type == "ollama":
            cmd = f"ollama launch claude --model {model_name} -- --dangerously-skip-permissions"
        else:
            cmd = WORKER_COMMANDS[worker_type]

        # Pre-trust worker directory
        ensure_brain_trusted(repo)

        success = self.tmux.spawn_session(session_name, cmd, cwd=repo)
        if success:
            self.registry.register_worker(worker_id, worker_type, session_name, repo=repo)
            self.tmux.send_keys(session_name, objective)
            self.slack.post_message(format_worker_spawned(worker_id, worker_type, repo, objective))
            self.registry.log_event("worker_spawned", worker_id=worker_id, details=decision)
        else:
            self.slack.post_message(f"Failed to spawn worker `{worker_id}`.")
```

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && python3 -m pytest tests/test_orchestrator_mcp.py -v
```

Expected: All tests pass (existing 8 + 4 new = 12)

**Step 3: Run full test suite**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && python3 -m pytest tests/ -v
```

Expected: All tests pass, 0 warnings

**Step 4: Stage changes**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && git add src/tron/orchestrator_mcp.py tests/test_orchestrator_mcp.py src/tron/main.py
```

Expected: Changes staged

---

## Task 4: Tool Guard + MCP Discovery (TDD)

Depends on: Tasks 1, 2

**Files:**
- Modify: `src/tron/brain_client.py:28-33,109-143,86-107,160-192`
- Modify: `tests/test_brain_client.py`

**Step 1: Write tests for tool guard + MCP discovery (RED)**

Append new test classes to `tests/test_brain_client.py`:

```python
# Append to tests/test_brain_client.py

class TestResearchToolGuard:
    """Research MCP tools are always ungated."""

    def test_web_search_allowed_without_memory(self):
        """research.web_search is ungated — allowed without memory search."""
        client = BrainClient()
        assert client._memory_armed is False
        allowed, msg = client._tool_guard_logic(
            "mcp__research__web_search", {"query": "test"}
        )
        assert allowed is True
        assert msg is None

    def test_web_fetch_allowed_without_memory(self):
        """research.web_fetch is ungated — allowed without memory search."""
        client = BrainClient()
        allowed, msg = client._tool_guard_logic(
            "mcp__research__web_fetch", {"url": "https://example.com"}
        )
        assert allowed is True
        assert msg is None

    def test_research_tools_do_not_arm_toggle(self):
        """Research tools do not arm the memory toggle (unlike episodic memory)."""
        client = BrainClient()
        client._tool_guard_logic("mcp__research__web_search", {"query": "test"})
        assert client._memory_armed is False


class TestOllamaManagerToolGuard:
    """Ollama management tools: queries ungated, mutations gated."""

    def test_list_models_ungated(self):
        """list_models is a query tool — always allowed."""
        client = BrainClient()
        allowed, msg = client._tool_guard_logic(
            "mcp__ollama-manager__list_models", {}
        )
        assert allowed is True
        assert msg is None

    def test_show_model_ungated(self):
        """show_model is a query tool — always allowed."""
        client = BrainClient()
        allowed, msg = client._tool_guard_logic(
            "mcp__ollama-manager__show_model", {"name": "qwen3:8b"}
        )
        assert allowed is True
        assert msg is None

    def test_list_running_ungated(self):
        """list_running is a query tool — always allowed."""
        client = BrainClient()
        allowed, msg = client._tool_guard_logic(
            "mcp__ollama-manager__list_running", {}
        )
        assert allowed is True
        assert msg is None

    def test_pull_model_gated(self):
        """pull_model is gated — denied without memory search."""
        client = BrainClient()
        allowed, msg = client._tool_guard_logic(
            "mcp__ollama-manager__pull_model", {"name": "qwen3:8b"}
        )
        assert allowed is False
        assert "search episodic memory" in msg.lower()

    def test_remove_model_gated(self):
        """remove_model is gated — denied without memory search."""
        client = BrainClient()
        allowed, msg = client._tool_guard_logic(
            "mcp__ollama-manager__remove_model", {"name": "qwen3:8b"}
        )
        assert allowed is False

    def test_create_model_gated(self):
        """create_model is gated — denied without memory search."""
        client = BrainClient()
        allowed, msg = client._tool_guard_logic(
            "mcp__ollama-manager__create_model", {"name": "custom", "from_model": "qwen3:8b"}
        )
        assert allowed is False

    def test_gated_ollama_tool_allowed_when_armed(self):
        """Gated ollama tool passes when memory was searched."""
        client = BrainClient()
        client._memory_armed = True
        allowed, msg = client._tool_guard_logic(
            "mcp__ollama-manager__pull_model", {"name": "qwen3:8b"}
        )
        assert allowed is True
        assert client._memory_armed is False  # disarmed after use
```

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && python3 -m pytest tests/test_brain_client.py -v
```

Expected: 10+ FAIL — new tool name prefixes not yet recognized

**Step 2: Implement tool guard updates in brain_client.py (GREEN)**

(a) Add ollama-manager gated tools to `GATED_TOOLS` set (line 28-33):
```python
    GATED_TOOLS = {
        "mcp__orchestrator__spawn_worker",
        "mcp__orchestrator__approve_plan",
        "mcp__orchestrator__reject_plan",
        "mcp__orchestrator__send_to_worker",
        "mcp__ollama-manager__pull_model",
        "mcp__ollama-manager__remove_model",
        "mcp__ollama-manager__create_model",
    }
```

(b) Add ollama-manager query tools constant after GATED_TOOLS:
```python
    # Ollama-manager query tools that bypass the memory toggle
    OLLAMA_QUERY_TOOLS = {
        "mcp__ollama-manager__list_models",
        "mcp__ollama-manager__show_model",
        "mcp__ollama-manager__list_running",
    }
```

(c) Update `_tool_guard_logic` (line 109-143) to handle research and ollama-manager prefixes. Add before the Bash check:
```python
        # Research tools — always ungated (read-only information gathering)
        if tool_name.startswith("mcp__research__"):
            return (True, None)

        # Ollama-manager query tools — ungated
        if tool_name in self.OLLAMA_QUERY_TOOLS:
            return (True, None)
```

(d) Add MCP discovery for research and ollama-manager in `start()` (after orchestrator discovery, ~line 93):
```python
        # Resolve research MCP server path
        research_candidate = Path(__file__).parent / "research_mcp.py"
        self._research_path = str(research_candidate) if research_candidate.exists() else None

        # Resolve ollama-manager MCP server path
        ollama_candidate = Path(__file__).parent / "ollama_mcp.py"
        self._ollama_path = str(ollama_candidate) if ollama_candidate.exists() else None
```

(e) Add `_research_path` and `_ollama_path` to `__init__` (after `_db_path`, ~line 84):
```python
        self._research_path: str | None = None
        self._ollama_path: str | None = None
```

(f) Add new MCP servers to the mcp_servers dict in `_brain_session()` (after orchestrator config, ~line 182):
```python
        if self._research_path:
            mcp_servers["research"] = {
                "command": "python3",
                "args": [self._research_path],
            }
        if self._ollama_path:
            mcp_servers["ollama-manager"] = {
                "command": "python3",
                "args": [self._ollama_path],
            }
```

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && python3 -m pytest tests/test_brain_client.py -v
```

Expected: All tests pass (existing 35 + 10 new = 45)

**Step 3: Run full test suite**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && python3 -m pytest tests/ -v
```

Expected: All tests pass, 0 warnings

**Step 4: Stage changes**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && git add src/tron/brain_client.py tests/test_brain_client.py
```

Expected: Changes staged

---

## Task 5: Brain System Prompt Update

Depends on: Tasks 1, 2, 3, 4

No tests required: documentation-only change.

**Files:**
- Modify: `src/brain/system_prompt.md:82-99`

**Step 1: Add Research Tools section after Analysis Tools**

In `src/brain/system_prompt.md`, after the "### Analysis Tools" section (line 86) and before "### Bash (restricted)" (line 88), insert:

```markdown
### Research Tools (ungated)

These tools are freely available for information gathering. No memory search required.

**`research.web_search`** — Search the web for information
| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `query` | string | yes | Search query |
| `max_results` | int | no | Maximum results (default: 5) |

**`research.web_fetch`** — Fetch and extract text from a URL
| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `url` | string | yes | URL to fetch |
| `prompt` | string | no | Context about what to extract |

### Ollama Model Management

**Query tools (ungated):**

**`ollama-manager.list_models`** — List all installed Ollama models (no parameters)
**`ollama-manager.show_model`** — Show model details (parameters, context length, quantization)
| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `name` | string | yes | Model name (e.g., "qwen3:8b") |

**`ollama-manager.list_running`** — List currently running models (no parameters)

**Action tools (gated — require memory search first):**

**`ollama-manager.pull_model`** — Download a model from registry
| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `name` | string | yes | Model to pull (e.g., "qwen3:8b") |

**`ollama-manager.remove_model`** — Remove an installed model
| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `name` | string | yes | Model to remove |

**`ollama-manager.create_model`** — Create a custom model variant
| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `name` | string | yes | Name for new model (e.g., "qwen3:8b-maxctx") |
| `from_model` | string | yes | Base model to derive from |
| `num_ctx` | int | no | Context window size (e.g., 131072) |
| `system` | string | no | System prompt for the model |
```

**Step 2: Update ollama worker type row in Worker Type Selection table**

In the Worker Type Selection table (line 105-109), update the ollama row to note model_name requirement:

```markdown
| `ollama` | Simple fixes, config changes, local/offline work | Free | **ONE AT A TIME** (GPU singleton, hard enforced). **model_name required** in spawn_worker. |
```

**Step 3: Stage changes**

Run:
```bash
cd /Users/roberthyatt/Code/claude-tron && git add src/brain/system_prompt.md
```

Expected: Changes staged
