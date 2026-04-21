#!/usr/bin/env python3

from __future__ import annotations

import argparse
import json
import shlex
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path


STEP_RESULT_KEYS = {"status", "handoff_summary"}


class WorkflowError(Exception):
    pass


def _try_load_yaml(text: str) -> dict:
    """
    Parse YAML without requiring external dependencies.

    - If PyYAML is available, use it.
    - Otherwise, fall back to a tiny YAML subset parser that supports this repo's
      workflow shape (version/defaults/steps with block-scalar prompts).
    """
    try:
        import yaml  # type: ignore[import-not-found]
    except ModuleNotFoundError:
        return _parse_workflow_yaml_subset(text)

    try:
        loaded = yaml.safe_load(text)  # noqa: S506 - YAML is trusted local input
    except Exception as exc:  # pragma: no cover - depends on external module behavior
        raise WorkflowError(f"Invalid YAML: {exc}") from exc
    return loaded or {}


def _parse_workflow_yaml_subset(text: str) -> dict:
    """
    Minimal YAML parser for the workflow files we generate/use.

    Supported:
    - Top-level mapping keys: version, defaults, steps
    - defaults: mapping of scalar values (string/int/bool)
    - steps: list of mappings with scalar fields and `prompt: |` block scalars
    - Blank lines

    Not supported:
    - Tabs for indentation
    - Arbitrary YAML features (anchors, flow collections, multiline keys, etc.)
    """
    lines = text.splitlines()

    def indent_of(line: str) -> int:
        if "\t" in line:
            raise WorkflowError("Workflow YAML cannot contain tabs for indentation")
        return len(line) - len(line.lstrip(" "))

    def strip_comment(line: str) -> str:
        # This is intentionally conservative: treat leading `#` as comment.
        return "" if line.lstrip().startswith("#") else line

    def parse_scalar(value: str):
        value = value.strip()
        if value == "":
            return ""
        if value.isdigit():
            return int(value)
        if value in {"true", "false"}:
            return value == "true"
        if (
            (value.startswith('"') and value.endswith('"'))
            or (value.startswith("'") and value.endswith("'"))
        ):
            return value[1:-1]
        return value

    def parse_mapping(start: int, expected_indent: int) -> tuple[dict, int]:
        out: dict[str, object] = {}
        i = start
        while i < len(lines):
            raw = strip_comment(lines[i])
            if raw.strip() == "":
                i += 1
                continue
            ind = indent_of(raw)
            if ind < expected_indent:
                break
            if ind != expected_indent:
                raise WorkflowError(
                    f"Invalid indentation at line {i+1}: expected {expected_indent} spaces"
                )
            if ":" not in raw:
                raise WorkflowError(f"Invalid mapping entry at line {i+1}: {raw!r}")
            key, rest = raw.strip().split(":", 1)
            out[key.strip()] = parse_scalar(rest)
            i += 1
        return out, i

    def parse_block_scalar(start: int, content_indent_min: int) -> tuple[str, int]:
        # Collect lines while indentation is >= content_indent_min (or blank lines).
        buf: list[str] = []
        i = start
        while i < len(lines):
            raw = lines[i]
            if strip_comment(raw).strip() == "":
                buf.append("")
                i += 1
                continue
            ind = indent_of(raw)
            if ind < content_indent_min:
                break
            buf.append(raw[content_indent_min:])
            i += 1
        # YAML block scalars end with a newline; our runner doesn't rely on it.
        return "\n".join(buf), i

    def parse_steps(start: int, list_indent: int) -> tuple[list[dict], int]:
        steps: list[dict] = []
        i = start
        current: dict | None = None
        while i < len(lines):
            raw0 = strip_comment(lines[i])
            if raw0.strip() == "":
                i += 1
                continue
            ind0 = indent_of(raw0)
            if ind0 < list_indent:
                break
            if ind0 == list_indent and raw0.strip().startswith("- "):
                # Start a new step.
                if current is not None:
                    steps.append(current)
                current = {}
                remainder = raw0.strip()[2:]
                if remainder:
                    if ":" not in remainder:
                        raise WorkflowError(f"Invalid step item at line {i+1}: {raw0!r}")
                    k, rest = remainder.split(":", 1)
                    current[k.strip()] = parse_scalar(rest)
                i += 1
                # Consume step fields.
                while i < len(lines):
                    raw = strip_comment(lines[i])
                    if raw.strip() == "":
                        i += 1
                        continue
                    ind = indent_of(raw)
                    if ind <= list_indent:
                        break
                    if ind != list_indent + 2:
                        raise WorkflowError(
                            f"Invalid indentation at line {i+1}: expected {list_indent+2} spaces"
                        )
                    stripped = raw.strip()
                    if ":" not in stripped:
                        raise WorkflowError(f"Invalid step field at line {i+1}: {raw!r}")
                    key, rest = stripped.split(":", 1)
                    key = key.strip()
                    rest = rest.lstrip()
                    if key == "prompt" and rest == "|":
                        prompt, next_i = parse_block_scalar(i + 1, list_indent + 4)
                        current["prompt"] = prompt
                        i = next_i
                        continue
                    current[key] = parse_scalar(rest)
                    i += 1
                continue

            # We only support steps defined as a list of mappings.
            raise WorkflowError(f"Invalid steps list at line {i+1}: {lines[i]!r}")

        if current is not None:
            steps.append(current)
        return steps, i

    workflow: dict[str, object] = {}
    i = 0
    while i < len(lines):
        raw = strip_comment(lines[i])
        if raw.strip() == "":
            i += 1
            continue
        if indent_of(raw) != 0:
            raise WorkflowError(f"Unexpected indentation at line {i+1}: {raw!r}")
        if ":" not in raw:
            raise WorkflowError(f"Invalid top-level entry at line {i+1}: {raw!r}")
        key, rest = raw.strip().split(":", 1)
        key = key.strip()
        rest = rest.strip()
        if key == "version":
            workflow["version"] = parse_scalar(rest)
            i += 1
            continue
        if key == "defaults":
            if rest:
                raise WorkflowError(f"`defaults` must be a mapping at line {i+1}")
            defaults, i2 = parse_mapping(i + 1, expected_indent=2)
            workflow["defaults"] = defaults
            i = i2
            continue
        if key == "steps":
            if rest:
                raise WorkflowError(f"`steps` must be a list at line {i+1}")
            steps, i2 = parse_steps(i + 1, list_indent=2)
            workflow["steps"] = steps
            i = i2
            continue
        raise WorkflowError(f"Unknown top-level key {key!r} at line {i+1}")

    return workflow


