#!/usr/bin/env python3

from __future__ import annotations

import argparse
import re
import shlex
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path


class BootstrapError(Exception):
    pass


def _normalized_command_parts(command: str, invocation_dir: Path) -> list[str]:
    parts = shlex.split(command)
    if not parts:
        raise BootstrapError("Command cannot be empty")

    executable = Path(parts[0]).expanduser()
    if "/" in parts[0]:
        if not executable.is_absolute():
            executable = (invocation_dir / executable).resolve()
        parts[0] = str(executable)

    return parts


def _resolve_role_definition(myteam_command: str, role_name: str, invocation_dir: Path) -> str:
    cmd = _normalized_command_parts(myteam_command, invocation_dir)
    cmd.extend(["get", "role", "--role", role_name])
    try:
        result = subprocess.run(
            cmd,
            text=True,
            capture_output=True,
            cwd=invocation_dir,
            check=False,
        )
    except FileNotFoundError as exc:
        raise BootstrapError(f"Could not start myteam command {cmd[0]}: {exc}") from exc

    if result.returncode != 0:
        stderr = result.stderr.strip() or result.stdout.strip() or "unknown error"
        raise BootstrapError(f"Could not resolve role `{role_name}` via myteam: {stderr}")

    role_text = result.stdout.strip()
    if not role_text:
        raise BootstrapError(f"Resolved role `{role_name}` but received empty instructions")
    return role_text


def _slugify(value: str) -> str:
    value = value.strip().lower()
    value = re.sub(r"[^a-z0-9]+", "-", value)
    value = value.strip("-")
    return value or "project"


def _read_brief(args: argparse.Namespace) -> str:
    if args.prompt is not None:
        return args.prompt.strip()
    if args.prompt_file is not None:
        path = Path(args.prompt_file).expanduser().resolve()
        return path.read_text(encoding="utf-8").strip()
    brief = sys.stdin.read().strip()
    return brief


def _build_generation_prompt(role_name: str, role_definition: str, brief: str) -> str:
    return "\n".join(
        [
            "You are generating a Codex workflow YAML file (version: 1).",
            "",
            f"Assume the `{role_name}` role from myteam.",
            "Role instructions:",
            role_definition.rstrip(),
            "",
            "User project brief:",
            brief.rstrip(),
            "",
            "Output requirements:",
            "- Output ONLY valid YAML (no markdown fences, no prose).",
            "- YAML must match the workflow contract used by the runner:",
            "  - top-level keys: version, defaults, steps",
            "  - steps run sequentially",
            "  - each step prompt should be operational and handoff-friendly",
            "- Use only these existing myteam roles in `steps[].role`:",
            "  - meta_agent",
            "  - agent-workflows/workflow-builder",
            "- Include at least these steps (ids exactly):",
            "  - inspect",
            "  - spec",
            "  - plan",
            "  - implement",
            "  - verify",
            "- defaults.sandbox should be `workspace-write` unless the brief requires otherwise.",
            "",
            "Template to follow (fill in prompts):",
            "version: 1",
            "defaults:",
            "  sandbox: workspace-write",
            "steps:",
            "  - id: inspect",
            "    role: meta_agent",
            "    prompt: |",
            "      ...",
            "  - id: spec",
            "    role: meta_agent",
            "    prompt: |",
            "      ...",
            "  - id: plan",
            "    role: agent-workflows/workflow-builder",
            "    prompt: |",
            "      ...",
            "  - id: implement",
            "    role: meta_agent",
            "    prompt: |",
            "      ...",
            "  - id: verify",
            "    role: meta_agent",
            "    prompt: |",
            "      ...",
        ]
    )


def _run_codex_generate_yaml(
    codex_command: str,
    prompt: str,
    invocation_dir: Path,
    model: str | None,
    sandbox: str | None,
    profile: str | None,
) -> str:
    cmd = _normalized_command_parts(codex_command, invocation_dir)
    if cmd[-1] != "exec":
        cmd.append("exec")

    cmd.append("--skip-git-repo-check")
    if model:
        cmd.extend(["--model", model])
    if sandbox:
        cmd.extend(["--sandbox", sandbox])
    if profile:
        cmd.extend(["--profile", profile])
    cmd.append("-")

    try:
        result = subprocess.run(
            cmd,
            input=prompt,
            text=True,
            capture_output=True,
            cwd=invocation_dir,
            check=False,
        )
    except FileNotFoundError as exc:
        raise BootstrapError(f"Could not start codex command {cmd[0]}: {exc}") from exc

    if result.returncode != 0:
        stderr = result.stderr.strip() or result.stdout.strip() or "unknown error"
        raise BootstrapError(f"codex exec failed: {stderr}")

    out = result.stdout.strip()
    if not out:
        raise BootstrapError("codex exec produced empty stdout; expected workflow YAML")
    return out + "\n"


