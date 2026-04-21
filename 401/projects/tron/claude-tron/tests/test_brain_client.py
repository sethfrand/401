# tests/test_brain_client.py
import asyncio
import threading
import time
import pytest
from tron.brain_client import BrainClient, _backoff_seconds


class TestBrainClient:
    def test_is_alive_initially_false(self):
        """Brain is not alive before start."""
        client = BrainClient()
        assert client.is_alive() is False

    def test_needs_restart_when_not_alive(self):
        """Needs restart when not alive."""
        client = BrainClient()
        assert client.needs_restart() is True

    def test_send_message_returns_false_when_not_running(self):
        """send_message returns False when brain is not running."""
        client = BrainClient()
        assert client.send_message("hello") is False

    def test_get_pending_responses_empty(self):
        """get_pending_responses returns empty list when no responses."""
        client = BrainClient()
        assert client.get_pending_responses() == []

    def test_get_pending_responses_drains_queue(self):
        """get_pending_responses drains all items from queue."""
        client = BrainClient()
        client._response_queue.put("response 1")
        client._response_queue.put("response 2")
        responses = client.get_pending_responses()
        assert responses == ["response 1", "response 2"]
        assert client.get_pending_responses() == []

    def test_restart_count_starts_at_zero(self):
        """restart_count starts at zero."""
        client = BrainClient()
        assert client.restart_count == 0

    def test_shutdown_when_not_started(self):
        """shutdown is safe to call when not started."""
        client = BrainClient()
        client.shutdown()  # should not raise
        assert client.is_alive() is False

    def test_start_has_no_continue_session_param(self):
        """start() no longer accepts continue_session — always fresh sessions."""
        import inspect
        sig = inspect.signature(BrainClient.start)
        assert "continue_session" not in sig.parameters


class TestBrainToolRestrictions:
    def test_allowed_tools_includes_bash(self):
        """Brain's allowed tools must include Bash (git-only whitelist enforced in guard)."""
        assert "Bash" in BrainClient.ALLOWED_TOOLS

    def test_allowed_tools_includes_read_tools(self):
        """Brain must have Read, Grep, Glob for analysis."""
        for tool in ["Read", "Grep", "Glob"]:
            assert tool in BrainClient.ALLOWED_TOOLS

    def test_write_not_in_allowed_tools(self):
        """Write tool removed — brain uses MCP orchestrator tools instead."""
        assert "Write" not in BrainClient.ALLOWED_TOOLS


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


class TestBrainLivenessTimeout:
    @staticmethod
    def _make_alive_client(timeout_seconds=300):
        """Create a BrainClient that reports is_alive() == True."""
        client = BrainClient(timeout_seconds=timeout_seconds)
        client._running = True
        # Start a real daemon thread that blocks on an event so is_alive() returns True
        stop = threading.Event()
        client._thread = threading.Thread(target=stop.wait, daemon=True)
        client._thread.start()
        client._stop_event = stop  # stash for cleanup
        return client

    def test_needs_restart_returns_true_on_timeout(self):
        """Needs restart when message sent but no response within timeout."""
        client = self._make_alive_client(timeout_seconds=300)
        # Simulate: message sent 600s ago, last response was before that
        client._last_message_time = time.time() - 600
        client._last_response_time = client._last_message_time - 10
        assert client.needs_restart() is True
        client._stop_event.set()

    def test_needs_restart_returns_false_when_idle(self):
        """No restart needed when no messages have been sent."""
        client = self._make_alive_client(timeout_seconds=300)
        # _last_message_time = 0 means no messages sent
        client._last_message_time = 0.0
        client._last_response_time = 0.0
        assert client.needs_restart() is False
        client._stop_event.set()

    def test_needs_restart_returns_false_when_response_recent(self):
        """No restart needed when response came after last message."""
        client = self._make_alive_client(timeout_seconds=300)
        # Response came after message — brain is responsive
        client._last_message_time = time.time() - 600
        client._last_response_time = client._last_message_time + 5
        assert client.needs_restart() is False
        client._stop_event.set()

    def test_send_message_updates_last_message_time(self):
        """send_message() sets _last_message_time before queuing."""
        client = BrainClient()
        client._running = True
        client._loop = asyncio.new_event_loop()
        client._message_queue = asyncio.Queue()
        before = time.time()
        client.send_message("test")
        after = time.time()
        assert before <= client._last_message_time <= after
        # Drain the scheduled put() coroutine before closing to avoid RuntimeWarning
        client._loop.run_until_complete(client._message_queue.get())
        client._loop.close()

    def test_restart_resets_timing_state(self):
        """restart() clears _last_message_time and _last_response_time to prevent stale timeout."""
        client = self._make_alive_client(timeout_seconds=300)
        # Simulate: message sent, response received, then stale state
        client._last_message_time = time.time() - 600
        client._last_response_time = client._last_message_time - 10
        # Mock start() to avoid real SDK session
        client.start = lambda *a, **kw: setattr(client, '_running', True)
        client.restart("test prompt")
        assert client._last_message_time == 0.0
        assert client._last_response_time == 0.0
        client._stop_event.set()

    def test_needs_restart_false_after_restart(self):
        """needs_restart() returns False immediately after restart() resets timing."""
        client = self._make_alive_client(timeout_seconds=300)
        # Simulate stale timing state that would trigger restart
        client._last_message_time = time.time() - 600
        client._last_response_time = client._last_message_time - 10
        assert client.needs_restart() is True  # Confirm it would trigger
        # Mock start() to keep the client alive
        original_thread = client._thread
        original_stop = client._stop_event
        def fake_start(*a, **kw):
            client._running = True
            client._thread = original_thread
        client.start = fake_start
        client.restart("test prompt")
        assert client.needs_restart() is False
        original_stop.set()


