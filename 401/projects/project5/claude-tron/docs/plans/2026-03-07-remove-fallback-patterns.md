# Remove Fallback Patterns Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use robertpowers:executing-plans to implement this plan task-by-task.

**Goal:** Remove all error-swallowing fallback patterns from 3 functions, replacing them with hard crashes per the hard-fail mandate.

**Architecture:** Remove try/except blocks that return fake success data. Replace with RuntimeError raises or exception propagation. Update tests to verify crash behavior.

**Tech Stack:** Python, pytest, slack_sdk

---

## Task 1: Remove fallbacks from search_robert_messages

**Files:**
- Modify: `src/tron/slack_interface.py:64-82`
- Modify: `tests/test_orchestrator_mcp.py:1067-1137`

**Step 1: Update test for missing config to assert RuntimeError**

In `tests/test_orchestrator_mcp.py`, replace `test_search_robert_messages_fallback_without_user_token` to assert `RuntimeError` instead of fallback behavior. Also update the `mock_slack_no_search` fixture to NOT bind the real method (since it will raise).

**Step 2: Run test to verify RED**

```bash
python -m pytest tests/test_orchestrator_mcp.py::TestSearchRobertMessages::test_search_robert_messages_raises_without_user_token -v
```

Expected: FAIL — method still falls back instead of raising.

**Step 3: Update search_robert_messages implementation**

In `src/tron/slack_interface.py`:
- Replace the `if not self._user_client or not self._robert_user_id: return self.get_recent_messages(...)` with `raise RuntimeError(...)`
- Remove the try/except block around `search_messages` — let exceptions propagate
- Update docstring to remove "with fallback"

**Step 4: Run tests to verify GREEN**

```bash
python -m pytest tests/test_orchestrator_mcp.py::TestSearchRobertMessages -v
```

Expected: All 4 tests pass (3 unchanged happy-path tests + 1 updated crash test).

**Step 5: Stage changes**

```bash
git add src/tron/slack_interface.py tests/test_orchestrator_mcp.py
```

---

## Task 2: Remove fallback from get_recent_messages

**Files:**
- Modify: `src/tron/slack_interface.py:49-62`
- Modify: `tests/test_slack_interface.py`

**Step 1: Add test for exception propagation**

In `tests/test_slack_interface.py`, add a test `test_get_recent_messages_raises_on_api_failure` that mocks `conversations_history` to raise an exception and asserts it propagates.

**Step 2: Run test to verify RED**

```bash
python -m pytest tests/test_slack_interface.py::TestSlackBot::test_get_recent_messages_raises_on_api_failure -v
```

Expected: FAIL — method catches exception and returns [].

**Step 3: Remove try/except from get_recent_messages**

In `src/tron/slack_interface.py`, remove the try/except block. Keep the list comprehension that filters and normalizes messages.

**Step 4: Run tests to verify GREEN**

```bash
python -m pytest tests/test_slack_interface.py -v
```

Expected: All tests pass.

**Step 5: Stage changes**

```bash
git add src/tron/slack_interface.py tests/test_slack_interface.py
```

---

## Task 3: Remove fallback from _load_avatar_skill

**Files:**
- Modify: `src/tron/orchestrator_mcp.py:38-52`
- Modify: `tests/test_orchestrator_mcp.py`

**Step 1: Add test for FileNotFoundError propagation**

In `tests/test_orchestrator_mcp.py`, add a `TestLoadAvatarSkill` class with a test that patches the file path to a nonexistent location and asserts `FileNotFoundError` propagates.

**Step 2: Run test to verify RED**

```bash
python -m pytest tests/test_orchestrator_mcp.py::TestLoadAvatarSkill -v
```

Expected: FAIL — function catches FileNotFoundError and returns fallback string.

**Step 3: Remove try/except from _load_avatar_skill**

In `src/tron/orchestrator_mcp.py`, remove the try/except and hardcoded fallback string. Just return `skill_path.read_text()`. Update docstring to remove "fallback" language.

**Step 4: Run tests to verify GREEN**

```bash
python -m pytest tests/test_orchestrator_mcp.py::TestLoadAvatarSkill -v
```

Expected: All tests pass.

**Step 5: Run full test suite**

```bash
python -m pytest tests/test_orchestrator_mcp.py tests/test_slack_interface.py -v
```

Expected: All tests pass.

**Step 6: Stage changes**

```bash
git add src/tron/orchestrator_mcp.py tests/test_orchestrator_mcp.py
```