def _run_workflow_runner(
    runner_path: Path,
    workflow_path: Path,
    schema_path: Path,
    invocation_dir: Path,
    codex_command: str,
    myteam_command: str,
    artifacts_dir: str | None,
    interactive: bool,
    review: bool,
) -> int:
    cmd = [sys.executable, str(runner_path), str(workflow_path)]
    if interactive:
        cmd.append("--interactive")
    if review:
        cmd.append("--review")
    cmd.extend(
        [
            "--schema",
            str(schema_path),
            "--codex-command",
            codex_command,
            "--myteam-command",
            myteam_command,
        ]
    )
    if artifacts_dir:
        cmd.extend(["--artifacts-dir", artifacts_dir])
    result = subprocess.run(cmd, cwd=invocation_dir, check=False)
    return int(result.returncode)


def parse_args() -> argparse.Namespace:
    package_root = Path(__file__).resolve().parent.parent
    default_schema = package_root / "schemas" / "step-output.schema.json"
    default_out_dir = package_root / "workflows" / "generated"

    parser = argparse.ArgumentParser(
        prog="scripts/bootstrap.py",
        description="Generate a project workflow YAML using Codex, optionally run it.",
    )
    parser.add_argument("--prompt", help="Project brief/prompt (if omitted, read stdin)")
    parser.add_argument("--prompt-file", help="Path to a file containing the project brief")
    parser.add_argument("--project", help="Project name (used for output filename)")
    parser.add_argument(
        "--out",
        help="Output YAML path (default: workflows/generated/<timestamp>-<project>.yaml)",
    )
    parser.add_argument(
        "--workflow-builder-role",
        default="agent-workflows/workflow-builder",
        help="myteam role used to generate the workflow YAML",
    )
    parser.add_argument("--codex-command", default="codex", help="Command used to invoke Codex")
    parser.add_argument("--myteam-command", default="myteam", help="Command used to invoke myteam")
    parser.add_argument("--model", help="Optional codex model override")
    parser.add_argument(
        "--sandbox",
        default="workspace-write",
        help="Sandbox passed to codex exec during workflow generation",
    )
    parser.add_argument("--profile", help="Optional codex profile override")
    parser.add_argument(
        "--schema",
        default=str(default_schema),
        help="Schema path passed to the workflow runner (default: packaged schema)",
    )
    parser.add_argument(
        "--artifacts-dir",
        help="Artifacts directory for the workflow runner (defaults to ./.codex-workflow in the invocation dir)",
    )
    parser.add_argument(
        "--run",
        action="store_true",
        help="After generating the workflow YAML, execute it with scripts/run_workflow.py",
    )
    parser.add_argument(
        "--interactive",
        action="store_true",
        help="When used with --run, execute workflow steps attached to the terminal.",
    )
    parser.add_argument(
        "--review",
        action="store_true",
        help="When used with --run, guide you step-by-step (preview/edit/skip/abort, then pause after each step).",
    )
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    invocation_dir = Path.cwd()
    package_root = Path(__file__).resolve().parent.parent
    runner_path = package_root / "scripts" / "run_workflow.py"

    brief = _read_brief(args)
    if not brief:
        raise BootstrapError("Missing project brief. Pass --prompt, --prompt-file, or stdin.")

    role_def = _resolve_role_definition(args.myteam_command, args.workflow_builder_role, invocation_dir)
    prompt = _build_generation_prompt(args.workflow_builder_role, role_def, brief)

    project = args.project or brief.splitlines()[0][:60]
    slug = _slugify(project)
    timestamp = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H-%M-%SZ")

    default_out_dir = package_root / "workflows" / "generated"
    default_out_dir.mkdir(parents=True, exist_ok=True)
    out_path = (
        Path(args.out).expanduser().resolve()
        if args.out
        else (default_out_dir / f"{timestamp}-{slug}.yaml")
    )

    yaml_text = _run_codex_generate_yaml(
        codex_command=args.codex_command,
        prompt=prompt,
        invocation_dir=invocation_dir,
        model=args.model,
        sandbox=args.sandbox,
        profile=args.profile,
    )
    out_path.write_text(yaml_text, encoding="utf-8")
    print(f"Wrote workflow: {out_path}")

    if not args.run:
        return 0

    schema_path = Path(args.schema).expanduser().resolve()
    return _run_workflow_runner(
        runner_path=runner_path,
        workflow_path=out_path,
        schema_path=schema_path,
        invocation_dir=invocation_dir,
        codex_command=args.codex_command,
        myteam_command=args.myteam_command,
        artifacts_dir=args.artifacts_dir,
        interactive=bool(args.interactive),
        review=bool(args.review),
    )


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except BootstrapError as exc:
        print(f"Bootstrap error: {exc}", file=sys.stderr)
        raise SystemExit(1)
