# Slash commands

For an overview of Codex CLI slash commands, see [this documentation](https://developers.openai.com/codex/cli/slash-commands).

## Hooks

- `/hooks` lists discovered hook files from:
  - project: `./.codex/hooks`
  - user: `~/.codex/hooks`
- `/hooks add <event> <name> -- <command...>` creates a hook JSON file in `./.codex/hooks`.
  - Supported events: `startup`, `pre_tool_use`, `post_tool_use`, `after_agent`