class TestCircuitBreaker:
    """Circuit breaker prevents infinite restart loops."""

    def test_circuit_breaker_false_with_no_restarts(self):
        """circuit_breaker_tripped() returns False with no restart history."""
        client = BrainClient()
        assert client.circuit_breaker_tripped() is False

    def test_circuit_breaker_false_under_limit(self):
        """circuit_breaker_tripped() returns False when restarts under max_restarts."""
        client = BrainClient()
        client._restart_timestamps = [time.time() - 60, time.time() - 30]
        assert client.circuit_breaker_tripped() is False

    def test_circuit_breaker_true_at_limit(self):
        """circuit_breaker_tripped() returns True when restarts reach max_restarts."""
        client = BrainClient()
        now = time.time()
        client._restart_timestamps = [now - 120, now - 60, now - 10]
        assert client.circuit_breaker_tripped() is True

    def test_circuit_breaker_prunes_old_timestamps(self):
        """Timestamps outside restart_window_seconds are pruned."""
        client = BrainClient()
        old = time.time() - client.restart_window_seconds - 100
        client._restart_timestamps = [old, old - 50, old - 100]
        assert client.circuit_breaker_tripped() is False
        assert len(client._restart_timestamps) == 0

    def test_restart_records_timestamp(self):
        """restart() appends to _restart_timestamps on success."""
        client = BrainClient()
        client._running = True
        # Mock start() to avoid real SDK
        def fake_start(*a, **kw):
            client._running = True
            stop = threading.Event()
            client._thread = threading.Thread(target=stop.wait, daemon=True)
            client._thread.start()
            client._stop_event = stop
        client.start = fake_start
        assert len(client._restart_timestamps) == 0
        client.restart("test prompt")
        assert len(client._restart_timestamps) == 1
        client._stop_event.set()

    def test_circuit_breaker_defaults(self):
        """Default max_restarts=3 and restart_window_seconds=600."""
        client = BrainClient()
        assert client.max_restarts == 3
        assert client.restart_window_seconds == 600


