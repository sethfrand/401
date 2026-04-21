# Spinner Frame Filter Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use robertpowers:executing-plans to implement this plan task-by-task.

**Goal:** Filter Claude Code's terminal spinner frames from worker logs so the brain sees only substantive output.

**Architecture:** Add a compiled regex `_SPINNER_RE` to `tmux_manager.py` and apply it in `_strip_ansi` between ANSI stripping and blank-line collapsing. TDD with one test in `test_tmux_manager.py`.

**Tech Stack:** Python, pytest, regex

---

## Task 1: Add test for spinner line filtering (TDD RED)

**Files:**
- Modify: `tests/test_tmux_manager.py:89` (append after last test in `TestReadLogTailAnsiStripping`)

**Step 1: Add `test_strips_spinner_lines`**

Append after line 88 (end of `test_preserves_clean_text`):

```python
    def test_strips_spinner_lines(self, tmux):
        """Spinner animation frames (e.g. Gallivanting...) are removed from output."""
        log_path = tmux.get_log_path("test-session")
        with open(log_path, "w") as f:
            f.write(
                "\u2736Gallivanting\u2026\n"
                "\u00b7Gallivanting\u2026\n"
                "\u2733Gallivanting\u2026\n"
                "Thinking\u2026\n"
                "  Reasoning\u2026\n"
                "Real output: edited src/main.py\n"
                "\u2722Gallivanting\u2026\n"
                "Task complete. 3 files changed.\n"
            )
        result = tmux.read_log_tail("test-session", lines=20)
        assert "Gallivanting" not in result
        assert "Thinking\u2026" not in result
        assert "Reasoning" not in result
        assert "Real output: edited src/main.py" in result
        assert "Task complete. 3 files changed." in result
```

**Step 2: Run test to verify it fails (RED)**

Run:
```bash
python -m pytest tests/test_tmux_manager.py::TestReadLogTailAnsiStripping::test_strips_spinner_lines -v
```

Expected: FAIL — spinner lines are present in output (current `_strip_ansi` doesn't filter them).

**Step 3: Stage test changes**

Run:
```bash
git add tests/test_tmux_manager.py
```

Expected: Changes staged.

---

## Task 2: Implement spinner filtering in `_strip_ansi` (TDD GREEN)

**Files:**
- Modify: `src/tron/tmux_manager.py:15-22`

**Step 1: Add `_SPINNER_RE` compiled regex after `_ANSI_RE` (line 15)**

After line 15 (`_ANSI_RE = ...`), add:

```python
_SPINNER_RE = re.compile(r'^\s*[^\w\s]{0,3}\w[\w\s]{0,28}\u2026\s*$', re.MULTILINE)
```

**Step 2: Apply `_SPINNER_RE` in `_strip_ansi` between ANSI stripping and blank-line collapsing**

Replace lines 18-22:
```python
def _strip_ansi(text: str) -> str:
    """Remove ANSI escape codes, carriage returns, and collapse blank lines."""
    cleaned = _ANSI_RE.sub('', text)
    cleaned = re.sub(r'\n{3,}', '\n\n', cleaned)
    return cleaned
```

With:
```python
def _strip_ansi(text: str) -> str:
    """Remove ANSI escape codes, spinner frames, carriage returns, and collapse blank lines."""
    cleaned = _ANSI_RE.sub('', text)
    cleaned = _SPINNER_RE.sub('', cleaned)
    cleaned = re.sub(r'\n{3,}', '\n\n', cleaned)
    return cleaned
```

**Step 3: Run the new test to verify it passes (GREEN)**

Run:
```bash
python -m pytest tests/test_tmux_manager.py::TestReadLogTailAnsiStripping::test_strips_spinner_lines -v
```

Expected: PASS

**Step 4: Run all `TestReadLogTailAnsiStripping` tests to check for regressions**

Run:
```bash
python -m pytest tests/test_tmux_manager.py::TestReadLogTailAnsiStripping -v
```

Expected: All pass (strips_ansi_color_codes, strips_carriage_returns, preserves_clean_text, strips_spinner_lines).

**Step 5: Stage implementation changes**

Run:
```bash
git add src/tron/tmux_manager.py
```

Expected: Changes staged.
