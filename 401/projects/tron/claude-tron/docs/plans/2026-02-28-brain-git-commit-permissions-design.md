# Brain Git Commit Permissions Design

> **Created:** 2026-02-28
> **Status:** Design Complete

## Summary

Expand the brain's Bash git whitelist to include `git add` and `git commit`, enabling the brain to stage files workers may have missed and commit after reviewing diffs. Block `git commit --amend` to prevent accidental rewriting of previous commits. This completes the orchestrator workflow: workers implement, brain reviews diffs and commits.

## Architecture

The existing `GIT_READ_COMMANDS` set in `BrainClient` is renamed to `GIT_ALLOWED_COMMANDS` (since it now contains write operations). Two new subcommands are added: `"add"` and `"commit"`. A specific guard blocks `--amend` on commit commands.

The change is minimal — 3 lines in the constant definition, ~5 lines of amend guard logic, and documentation updates.

## Components

### BrainClient (`src/tron/brain_client.py`)

1. **Rename constant:** `GIT_READ_COMMANDS` → `GIT_ALLOWED_COMMANDS`
2. **Update comment:** "read-only operations" → "allowed git operations"
3. **Add entries:** `"add"` and `"commit"` to the set
4. **Add amend guard:** In `_tool_guard_logic`, after the subcommand check passes for `"commit"`, check if `"--amend"` appears in the command. If so, deny with a specific message.
5. **Update denial message:** Reference `GIT_ALLOWED_COMMANDS` instead of "read-only"

### System Prompt (`src/brain/system_prompt.md`)

Update section 3 (Bash restricted):
- Add `git add` and `git commit` to the allowed list
- Note that `git commit --amend` is blocked
- Keep existing denied commands list

### Tests (`tests/test_brain_client.py`)

3 new tests in `TestBashWhitelist`:
- `test_git_add_allowed` — `git add src/file.py` → allowed
- `test_git_commit_allowed` — `git commit -m "message"` → allowed
- `test_git_commit_amend_denied` — `git commit --amend` → denied

Update 2 existing tests if denial messages change (the error string references the command set).

## Data Flow

No new data flow. The change only modifies the whitelist check in `_tool_guard_logic`.

## Error Handling

- `git commit --amend` → denied with: "git commit --amend is not allowed. Create new commits only."
- Non-whitelisted git subcommands → denied with existing message referencing allowed set

## Testing Strategy

TDD: Write 3 new tests first (RED), implement changes (GREEN), run full suite for regressions.

## Implementation Notes

- The `GIT_READ_COMMANDS` name appears in `brain_client.py` (constant + reference in `_tool_guard_logic`) and in `test_brain_client.py` (no direct reference — tests call `_tool_guard_logic`). Only the source file needs the rename.
- CLAUDE.md does not enumerate individual git commands — it references the behavior ("read-only git commands"). Update to say "allowed git commands" to match.