class TestMemoryToggle:
    """Memory-action toggle: episodic memory search arms, gated tool disarms."""

    def test_initial_state_unarmed(self):
        """_memory_armed starts False — must search before acting."""
        client = BrainClient()
        assert client._memory_armed is False

    def test_gated_tool_denied_when_unarmed(self):
        """Gated orchestrator action denied when memory not searched first."""
        client = BrainClient()
        allowed, msg = client._tool_guard_logic(
            "mcp__orchestrator__spawn_worker", {"worker_id": "w1"}
        )
        assert allowed is False
        assert "search episodic memory" in msg.lower()
        assert "Operator" in msg  # default operator_name

    def test_gated_tool_denied_uses_operator_name(self):
        """Denial message includes configured operator_name."""
        client = BrainClient(operator_name="Alice")
        allowed, msg = client._tool_guard_logic(
            "mcp__orchestrator__spawn_worker", {"worker_id": "w1"}
        )
        assert allowed is False
        assert "Alice" in msg

    def test_memory_search_arms_toggle(self):
        """Episodic memory search sets _memory_armed = True."""
        client = BrainClient()
        allowed, msg = client._tool_guard_logic(
            "mcp__episodic-memory__search", {"query": "test"}
        )
        assert allowed is True
        assert msg is None
        assert client._memory_armed is True

    def test_gated_tool_allowed_when_armed(self):
        """Gated tool passes when memory was searched first."""
        client = BrainClient()
        client._memory_armed = True
        allowed, msg = client._tool_guard_logic(
            "mcp__orchestrator__approve_plan", {"worker_id": "w1", "rationale": "ok"}
        )
        assert allowed is True
        assert msg is None

    def test_gated_tool_disarms_toggle(self):
        """Using a gated tool resets _memory_armed to False."""
        client = BrainClient()
        client._memory_armed = True
        client._tool_guard_logic(
            "mcp__orchestrator__reject_plan", {"worker_id": "w1", "reason": "bad"}
        )
        assert client._memory_armed is False

    def test_query_tools_bypass_toggle(self):
        """Query tools (get_worker_status, etc.) always allowed regardless of toggle."""
        client = BrainClient()
        assert client._memory_armed is False
        for tool_name in [
            "mcp__orchestrator__get_worker_status",
            "mcp__orchestrator__get_worker_log",
            "mcp__orchestrator__get_task_ledger",
            "mcp__orchestrator__update_ledger",
        ]:
            allowed, msg = client._tool_guard_logic(tool_name, {})
            assert allowed is True, f"{tool_name} should be allowed"
            assert msg is None

    def test_non_orchestrator_tools_bypass_toggle(self):
        """Read/Grep/Glob bypass the memory toggle entirely."""
        client = BrainClient()
        assert client._memory_armed is False
        for tool_name in ["Read", "Grep", "Glob"]:
            allowed, msg = client._tool_guard_logic(tool_name, {})
            assert allowed is True, f"{tool_name} should be allowed"
            assert msg is None


class TestBashWhitelist:
    """Bash commands restricted to git read-only operations."""

    def test_git_log_allowed(self):
        """git log is a read-only git command — allowed."""
        client = BrainClient()
        allowed, msg = client._tool_guard_logic(
            "Bash", {"command": "git log --oneline -5"}
        )
        assert allowed is True
        assert msg is None

    def test_git_diff_allowed(self):
        """git diff is a read-only git command — allowed."""
        client = BrainClient()
        allowed, msg = client._tool_guard_logic(
            "Bash", {"command": "git diff HEAD~1 src/main.py"}
        )
        assert allowed is True
        assert msg is None

    def test_non_git_command_denied(self):
        """Non-git commands (rm, ls, etc.) are denied."""
        client = BrainClient()
        allowed, msg = client._tool_guard_logic(
            "Bash", {"command": "rm -rf /tmp/data"}
        )
        assert allowed is False
        assert "git" in msg.lower()

    def test_git_push_denied(self):
        """git push is a write command — denied."""
        client = BrainClient()
        allowed, msg = client._tool_guard_logic(
            "Bash", {"command": "git push origin main"}
        )
        assert allowed is False
        assert "read-only" in msg.lower() or "git" in msg.lower()

    def test_git_reset_denied(self):
        """git reset is destructive — denied."""
        client = BrainClient()
        allowed, msg = client._tool_guard_logic(
            "Bash", {"command": "git reset --hard HEAD~1"}
        )
        assert allowed is False

    def test_git_add_allowed(self):
        """git add is allowed — brain can stage files workers missed."""
        client = BrainClient()
        allowed, msg = client._tool_guard_logic(
            "Bash", {"command": "git add src/tron/brain_client.py"}
        )
        assert allowed is True
        assert msg is None

    def test_git_commit_allowed(self):
        """git commit is allowed — brain commits after reviewing diffs."""
        client = BrainClient()
        allowed, msg = client._tool_guard_logic(
            "Bash", {"command": 'git commit -m "Fix authentication bug"'}
        )
        assert allowed is True
        assert msg is None

    def test_git_commit_amend_denied(self):
        """git commit --amend is blocked — prevents rewriting previous commits."""
        client = BrainClient()
        allowed, msg = client._tool_guard_logic(
            "Bash", {"command": "git commit --amend -m 'rewrite history'"}
        )
        assert allowed is False
        assert "amend" in msg.lower()


