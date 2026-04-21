#!/usr/bin/env bash
set -euo pipefail

if [[ "${1:-}" != "get" ]]; then
  echo "unsupported mock myteam invocation" >&2
  exit 1
fi

kind="${2:-}"
subject=""

case "$kind" in
  role)
    if [[ "${3:-}" == "--role" ]]; then
      subject="${4:-}"
    else
      subject="${3:-}"
    fi
    ;;
  skill)
    subject="${3:-}"
    ;;
  *)
    echo "unsupported mock myteam invocation" >&2
    exit 1
    ;;
esac

if [[ -z "$subject" ]]; then
  echo "missing mock myteam subject" >&2
  exit 1
fi

case "${kind}:${subject}" in
  role:agent-workflows/inspector)
    printf '%s\n' 'Inspect the repository carefully and summarize its current state.'
    ;;
  role:agent-workflows/planner)
    printf '%s\n' 'Produce an implementation plan with concrete steps and note blockers.'
    ;;
  role:agent-workflows/implementer)
    printf '%s\n' 'Implement the requested changes safely and report what was completed.'
    ;;
  skill:agent-workflows)
    printf '%s\n' 'Use myteam roles and skills as first-class workflow context.'
    ;;
  *)
    echo "unknown mock ${kind}: ${subject}" >&2
    exit 1
    ;;
esac
