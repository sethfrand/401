#!/usr/bin/env bash
set -euo pipefail

if [[ "${1:-}" != "get" || "${2:-}" != "role" || "${3:-}" != "--role" || -z "${4:-}" ]]; then
  echo "unsupported mock myteam invocation" >&2
  exit 1
fi

case "$4" in
  meta_agent)
    printf '%s\n' 'Own end-to-end execution in the local workspace: inspect, change, verify, and report back.'
    ;;
  agent-workflows/workflow-builder)
    printf '%s\n' 'Generate sequential workflow YAML (version: 1) with clear step ids, roles, and handoffs.'
    ;;
  *)
    echo "unknown mock role: $4" >&2
    exit 1
    ;;
esac

