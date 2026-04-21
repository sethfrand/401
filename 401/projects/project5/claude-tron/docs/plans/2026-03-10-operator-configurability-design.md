# Operator Configurability Design

> **Created:** 2026-03-10
> **Status:** Design Complete

## Summary

Replace all 39 hardcoded "Robert" references across 8 files with a configurable `OPERATOR_NAME` env var, and add a 5-point `AUTONOMY_LEVEL` scale that controls how independently the brain acts. Both values flow through `config.py` and are injected into brain prompts via template substitution at load time. Python source files use `config["operator_name"]` at runtime.

## Architecture

Two new env vars (`OPERATOR_NAME`, `AUTONOMY_LEVEL`) are added to `.env.example` and loaded via `ENV_DIRECT` in `config.py` with sensible defaults (`"Operator"` and `"3"`).

Brain prompt `.md` files use `{OPERATOR_NAME}` and `{AUTONOMY_LEVEL}` placeholders. In `main.py` at prompt load time (~line 640-644), all prompt strings go through `str.replace("{OPERATOR_NAME}", ...)` and `str.replace("{AUTONOMY_LEVEL}", ...)` before being passed to the Claude Agent SDK.

Python source files (`main.py`, `brain_client.py`, `slack_interface.py`, `orchestrator_mcp.py`) replace hardcoded "Robert" strings with `config["operator_name"]` lookups at runtime.

`SLACK_ROBERT_USER_ID` is renamed to `SLACK_OPERATOR_USER_ID` in `config.py` with a fallback that checks the old name for backward compatibility.

## Autonomy Scale

The `AUTONOMY_LEVEL` env var accepts values 1-5:

| Level | Name | Brain Behavior |
|-------|------|---------------|
| 1 | ALWAYS ASK | Ask operator confirmation before every action, even obvious ones. Never proceed without explicit approval. |
| 2 | ASK MOST | Ask for confirmation on all non-trivial decisions. Only skip confirmation for mechanical steps within an already-approved plan. |
| 3 | BALANCED (default) | Ask for confirmation on strategic decisions (new objectives, plan approval, rejections). Proceed autonomously on tactical execution within approved plans. |
| 4 | MOSTLY AUTONOMOUS | Only ask confirmation when the action is irreversible or high-risk (e.g., deleting work, rejecting a plan outright). Proceed on everything else. |
| 5 | FULL AUTONOMY | Never wait for operator on obvious implied tasks. Proceed with best judgment on all decisions. Only escalate when genuinely blocked or when the situation is ambiguous with no clear best option. |

The scale is injected into the brain's `system_prompt.md` as a behavioral directive block. The brain interprets and acts on it — no daemon-side logic changes are needed.

## Components

| File | Change |
|------|--------|
| `src/tron/config.py` | Add `OPERATOR_NAME`, `AUTONOMY_LEVEL` to `ENV_DIRECT`. Rename `SLACK_ROBERT_USER_ID` → `SLACK_OPERATOR_USER_ID` with fallback. Add defaults: `operator_name: "Operator"`, `autonomy_level: "3"`. |
| `src/tron/main.py` | Template substitution on all brain prompt strings before passing to SDK. Replace 1 hardcoded "Robert" with `config["operator_name"]`. |
| `src/tron/brain_client.py` | Replace 1 "Robert" reference with config lookup. |
| `src/tron/slack_interface.py` | Rename `search_robert_messages` → `search_operator_messages`, use config for user ID. |
| `src/tron/orchestrator_mcp.py` | Replace 5 "Robert" references with config lookups. |
| `src/brain/system_prompt.md` | Replace 10 "Robert" → `{OPERATOR_NAME}`. Add autonomy directive block with `{AUTONOMY_LEVEL}`. |
| `src/brain/orchestrator_claude.md` | Replace 18 "Robert" → `{OPERATOR_NAME}`. |
| `src/brain/avatar_skill.md` | Replace 2 "Robert" → `{OPERATOR_NAME}`. |
| `src/brain/grader_claude.md` | Replace 1 "Robert" → `{OPERATOR_NAME}`. |
| `.env.example` | Add `OPERATOR_NAME` and `AUTONOMY_LEVEL` with comments. |
| `README.md` | Add configuration section explaining both variables. |

## Data Flow

1. User sets `OPERATOR_NAME=Robert` and `AUTONOMY_LEVEL=5` in `.env`
2. `config.py` loads these via `ENV_DIRECT` into `config["operator_name"]` and `config["autonomy_level"]`
3. `main.py` loads brain prompt `.md` files as strings
4. `main.py` calls `.replace("{OPERATOR_NAME}", config["operator_name"]).replace("{AUTONOMY_LEVEL}", config["autonomy_level"])` on each prompt string
5. Substituted prompts are passed to the Claude Agent SDK via `brain.start()`
6. Python source files reference `config["operator_name"]` directly for runtime string formatting (e.g., directive confirmation messages, grader prompts)

## Error Handling

- If `OPERATOR_NAME` is unset, defaults to `"Operator"` — system still works, just uses generic name
- If `AUTONOMY_LEVEL` is unset, defaults to `"3"` (balanced)
- If `AUTONOMY_LEVEL` is outside 1-5, no validation needed — the brain prompt describes all 5 levels and the brain will use the closest match or default behavior
- If `SLACK_OPERATOR_USER_ID` is unset, fall back to `SLACK_ROBERT_USER_ID` for backward compatibility

## Testing Strategy

**Tests needed (executable code changes):**
- `config.py`: Test `OPERATOR_NAME` and `AUTONOMY_LEVEL` load from env, defaults apply when unset, `SLACK_OPERATOR_USER_ID` fallback from old name works
- `main.py`: Test template substitution replaces `{OPERATOR_NAME}` and `{AUTONOMY_LEVEL}` in prompt strings before passing to brain
- `slack_interface.py`: Test renamed `search_operator_messages` method works
- `orchestrator_mcp.py`: Test operator name appears in grader prompts instead of hardcoded "Robert"

**No tests needed:**
- Brain prompt `.md` files — pure text replacement, no executable code

## Implementation Notes

- All brain prompt `.md` files are loaded at a single location in `main.py` (~line 640-644). Template substitution happens there, making it a single point of change for the substitution logic.
- The user's `.env` should be updated to `OPERATOR_NAME=Robert` and `AUTONOMY_LEVEL=5`.
- `.env.example` gets both variables with comments explaining the scale.
- README gets a new "Configuration" subsection under Installation explaining both variables.
- `search_robert_messages` → `search_operator_messages` is a rename — all callers must be updated.