class WorkflowRunner:
    def __init__(
        self,
        workflow_path: str,
        schema_path: str,
        codex_command: str,
        myteam_command: str,
        artifacts_dir: str | None,
        interactive: bool,
        review: bool,
    ) -> None:
        self.workflow_path = Path(workflow_path).expanduser().resolve()
        self.schema_path = Path(schema_path).expanduser().resolve()
        self.codex_command = codex_command
        self.myteam_command = myteam_command
        self.invocation_dir = Path.cwd()
        self.artifacts_root = self._resolve_artifacts_root(artifacts_dir)
        self.run_dir = self._build_run_dir()
        self.role_cache: dict[str, str] = {}
        self.interactive = interactive
        self.review = review

    def run(self) -> int:
        workflow = self._load_workflow()
        self._validate_workflow(workflow)
        handoff_summary: str | None = None
        steps_total = len(workflow["steps"])

        if self.review and not self.interactive:
            print(
                "Note: --review is enabled without --interactive. "
                "You can review/edit/skip/abort steps, but `codex exec` will not be attached "
                "to the terminal for live in-step interaction.",
                file=sys.stderr,
            )

        print(f"Run directory: {self.run_dir}")

        for index, step in enumerate(workflow["steps"], start=1):
            step_result = self._run_step(
                step=step,
                defaults=workflow.get("defaults", {}),
                previous_handoff=handoff_summary,
                step_number=index,
                steps_total=steps_total,
            )
            handoff_summary = step_result["handoff_summary"]

            if step_result["status"] == "fail":
                print(f"Workflow halted on step {step['id']}: {handoff_summary}")
                return 1

        print("Workflow completed successfully.")
        return 0

    def _load_workflow(self) -> dict:
        if not self.workflow_path.is_file():
            raise WorkflowError(f"Workflow file not found: {self.workflow_path}")
        try:
            text = self.workflow_path.read_text(encoding="utf-8")
        except OSError as exc:
            raise WorkflowError(f"Could not read workflow file: {exc}") from exc
        loaded = _try_load_yaml(text)
        if not isinstance(loaded, dict):
            raise WorkflowError("Workflow must be a mapping")
        return loaded

    def _validate_workflow(self, workflow: dict) -> None:
        if workflow.get("version") != 1:
            raise WorkflowError("Workflow version must be 1")

        defaults = workflow.get("defaults")
        if defaults is not None and not isinstance(defaults, dict):
            raise WorkflowError("`defaults` must be a mapping")

        steps = workflow.get("steps")
        if not isinstance(steps, list) or not steps:
            raise WorkflowError("`steps` must be a non-empty array")

        ids: set[str] = set()
        for step in steps:
            if not isinstance(step, dict):
                raise WorkflowError("Each step must be a mapping")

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

            ids.add(step_id)

        if not self.schema_path.is_file():
            raise WorkflowError(f"Schema file not found: {self.schema_path}")

    def _run_step(
        self,
        step: dict,
        defaults: dict,
        previous_handoff: str | None,
        step_number: int,
        steps_total: int,
    ) -> dict:
        step_id = step["id"]
        step_dir = self.run_dir / f"{step_number:02d}-{step_id}"
        step_dir.mkdir(parents=True, exist_ok=True)

        role_name = step.get("role")
        role_definition = None
        if role_name:
            role_definition = self._resolve_role_definition(role_name, step_id)

        step_instructions = step["prompt"]
        prompt = ""
        prompt_path = step_dir / "prompt.txt"
        output_path = step_dir / "result.json"
        stdout_path = step_dir / "stdout.txt"
        stderr_path = step_dir / "stderr.txt"
        command_path = step_dir / "command.txt"
        role_path = step_dir / "role.txt"

        if role_definition is not None:
            role_path.write_text(role_definition, encoding="utf-8")

        if self.review:
            action, step_instructions, prompt = self._review_before_step_loop(
                step_id=step_id,
                step_number=step_number,
                steps_total=steps_total,
                role_name=role_name,
                role_definition=role_definition,
                previous_handoff=previous_handoff,
                step_instructions=step_instructions,
            )
            if action == "skip":
                prompt_path.write_text(prompt, encoding="utf-8")
                command_path.write_text("SKIPPED_BY_USER\n", encoding="utf-8")
                stdout_path.write_text("skipped by user\n", encoding="utf-8")
                stderr_path.write_text("", encoding="utf-8")
                skipped = {
                    "status": "ok",
                    "handoff_summary": f"Step `{step_id}` skipped by user.",
                }
                output_path.write_text(json.dumps(skipped), encoding="utf-8")
                self._validate_step_output(skipped, step_id)
                print(f"Step {step_id}: {skipped['status']}")
                self._review_after_step(step_id, skipped, step_dir)
                return skipped

            if action == "abort":
                prompt_path.write_text(prompt, encoding="utf-8")
                command_path.write_text("ABORTED_BY_USER\n", encoding="utf-8")
                stdout_path.write_text("", encoding="utf-8")
                stderr_path.write_text("", encoding="utf-8")
                aborted = {
                    "status": "fail",
                    "handoff_summary": f"Workflow aborted by user before step `{step_id}`.",
                }
                output_path.write_text(json.dumps(aborted), encoding="utf-8")
                self._validate_step_output(aborted, step_id)
                print(f"Step {step_id}: {aborted['status']}")
                return aborted

        if not prompt:
            prompt = self._build_prompt(
                step_id,
                step_instructions,
                previous_handoff,
                role_name,
                role_definition,
            )
        prompt_path.write_text(prompt, encoding="utf-8")

        command, stdin_input = self._build_command(step, defaults, output_path, prompt)
        logged_command = command
        if self.interactive and stdin_input is None and command and command[-1] != "-":
            logged_command = [*command[:-1], "<PROMPT_ARG>"]
        command_path.write_text(shlex.join(logged_command), encoding="utf-8")

        try:
            if self.interactive:
                # Interactive mode:
                # - We do not capture stdout/stderr so the user can see Codex progress live.
                # - We try to pass the prompt as a CLI argument so stdin remains a TTY and
                #   Codex can prompt the user for approvals/inputs.
                # Artifacts still include prompt/command/result; stdout/stderr files are markers.
                stdout_path.write_text(
                    "(interactive mode) stdout is not captured; see terminal output\n",
                    encoding="utf-8",
                )
                stderr_path.write_text(
                    "(interactive mode) stderr is not captured; see terminal output\n",
                    encoding="utf-8",
                )
                result = subprocess.run(
                    command,
                    input=stdin_input,
                    text=True if stdin_input is not None else False,
                    cwd=self.invocation_dir,
                    check=False,
                )
            else:
                result = subprocess.run(
                    command,
                    input=stdin_input,
                    text=True,
                    capture_output=True,
                    cwd=self.invocation_dir,
                    check=False,
                )
        except FileNotFoundError as exc:
            raise WorkflowError(
                f"Step {step_id} could not start command {command[0]}: {exc}"
            ) from exc

        if not self.interactive:
            stdout_path.write_text(result.stdout, encoding="utf-8")
            stderr_path.write_text(result.stderr, encoding="utf-8")

        if result.returncode != 0:
            if self.interactive:
                raise WorkflowError(
                    f"Step {step_id} failed to execute codex command. See terminal output."
                )
            raise WorkflowError(
                f"Step {step_id} failed to execute codex command. See {stderr_path}"
            )

        parsed = self._parse_step_output(output_path, step_id)
        self._validate_step_output(parsed, step_id)

        print(f"Step {step_id}: {parsed['status']}")
        self._review_after_step(step_id, parsed, step_dir)
        return parsed

    def _review_before_step_loop(
        self,
        step_id: str,
        step_number: int,
        steps_total: int,
        role_name: str | None,
        role_definition: str | None,
        previous_handoff: str | None,
        step_instructions: str,
    ) -> tuple[str, str, str]:
        """
        Returns (action, step_instructions, constructed_prompt).

        action is one of: continue, skip, abort.
        """

        def preview(text: str, max_lines: int = 40) -> str:
            lines = text.splitlines()
            if len(lines) <= max_lines:
                return text
            head = "\n".join(lines[:max_lines])
            return f"{head}\n\n... (truncated, {len(lines) - max_lines} more lines) ..."

        while True:
            prompt = self._build_prompt(
                step_id,
                step_instructions,
                previous_handoff,
                role_name,
                role_definition,
            )
            print("\n" + "=" * 80)
            role_label = role_name or "(no role)"
            print(f"Next step {step_number}/{steps_total}: `{step_id}`  role: {role_label}")
            print("-" * 80)
            print(preview(prompt))
            print("-" * 80)
            choice = input(
                "[c]ontinue, [v]iew full prompt, [i]nspect step instructions, [e]dit, [s]kip, [a]bort: "
            ).strip().lower()

            if choice in {"", "c"}:
                return "continue", step_instructions, prompt
            if choice == "v":
                print("\n" + "-" * 80)
                print(prompt)
                print("-" * 80)
                continue
            if choice == "i":
                print("\n" + "-" * 80)
                print(step_instructions.rstrip())
                print("-" * 80)
                continue
            if choice == "s":
                return "skip", step_instructions, prompt
            if choice == "a":
                return "abort", step_instructions, prompt
            if choice == "e":
                updated = self._edit_step_instructions(step_instructions)
                if updated is not None:
                    step_instructions = updated
                continue

            print("Unrecognized choice. Try again.", file=sys.stderr)

    def _edit_step_instructions(self, current: str) -> str | None:
        """
        Returns updated step instructions (YAML `steps[].prompt` content), or None to cancel.
        """
        mode = input("Edit mode: [a]ppend, [r]eplace, [c]ancel: ").strip().lower()
        if mode in {"c", ""}:
            return None

        print("Enter text. End with a line containing only a single dot: `.`")
        lines: list[str] = []
        while True:
            try:
                line = input()
            except EOFError:
                break
            if line == ".":
                break
            lines.append(line)
        text = "\n".join(lines).rstrip()

        if mode == "r":
            return text
        if mode == "a":
            if not text:
                return current
            base = current.rstrip()
            if not base:
                return text
            return base + "\n\n" + text

        print("Unrecognized edit mode; canceling.", file=sys.stderr)
        return None

    def _review_after_step(self, step_id: str, parsed: dict, step_dir: Path) -> None:
        if not self.review:
            return
        print("\n" + "-" * 80)
        print(f"Completed step `{step_id}` with status: {parsed['status']}")
        print(f"Handoff summary: {parsed['handoff_summary']}")
        print(f"Artifacts: {step_dir}")
        print("-" * 80)
        choice = input("Press Enter to continue, or type `a` to abort workflow: ").strip().lower()
        if choice == "a":
            raise WorkflowError("Workflow aborted by user after step completion.")

    def _build_prompt(
        self,
        step_id: str,
        step_prompt: str,
        previous_handoff: str | None,
        role_name: str | None,
        role_definition: str | None,
    ) -> str:
        lines = [f"You are executing workflow step `{step_id}`.", ""]
        if role_name and role_definition:
            lines.extend(
                [
                    f"Assume the `{role_name}` role from myteam.",
                    "Role instructions:",
                    role_definition.rstrip(),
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

    def _build_command(
        self, step: dict, defaults: dict, output_path: Path, prompt: str
    ) -> tuple[list[str], str | None]:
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
            command.extend(["--model", str(model)])
        if sandbox:
            command.extend(["--sandbox", str(sandbox)])
        if profile:
            command.extend(["--profile", str(profile)])

        if not self.interactive:
            command.append("-")
            return command, prompt

        # Keep stdin available for user interaction by passing the prompt as a CLI argument.
        # If the prompt is too large for a safe CLI arg, fall back to stdin (stream-only).
        max_prompt_arg_chars = 20_000
        if len(prompt) <= max_prompt_arg_chars:
            command.append(prompt)
            return command, None

        print(
            "Interactive mode requested, but prompt is large; "
            "falling back to stdin (output is still streamed, but stdin is not interactive).",
            file=sys.stderr,
        )
        command.append("-")
        return command, prompt

    def _resolve_role_definition(self, role_name: str, step_id: str) -> str:
        cached = self.role_cache.get(role_name)
        if cached is not None:
            return cached

        command = self._normalized_myteam_command_parts()
        command.extend(["get", "role", "--role", role_name])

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

        if result.returncode != 0:
            stderr = result.stderr.strip() or result.stdout.strip() or "unknown error"
            raise WorkflowError(
                f"Step {step_id} could not resolve role `{role_name}` via myteam: {stderr}"
            )

        role_definition = result.stdout.strip()
        if not role_definition:
            raise WorkflowError(
                f"Step {step_id} resolved role `{role_name}` but received empty instructions"
            )

        self.role_cache[role_name] = role_definition
        return role_definition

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

    def _resolve_artifacts_root(self, artifacts_dir: str | None) -> Path:
        if artifacts_dir:
            return Path(artifacts_dir).expanduser().resolve()

        return self.invocation_dir / ".codex-workflow"

    def _build_run_dir(self) -> Path:
        timestamp = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H-%M-%SZ")
        run_dir = self.artifacts_root / "runs" / timestamp
        run_dir.mkdir(parents=True, exist_ok=True)
        return run_dir


def parse_args() -> argparse.Namespace:
    package_root = Path(__file__).resolve().parent.parent
    default_schema = package_root / "schemas" / "step-output.schema.json"

    parser = argparse.ArgumentParser(
        prog="scripts/run_workflow.py",
        description="Run a YAML-defined Codex workflow.",
    )
    parser.add_argument("workflow_file", help="Path to the workflow YAML file")
    parser.add_argument(
        "--interactive",
        action="store_true",
        help=(
            "Run steps attached to the terminal so you can watch and interact with `codex exec`. "
            "In this mode stdout/stderr are not captured to artifact files."
        ),
    )
    parser.add_argument(
        "--review",
        action="store_true",
        help=(
            "Guide you through the workflow step-by-step: preview the constructed prompt, "
            "continue/edit/skip/abort before each step, then pause after each step to review the handoff."
        ),
    )
    parser.add_argument(
        "--schema",
        default=str(default_schema),
        help="Path to the step output schema file (default: packaged schema)",
    )
    parser.add_argument(
        "--codex-command",
        default="codex",
        help="Command used to invoke Codex",
    )
    parser.add_argument(
        "--myteam-command",
        default="myteam",
        help="Command used to resolve role definitions from myteam",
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
        interactive=bool(args.interactive),
        review=bool(args.review),
    )
    return runner.run()


if __name__ == "__main__":
    try:
        sys.exit(main())
    except WorkflowError as exc:
        print(f"Workflow error: {exc}", file=sys.stderr)
        sys.exit(1)
