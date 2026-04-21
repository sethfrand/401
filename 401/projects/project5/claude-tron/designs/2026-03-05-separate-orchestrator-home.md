# Design: Separate Orchestrator Home from Repo Working Directory

## Problem

The brain (orchestrator) runs with `cwd` set to the claude-tron repo root. Both the brain and workers spawned in this repo read `CLAUDE.md` from the same location. The current CLAUDE.md contains orchestrator-specific directives (Avatar Mandate, Worker Interaction Protocol, etc.) that confuse workers into thinking they are the orchestrator.

## Solution

1. Create `~/.tron/brain/` as the orchestrator's home directory with its own CLAUDE.md
2. Rewrite repo root `CLAUDE.md` with worker-appropriate project guide
3. Refactor `main.py` to decouple `brain_cwd` from `prompt_path` — prompt loads from repo root, brain runs from `~/.tron/brain`
4. Add defaults to `config.py` for `brain_cwd` and `brain_prompt_path`

## Files Changed

- **Create**: `~/.tron/brain/CLAUDE.md` — orchestrator robertpowers integration guide
- **Modify**: `CLAUDE.md` — full rewrite with worker development guide (no orchestrator content)
- **Modify**: `src/tron/main.py` — separate prompt_path from brain_cwd (3 locations + config.py defaults)
- **Modify**: `src/tron/config.py` — add brain_cwd and brain_prompt_path to DEFAULTS

## Architecture

```
~/.tron/brain/
└── CLAUDE.md           ← Orchestrator reads this (robertpowers integration guide)

claude-tron/
├── CLAUDE.md           ← Workers read this (project development guide)
└── src/tron/
    ├── main.py         ← brain_cwd=~/.tron/brain, prompt_path=repo/src/brain/system_prompt.md
    └── config.py       ← new DEFAULTS entries
```

## main.py Change Pattern

### check_brain() (line 210)

Before:
```python
brain_cwd = self.config.get("brain_cwd", os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
prompt_path = os.path.join(brain_cwd, "src", "brain", "system_prompt.md")
```

After:
```python
repo_root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
brain_cwd = self.config.get("brain_cwd", os.path.expanduser("~/.tron/brain"))
prompt_path = self.config.get("brain_prompt_path", os.path.join(repo_root, "src", "brain", "system_prompt.md"))
os.makedirs(brain_cwd, exist_ok=True)
```

### main() — ensure_brain_trusted call (line 400)

Before:
```python
brain_cwd = config.get("brain_cwd", os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
ensure_brain_trusted(brain_cwd)
```

After:
```python
repo_root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
brain_cwd = config.get("brain_cwd", os.path.expanduser("~/.tron/brain"))
os.makedirs(brain_cwd, exist_ok=True)
ensure_brain_trusted(brain_cwd)
prompt_path = config.get("brain_prompt_path", os.path.join(repo_root, "src", "brain", "system_prompt.md"))
```

### main() — brain.start call (line 426)

Before:
```python
brain_cwd = config.get("brain_cwd", os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
prompt_path = os.path.join(brain_cwd, "src", "brain", "system_prompt.md")
```

After: use variables already set from the ensure_brain_trusted block above (no re-derivation needed since both blocks are in the same function scope).

## Not Changed

- `src/brain/system_prompt.md`
- Any test files (no tests reference brain_cwd)