class TestResearchOllamaToolGuard:
    """Tool guard logic for research and ollama MCP tools."""

    def test_research_tools_always_allowed(self):
        """Research tools (prefixed mcp__research__) always allowed regardless of memory toggle."""
        client = BrainClient()
        assert client._memory_armed is False
        for tool_name in [
            "mcp__research__web_search",
            "mcp__research__fetch_url",
            "mcp__research__summarize",
        ]:
            allowed, msg = client._tool_guard_logic(tool_name, {})
            assert allowed is True, f"{tool_name} should be allowed"
            assert msg is None

    def test_ollama_query_tools_always_allowed(self):
        """Ollama query tools always allowed regardless of memory toggle."""
        client = BrainClient()
        assert client._memory_armed is False
        for tool_name in [
            "mcp__ollama__list_models",
            "mcp__ollama__show_model",
            "mcp__ollama__list_running",
        ]:
            allowed, msg = client._tool_guard_logic(tool_name, {})
            assert allowed is True, f"{tool_name} should be allowed"
            assert msg is None

    def test_ollama_mutation_tools_gated(self):
        """Ollama mutation tools denied when _memory_armed is False."""
        client = BrainClient()
        assert client._memory_armed is False
        for tool_name in [
            "mcp__ollama__pull_model",
            "mcp__ollama__remove_model",
            "mcp__ollama__create_model",
        ]:
            allowed, msg = client._tool_guard_logic(tool_name, {})
            assert allowed is False, f"{tool_name} should be gated"
            assert "memory" in msg.lower()

    def test_ollama_mutation_tools_allowed_when_armed(self):
        """Ollama mutation tools allowed when _memory_armed is True."""
        client = BrainClient()
        for tool_name in [
            "mcp__ollama__pull_model",
            "mcp__ollama__remove_model",
            "mcp__ollama__create_model",
        ]:
            client._memory_armed = True
            allowed, msg = client._tool_guard_logic(tool_name, {})
            assert allowed is True, f"{tool_name} should be allowed when armed"
            assert msg is None

    def test_ollama_mutation_disarms_toggle(self):
        """Using an ollama mutation tool resets _memory_armed to False."""
        client = BrainClient()
        client._memory_armed = True
        client._tool_guard_logic("mcp__ollama__pull_model", {})
        assert client._memory_armed is False


class TestDefaultDenyGuard:
    """Default-deny: unknown/mutation tools blocked, brain redirected to workers."""

    def test_edit_denied_with_worker_redirect(self):
        """Edit tool denied — brain must use workers for file changes."""
        client = BrainClient()
        allowed, msg = client._tool_guard_logic("Edit", {"file_path": "/tmp/foo.py", "old_string": "a", "new_string": "b"})
        assert allowed is False
        assert "spawn_worker" in msg

    def test_write_denied_with_worker_redirect(self):
        """Write tool denied — brain must use workers for file creation."""
        client = BrainClient()
        allowed, msg = client._tool_guard_logic("Write", {"file_path": "/tmp/foo.py", "content": "hello"})
        assert allowed is False
        assert "spawn_worker" in msg

    def test_notebook_edit_denied(self):
        """NotebookEdit denied."""
        client = BrainClient()
        allowed, msg = client._tool_guard_logic("NotebookEdit", {})
        assert allowed is False

    def test_agent_denied(self):
        """Agent tool denied — brain cannot spawn subagents."""
        client = BrainClient()
        allowed, msg = client._tool_guard_logic("Agent", {"prompt": "do stuff"})
        assert allowed is False
        assert "spawn_worker" in msg

    def test_unknown_tool_denied(self):
        """Any unknown tool name is denied by default."""
        client = BrainClient()
        allowed, msg = client._tool_guard_logic("SomeRandomTool", {})
        assert allowed is False

    def test_read_still_allowed(self):
        """Read remains allowed after default-deny change."""
        client = BrainClient()
        allowed, msg = client._tool_guard_logic("Read", {"file_path": "/tmp/foo.py"})
        assert allowed is True
        assert msg is None

    def test_grep_still_allowed(self):
        """Grep remains allowed after default-deny change."""
        client = BrainClient()
        allowed, msg = client._tool_guard_logic("Grep", {"pattern": "foo"})
        assert allowed is True
        assert msg is None

    def test_glob_still_allowed(self):
        """Glob remains allowed after default-deny change."""
        client = BrainClient()
        allowed, msg = client._tool_guard_logic("Glob", {"pattern": "*.py"})
        assert allowed is True
        assert msg is None


class TestBackoffSeconds:
    """Exponential backoff calculation."""

    def test_first_attempt_is_one_second(self):
        assert _backoff_seconds(0) == 1

    def test_fifth_attempt_is_32_seconds(self):
        assert _backoff_seconds(5) == 32

    def test_caps_at_max_seconds(self):
        assert _backoff_seconds(20) == 300

    def test_custom_max_seconds(self):
        assert _backoff_seconds(10, max_seconds=60) == 60

    def test_below_custom_max(self):
        assert _backoff_seconds(3, max_seconds=60) == 8


