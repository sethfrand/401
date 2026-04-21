#!/usr/bin/env python3

from __future__ import annotations

import argparse
import json
import shlex
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path

try:
    import yaml
except ModuleNotFoundError as exc:
    print(
        "Missing dependency: PyYAML is required to read workflow files. "
        "Install it with `python3 -m pip install pyyaml`.",
        file=sys.stderr,
    )
    raise SystemExit(1) from exc


STEP_RESULT_KEYS = {"status", "handoff_summary"}
SUPPORTED_DEFAULT_FIELDS = {"model", "sandbox", "profile", "skills"}
SUPPORTED_STEP_FIELDS = {"id", "role", "skills", "prompt", "model", "sandbox", "profile"}
SCRIPT_DIR = Path(__file__).resolve().parent
REPO_ROOT = SCRIPT_DIR.parent


class WorkflowError(Exception):
    pass


class WorkflowRunner:
    def __init__(
        self,
        workflow_path: str,
        schema_path: str,
        codex_command: str,
        myteam_command: str,
        artifacts_dir: str | None,
    ) -> None:
        self.invocation_dir = Path.cwd()
        self.workflow_path = Path(workflow_path).expanduser().resolve()
        self.schema_path = self._resolve_input_path(schema_path)
        self.codex_command = codex_command
        self.myteam_command = myteam_command
        self.artifacts_root = self._resolve_artifacts_root(artifacts_dir)
        self.run_dir = self._build_run_dir()
        self.role_cache: dict[str, str] = {}
        self.skill_cache: dict[str, str] = {}

    def run(self) -> int:
        workflow = self._load_workflow()
        self._validate_workflow(workflow)
        handoff_summary: str | None = None

        print(f"Run directory: {self.run_dir}")

        for index, step in enumerate(workflow["steps"], start=1):
            step_result = self._run_step(
                step=step,
                defaults=workflow.get("defaults", {}),
                previous_handoff=handoff_summary,
                step_number=index,
            )
            handoff_summary = step_result["handoff_summary"]

            if step_result["status"] == "fail":
                print(f"Workflow halted on step {step['id']}: {handoff_summary}")
                return 1

        print("Workflow completed successfully.")
        return 0

    def _load_workflow(self) -> dict:
        try:
            with self.workflow_path.open("r", encoding="utf-8") as handle:
                return yaml.safe_load(handle) or {}
        except FileNotFoundError as exc:
            raise WorkflowError(f"Workflow file not found: {self.workflow_path}") from exc
        except yaml.YAMLError as exc:
            raise WorkflowError(f"Invalid YAML in {self.workflow_path}: {exc}") from exc

    def _validate_workflow(self, workflow: dict) -> None:
        if not isinstance(workflow, dict):
            raise WorkflowError("Workflow must be a mapping")
        if workflow.get("version") != 1:
            raise WorkflowError("Workflow version must be 1")

        defaults = workflow.get("defaults")
        if defaults is not None and not isinstance(defaults, dict):
            raise WorkflowError("`defaults` must be a mapping")
        if isinstance(defaults, dict):
            extra_defaults = defaults.keys() - SUPPORTED_DEFAULT_FIELDS
            if extra_defaults:
                keys = ", ".join(sorted(extra_defaults))
                raise WorkflowError(f"Unsupported default fields: {keys}")
            self._validate_skills(defaults.get("skills"), "defaults")

        steps = workflow.get("steps")
        if not isinstance(steps, list) or not steps:
            raise WorkflowError("`steps` must be a non-empty array")

        ids: set[str] = set()
        for step in steps:
            if not isinstance(step, dict):
                raise WorkflowError("Each step must be a mapping")

            extra_fields = step.keys() - SUPPORTED_STEP_FIELDS
            if extra_fields:
                keys = ", ".join(sorted(extra_fields))
                raise WorkflowError(f"Unsupported step fields: {keys}")

            step_id = step.get("id")
            prompt = step.get("prompt")
            role = step.get("role")

            if not isinstance(step_id, str) or not step_id:
                raise WorkflowError("Each step requires a non-empty `id`")
            if step_id in ids:
                raise WorkflowError(f"Duplicate step id: {step_id}")
            if not isinstance(prompt, str) or not prompt.strip():
                raise WorkflowError(f"Step {step_id} requires a non-empty `prompt`")
            if role is not None and (not isinstance(role, str) or not role.strip()):
                raise WorkflowError(f"Step {step_id} role must be a non-empty string")

            self._validate_skills(step.get("skills"), f"step {step_id}")
            ids.add(step_id)

        if not self.schema_path.is_file():
            raise WorkflowError(f"Schema file not found: {self.schema_path}")

    def _validate_skills(self, skills: object, scope: str) -> None:
        if skills is None:
            return
        if not isinstance(skills, list) or not skills:
            raise WorkflowError(f"{scope} skills must be a non-empty list of strings")
        for skill in skills:
            if not isinstance(skill, str) or not skill.strip():
                raise WorkflowError(f"{scope} skills must contain only non-empty strings")

    def _run_step(
        self,
        step: dict,
        defaults: dict,
        previous_handoff: str | None,
        step_number: int,
    ) -> dict:
        step_id = step["id"]
        step_dir = self.run_dir / f"{step_number:02d}-{step_id}"
        step_dir.mkdir(parents=True, exist_ok=True)

        role_name = step.get("role")
        role_definition = None
        if role_name:
            role_definition = self._resolve_role_definition(role_name, step_id)

        skill_names = self._merge_skills(defaults.get("skills"), step.get("skills"))
        skill_definitions = [
            {
                "name": skill_name,
                "instructions": self._resolve_skill_definition(skill_name, step_id),
            }
            for skill_name in skill_names
        ]

        prompt = self._build_prompt(
            step_id=step_id,
            step_prompt=step["prompt"],
            previous_handoff=previous_handoff,
            role_name=role_name,
            role_definition=role_definition,
            skill_definitions=skill_definitions,
        )

        prompt_path = step_dir / "prompt.txt"
        output_path = step_dir / "result.json"
        stdout_path = step_dir / "stdout.txt"
        stderr_path = step_dir / "stderr.txt"
        command_path = step_dir / "command.txt"
        metadata_path = step_dir / "context.json"

        prompt_path.write_text(prompt, encoding="utf-8")
        metadata_path.write_text(
            json.dumps(
                {
                    "step_id": step_id,
                    "role": role_name,
                    "skills": skill_names,
                    "previous_handoff": previous_handoff,
                },
                indent=2,
            )
            + "\n",
            encoding="utf-8",
        )

        if role_definition is not None:
            (step_dir / "role.txt").write_text(role_definition, encoding="utf-8")
        for index, skill_definition in enumerate(skill_definitions, start=1):
            skill_path = step_dir / f"skill-{index:02d}-{self._safe_slug(skill_definition['name'])}.txt"
            skill_path.write_text(skill_definition["instructions"], encoding="utf-8")

        command = self._build_command(step, defaults, output_path)
        command_path.write_text(shlex.join(command), encoding="utf-8")

        try:
            result = subprocess.run(
                command,
                input=prompt,
                text=True,
                capture_output=True,
                cwd=self.invocation_dir,
                check=False,
            )
        except FileNotFoundError as exc:
            raise WorkflowError(
                f"Step {step_id} could not start command {command[0]}: {exc}"
            ) from exc

        stdout_path.write_text(result.stdout, encoding="utf-8")
        stderr_path.write_text(result.stderr, encoding="utf-8")

        if result.returncode != 0:
            raise WorkflowError(
                f"Step {step_id} failed to execute codex command. See {stderr_path}"
            )

        parsed = self._parse_step_output(output_path, step_id)
        self._validate_step_output(parsed, step_id)

        print(f"Step {step_id}: {parsed['status']}")
        return parsed

    def _build_prompt(
        self,
        step_id: str,
        step_prompt: str,
        previous_handoff: str | None,
        role_name: str | None,
        role_definition: str | None,
        skill_definitions: list[dict[str, str]],
    ) -> str:
        lines = [
            f"You are executing workflow step `{step_id}`.",
            "Follow all included myteam role and skill instructions as first-class instructions.",
            "",
        ]
        if role_name and role_definition:
            lines.extend(
                [
                    f"myteam role: `{role_name}`",
                    "Role instructions:",
                    role_definition.rstrip(),
                    "",
                ]
            )
        if skill_definitions:
            lines.append("myteam skills:")
            for skill_definition in skill_definitions:
                lines.extend(
                    [
                        f"- `{skill_definition['name']}`",
                        skill_definition["instructions"].rstrip(),
                        "",
                    ]
                )
        if previous_handoff:
            lines.extend(
                [
                    "Previous handoff summary:",
                    previous_handoff,
                    "",
                ]
            )

        lines.extend(
            [
                "Return a JSON object that matches the provided output schema.",
                "Set `status` to `ok` only if this step completed successfully.",
                "Set `status` to `fail` if the workflow should stop.",
                "Put a concise operational summary in `handoff_summary`.",
                "",
                "Step instructions:",
                step_prompt.rstrip(),
            ]
        )
        return "\n".join(lines)

    def _build_command(self, step: dict, defaults: dict, output_path: Path) -> list[str]:
        command = self._normalized_command_parts()
        if command[-1] != "exec":
            command.append("exec")

        command.extend(
            [
                "--skip-git-repo-check",
                "--output-schema",
                str(self.schema_path),
                "-o",
                str(output_path),
            ]
        )

        model = step.get("model") or defaults.get("model")
        sandbox = step.get("sandbox") or defaults.get("sandbox")
        profile = step.get("profile") or defaults.get("profile")

        if model:
            command.extend(["--model", model])
        if sandbox:
            command.extend(["--sandbox", sandbox])
        if profile:
            command.extend(["--profile", profile])

        command.append("-")
        return command

    def _resolve_role_definition(self, role_name: str, step_id: str) -> str:
        cached = self.role_cache.get(role_name)
        if cached is not None:
            return cached

        role_definition = self._run_myteam_get(
            subject_kind="role",
            subject_name=role_name,
            step_id=step_id,
            fallback_flag="--role",
        )
        self.role_cache[role_name] = role_definition
        return role_definition

    def _resolve_skill_definition(self, skill_name: str, step_id: str) -> str:
        cached = self.skill_cache.get(skill_name)
        if cached is not None:
            return cached

        skill_definition = self._run_myteam_get(
            subject_kind="skill",
            subject_name=skill_name,
            step_id=step_id,
        )
        self.skill_cache[skill_name] = skill_definition
        return skill_definition

    def _run_myteam_get(
        self,
        subject_kind: str,
        subject_name: str,
        step_id: str,
        fallback_flag: str | None = None,
    ) -> str:
        attempts: list[list[str]] = []
        base_command = self._normalized_myteam_command_parts()
        attempts.append([*base_command, "get", subject_kind, subject_name])
        if fallback_flag:
            attempts.append([*base_command, "get", subject_kind, fallback_flag, subject_name])

        errors: list[str] = []
        for command in attempts:
            try:
                result = subprocess.run(
                    command,
                    text=True,
                    capture_output=True,
                    cwd=self.invocation_dir,
                    check=False,
                )
            except FileNotFoundError as exc:
                raise WorkflowError(
                    f"Step {step_id} could not start myteam command {command[0]}: {exc}"
                ) from exc

            if result.returncode == 0:
                definition = result.stdout.strip()
                if not definition:
                    raise WorkflowError(
                        f"Step {step_id} resolved {subject_kind} `{subject_name}` "
                        "but received empty instructions"
                    )
                return definition

            error = result.stderr.strip() or result.stdout.strip() or "unknown error"
            errors.append(f"{shlex.join(command)} -> {error}")

        joined_errors = "; ".join(errors)
        raise WorkflowError(
            f"Step {step_id} could not resolve {subject_kind} `{subject_name}` via myteam: "
            f"{joined_errors}"
        )

    def _merge_skills(
        self,
        default_skills: object,
        step_skills: object,
    ) -> list[str]:
        ordered: list[str] = []
        for skills in (default_skills, step_skills):
            if not isinstance(skills, list):
                continue
            for skill in skills:
                if skill not in ordered:
                    ordered.append(skill)
        return ordered

    def _normalized_command_parts(self) -> list[str]:
        parts = shlex.split(self.codex_command)
        if not parts:
            raise WorkflowError("Codex command cannot be empty")

        executable = Path(parts[0]).expanduser()
        if "/" in parts[0]:
            if not executable.is_absolute():
                executable = (self.invocation_dir / executable).resolve()
            parts[0] = str(executable)

        return parts

    def _normalized_myteam_command_parts(self) -> list[str]:
        parts = shlex.split(self.myteam_command)
        if not parts:
            raise WorkflowError("myteam command cannot be empty")

        executable = Path(parts[0]).expanduser()
        if "/" in parts[0]:
            if not executable.is_absolute():
                executable = (self.invocation_dir / executable).resolve()
            parts[0] = str(executable)

        return parts

    def _parse_step_output(self, output_path: Path, step_id: str) -> dict:
        if not output_path.is_file():
            raise WorkflowError(f"Step {step_id} did not write {output_path}")

        try:
            return json.loads(output_path.read_text(encoding="utf-8"))
        except json.JSONDecodeError as exc:
            raise WorkflowError(
                f"Step {step_id} wrote invalid JSON to {output_path}: {exc}"
            ) from exc

    def _validate_step_output(self, parsed: dict, step_id: str) -> None:
        if not isinstance(parsed, dict):
            raise WorkflowError(f"Step {step_id} output must be a JSON object")

        missing = STEP_RESULT_KEYS - parsed.keys()
        if missing:
            keys = ", ".join(sorted(missing))
            raise WorkflowError(f"Step {step_id} output missing keys: {keys}")

        extra = parsed.keys() - STEP_RESULT_KEYS
        if extra:
            keys = ", ".join(sorted(extra))
            raise WorkflowError(f"Step {step_id} output has unexpected keys: {keys}")

        if parsed["status"] not in {"ok", "fail"}:
            raise WorkflowError(f"Step {step_id} output status must be `ok` or `fail`")

        if not isinstance(parsed["handoff_summary"], str):
            raise WorkflowError(
                f"Step {step_id} output handoff_summary must be a string"
            )

    def _resolve_input_path(self, value: str) -> Path:
        path = Path(value).expanduser()
        if path.is_absolute():
            return path.resolve()

        candidates = [
            self.invocation_dir / path,
            self.workflow_path.parent / path,
            REPO_ROOT / path,
            SCRIPT_DIR / path,
        ]
        for candidate in candidates:
            if candidate.exists():
                return candidate.resolve()

        return candidates[0].resolve()

    def _resolve_artifacts_root(self, artifacts_dir: str | None) -> Path:
        if artifacts_dir:
            return Path(artifacts_dir).expanduser().resolve()

        return self.invocation_dir / ".codex-workflow"

    def _build_run_dir(self) -> Path:
        timestamp = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H-%M-%SZ")
        run_dir = self.artifacts_root / "runs" / timestamp
        run_dir.mkdir(parents=True, exist_ok=True)
        return run_dir

    def _safe_slug(self, value: str) -> str:
        slug = "".join(char if char.isalnum() else "-" for char in value.lower())
        return slug.strip("-") or "skill"


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        prog="scripts/run_workflow.py",
        description="Run a YAML-defined Codex workflow.",
    )
    parser.add_argument("workflow_file", help="Path to the workflow YAML file")
    parser.add_argument(
        "--schema",
        default="schemas/step-output.schema.json",
        help="Path to the step output schema file",
    )
    parser.add_argument(
        "--codex-command",
        default="codex",
        help="Command used to invoke Codex",
    )
    parser.add_argument(
        "--myteam-command",
        default="myteam",
        help="Command used to resolve role and skill definitions from myteam",
    )
    parser.add_argument(
        "--artifacts-dir",
        help=(
            "Directory where workflow run artifacts are stored. "
            "Defaults to ./.codex-workflow in the current shell directory."
        ),
    )
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    runner = WorkflowRunner(
        workflow_path=args.workflow_file,
        schema_path=args.schema,
        codex_command=args.codex_command,
        myteam_command=args.myteam_command,
        artifacts_dir=args.artifacts_dir,
    )
    return runner.run()


if __name__ == "__main__":
    try:
        sys.exit(main())
    except WorkflowError as exc:
        print(f"Workflow error: {exc}", file=sys.stderr)
        sys.exit(1)
