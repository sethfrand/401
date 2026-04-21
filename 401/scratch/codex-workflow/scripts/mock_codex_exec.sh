#!/usr/bin/env bash
set -euo pipefail

# This mock supports two modes:
# 1) Runner mode: called with `-o <file>` and writes step-result JSON to that file.
# 2) Bootstrap generation mode: called without `-o` and prints workflow YAML to stdout.

output_file=""
prompt_arg=""
orig_last_arg="${@: -1}"

while [[ $# -gt 0 ]]; do
  case "$1" in
    -o|--output-last-message)
      output_file="$2"
      shift 2
      ;;
    *)
      shift
      ;;
  esac
done

# In interactive mode, the runner passes the prompt as the last CLI argument so stdin can
# remain attached to the terminal. Avoid blocking on `cat` when stdin is a TTY.
if [[ "${orig_last_arg}" != "-" && "${orig_last_arg}" != "exec" ]]; then
  prompt_arg="${orig_last_arg}"
fi

prompt=""
if [[ -n "${prompt_arg}" ]]; then
  prompt="${prompt_arg}"
elif [[ ! -t 0 ]]; then
  prompt="$(cat)"
fi

if [[ -z "${output_file}" ]]; then
  cat <<'YAML'
version: 1
defaults:
  sandbox: workspace-write
steps:
  - id: inspect
    role: meta_agent
    prompt: |
      Inspect the repository and summarize the current structure and any existing build tooling.

  - id: spec
    role: meta_agent
    prompt: |
      Convert the project brief into SPEC.md with goals, non-goals, and a definition of done.

  - id: plan
    role: agent-workflows/workflow-builder
    prompt: |
      Produce a concrete implementation plan based on SPEC.md with staged checkpoints.

  - id: implement
    role: meta_agent
    prompt: |
      Implement the project per SPEC.md and the plan. Run the project's checks/tests.

  - id: verify
    role: meta_agent
    prompt: |
      Re-run verification commands and summarize results and remaining gaps.
YAML
  exit 0
fi

if [[ "${prompt}" == *"workflow step \`implement\`"* ]]; then
  cat > "${output_file}" <<'JSON'
{"status":"fail","handoff_summary":"Mock implementation blocked to demonstrate early-stop behavior."}
JSON
else
  cat > "${output_file}" <<'JSON'
{"status":"ok","handoff_summary":"Mock step completed successfully and prepared context for the next step."}
JSON
fi

printf 'mock stdout\n'