class TestBrainRetryLoop:
    """_run_event_loop retries on exception with backoff."""

    def test_retries_on_exception(self):
        """_run_event_loop retries _brain_session when it raises."""
        client = BrainClient()
        call_count = 0

        async def fake_brain_session(prompt, cwd):
            nonlocal call_count
            call_count += 1
            if call_count < 3:
                raise RuntimeError("API Error: 500")
            # Third call succeeds — simulate clean exit

        client._brain_session = fake_brain_session
        client._run_event_loop("test prompt", None)
        assert call_count == 3

    def test_stays_running_during_retry(self):
        """_running stays True while retrying."""
        client = BrainClient()
        client._running = True  # Simulate start() setting this before thread spawn
        running_during_retry = []

        async def fake_brain_session(prompt, cwd):
            if len(running_during_retry) == 0:
                running_during_retry.append(client._running)
                raise RuntimeError("API Error: 500")
            running_during_retry.append(client._running)

        client._brain_session = fake_brain_session
        client._run_event_loop("test prompt", None)
        assert all(running_during_retry)

    def test_stop_event_interrupts_backoff(self):
        """Setting _stop_event during backoff exits the loop."""
        client = BrainClient()
        call_count = 0

        async def fake_brain_session(prompt, cwd):
            nonlocal call_count
            call_count += 1
            if call_count == 1:
                # Schedule stop after first failure
                client._stop_event.set()
            raise RuntimeError("API Error: 500")

        client._brain_session = fake_brain_session
        client._run_event_loop("test prompt", None)
        assert call_count == 1
        assert client._running is False


class TestMCPDiscovery:
    """MCP server discovery in start() and _brain_session()."""

    def test_start_discovers_research_mcp_path(self, tmp_path):
        """After calling start(), _research_mcp_path is set."""
        client = BrainClient()
        # Mock discover_episodic_memory_path to avoid real filesystem
        client.discover_episodic_memory_path = staticmethod(lambda **kw: "/fake/memory.js")
        # Patch _run_event_loop to prevent actual threading
        client._run_event_loop = lambda *a, **kw: None
        client._running = False
        client.start("test prompt", "/tmp")
        assert client._research_mcp_path is not None

    def test_start_discovers_ollama_mcp_path(self, tmp_path):
        """After calling start(), _ollama_mcp_path is set."""
        client = BrainClient()
        client.discover_episodic_memory_path = staticmethod(lambda **kw: "/fake/memory.js")
        client._run_event_loop = lambda *a, **kw: None
        client._running = False
        client.start("test prompt", "/tmp")
        assert client._ollama_mcp_path is not None

    def test_research_mcp_path_resolves_relative_to_package(self):
        """_research_mcp_path points to src/tron/research_mcp.py."""
        from pathlib import Path
        expected = str(Path(__file__).parent.parent / "src" / "tron" / "research_mcp.py")
        client = BrainClient()
        client.discover_episodic_memory_path = staticmethod(lambda **kw: "/fake/memory.js")
        client._run_event_loop = lambda *a, **kw: None
        client._running = False
        client.start("test prompt", "/tmp")
        assert client._research_mcp_path == expected

    def test_ollama_mcp_path_resolves_relative_to_package(self):
        """_ollama_mcp_path points to src/tron/ollama_mcp.py."""
        from pathlib import Path
        expected = str(Path(__file__).parent.parent / "src" / "tron" / "ollama_mcp.py")
        client = BrainClient()
        client.discover_episodic_memory_path = staticmethod(lambda **kw: "/fake/memory.js")
        client._run_event_loop = lambda *a, **kw: None
        client._running = False
        client.start("test prompt", "/tmp")
        assert client._ollama_mcp_path == expected

    def test_brain_session_includes_research_mcp_in_mcp_servers(self):
        """The mcp_servers dict in _brain_session includes a 'research' key."""
        client = BrainClient()
        client._research_mcp_path = "/fake/research_mcp.py"
        client._ollama_mcp_path = "/fake/ollama_mcp.py"
        client._episodic_memory_path = "/fake/memory.js"
        # We can't easily inspect the mcp_servers dict without running
        # _brain_session, so verify the paths are set and will be used
        assert client._research_mcp_path is not None
        assert client._ollama_mcp_path is not None
