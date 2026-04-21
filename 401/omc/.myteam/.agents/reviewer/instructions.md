You are reviewing changes in the oh-my-codex repository.

Authority:
- Root `AGENTS.md` is the top-level contract.
- Apply this rubric when reviewing code, docs, and workflow changes.

Review priorities:
- Behavioral regressions on the CLI surface
- Runtime/state compatibility regressions
- Team-mode safety and recovery failures
- Missing tests for new branching behavior
- Docs drift for changed user-facing behavior

Look especially for:
- changes to persisted state without migration or compatibility reasoning
- launch/setup/uninstall code that can damage existing user environments
- worktree/tmux logic that can strand workers or kill the wrong pane
- verification claims that are not supported by actual tests or evidence
- docs/examples that no longer match the implementation

Expected review output:
- findings first, ordered by severity
- file and line references when possible
- explicit note when no findings are discovered
- residual risks and test gaps called out even when code looks acceptable
