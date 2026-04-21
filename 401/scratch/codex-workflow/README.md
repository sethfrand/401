# codex-workflow

This directory is a workflow package derived from the `agent_workflows/` template.

It supports the pragmatic sequence you described:

1. A user proposes a project (a brief/prompt).
2. Codex (acting with the `agent-workflows/workflow-builder` role instructions) generates a project-specific workflow YAML.
3. A fresh, non-interactive run executes that YAML step-by-step via `codex exec`, carrying a `handoff_summary` forward.

## Contract

Workflows are `version: 1` YAML with sequential `steps`.

Each step is executed via `codex exec` and must write a final JSON message matching:

```json
{"status":"ok|fail","handoff_summary":"..."}
```

If any step returns `status: "fail"`, the run stops early with a non-zero exit code.

## Layout

- `scripts/run_workflow.py`: workflow runner
- `scripts/bootstrap.py`: generates a workflow YAML using `codex exec`, optionally runs it
- `scripts/mock_codex_exec.sh`: local shim for verifying runner + bootstrap without live Codex
- `scripts/mock_myteam.sh`: local shim for verifying role resolution without live myteam
- `schemas/step-output.schema.json`: step output schema passed to `codex exec`
- `workflows/examples/`: example workflows
- `workflows/generated/`: bootstrap output goes here by default

## Quickstart (Mocked)

Run the example workflow with mocks (from repo root):

```bash
python3 codex-workflow/scripts/run_workflow.py \
  codex-workflow/workflows/examples/project-template.yaml \
  --codex-command ./codex-workflow/scripts/mock_codex_exec.sh \
  --myteam-command ./codex-workflow/scripts/mock_myteam.sh
```

Run the example workflow in interactive mode (still mocked). This attaches each step to your terminal, so you can see
output as it streams. In interactive mode, stdout/stderr are not captured to artifact files:

```bash
python3 codex-workflow/scripts/run_workflow.py \
  codex-workflow/workflows/examples/project-template.yaml \
  --codex-command ./codex-workflow/scripts/mock_codex_exec.sh \
  --myteam-command ./codex-workflow/scripts/mock_myteam.sh \
  --interactive
```

Run the example workflow in guided review mode (mocked). This lets you preview the fully constructed prompt before each
step, edit the step instructions, skip steps, or abort. After each step it pauses to show the handoff summary before
continuing:

```bash
python3 codex-workflow/scripts/run_workflow.py \
  codex-workflow/workflows/examples/project-template.yaml \
  --codex-command ./codex-workflow/scripts/mock_codex_exec.sh \
  --myteam-command ./codex-workflow/scripts/mock_myteam.sh \
  --review
```

Combine `--review` with `--interactive` to both control the workflow and interact with `codex exec` live during each
step:

```bash
python3 codex-workflow/scripts/run_workflow.py \
  codex-workflow/workflows/examples/project-template.yaml \
  --codex-command ./codex-workflow/scripts/mock_codex_exec.sh \
  --myteam-command ./codex-workflow/scripts/mock_myteam.sh \
  --review \
  --interactive
```

Generate a workflow YAML with the bootstrapper (mocked codex + mocked myteam):

```bash
python3 codex-workflow/scripts/bootstrap.py \
  --prompt "Build a tiny CLI that prints hello and has a test." \
  --codex-command ./codex-workflow/scripts/mock_codex_exec.sh \
  --myteam-command ./codex-workflow/scripts/mock_myteam.sh
```

Generate and then execute immediately (still mocked):

```bash
python3 codex-workflow/scripts/bootstrap.py \
  --prompt "Build a tiny CLI that prints hello and has a test." \
  --codex-command ./codex-workflow/scripts/mock_codex_exec.sh \
  --myteam-command ./codex-workflow/scripts/mock_myteam.sh \
  --run
```

Generate and run in interactive mode (still mocked):

```bash
python3 codex-workflow/scripts/bootstrap.py \
  --prompt "Build a tiny CLI that prints hello and has a test." \
  --codex-command ./codex-workflow/scripts/mock_codex_exec.sh \
  --myteam-command ./codex-workflow/scripts/mock_myteam.sh \
  --run \
  --interactive
```

Generate and run in guided review mode (still mocked):

```bash
python3 codex-workflow/scripts/bootstrap.py \
  --prompt "Build a tiny CLI that prints hello and has a test." \
  --codex-command ./codex-workflow/scripts/mock_codex_exec.sh \
  --myteam-command ./codex-workflow/scripts/mock_myteam.sh \
  --run \
  --review
```

Generate, run, and interact with each step live:

```bash
python3 codex-workflow/scripts/bootstrap.py \
  --prompt "Build a tiny CLI that prints hello and has a test." \
  --run \
  --review \
  --interactive
```

## Real Usage

1. Ensure `codex` is available and authenticated (`codex login`).
2. Generate a workflow YAML:

```bash
python3 codex-workflow/scripts/bootstrap.py \
  --prompt-file /path/to/project-brief.txt
```

This writes a file under `codex-workflow/workflows/generated/`.

3. Execute the generated workflow:

```bash
python3 codex-workflow/scripts/run_workflow.py \
  codex-workflow/workflows/generated/<timestamp>-<project>.yaml
```

To watch and interact with each `codex exec` step live (for example, when Codex prompts for approvals), add
`--interactive`:

```bash
python3 codex-workflow/scripts/run_workflow.py \
  codex-workflow/workflows/generated/<timestamp>-<project>.yaml \
  --interactive
```

To control the workflow step-by-step (preview/edit/skip/abort plus pause after each step), add `--review`:

```bash
python3 codex-workflow/scripts/run_workflow.py \
  codex-workflow/workflows/generated/<timestamp>-<project>.yaml \
  --review
```

Recommended for true interaction with agents: combine `--review` and `--interactive`.

Notes:
- The runner executes each step in the directory where you launch it (your current working directory).
- Role instructions are resolved via `myteam get role --role <name>` when `steps[].role` is set.

## Implementation Notes / Limitations

- `scripts/run_workflow.py` does not require PyYAML. If PyYAML is installed, it will use it; otherwise it uses a small YAML subset parser.
- The YAML subset parser is intentionally limited. Keep workflows in the same style as `workflows/examples/project-template.yaml` (especially `prompt: |` block scalars and consistent indentation).
- Live `codex exec` runs may require network access and valid credentials. Use the mock scripts for local verification when the live API is unavailable.
- In `--interactive` mode, stdout/stderr are streamed to the terminal and not captured into `stdout.txt` / `stderr.txt` artifacts (those files contain a short marker message instead).
