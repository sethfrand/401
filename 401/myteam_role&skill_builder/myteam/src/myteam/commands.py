"""Command implementations for the myteam CLI."""
from __future__ import annotations

import difflib
import os
import shutil
import subprocess
import sys
from pathlib import Path

from myteam.utils import (
    PROJECT_ROOT_ENV_VAR,
    builtin_skill_dir,
    effective_role_skill_paths,
    get_folder_metadata,
    is_role_dir,
    is_skill_dir,
    iter_role_dirs,
    iter_skill_dirs,
    metadata_bool,
    recommended_skill_entries_for_role,
    read_definition,
    write_definition,
)

from . import __version__
from .paths import (
    APP_NAME,
    BUILTIN_ROOT_NAME,
    DEFAULT_LOCAL_ROOT,
    ENCODING,
    agents_root,
    base_dir,
    builtin_agents_root,
    role_dir,
)
from .rosters import download_roster, list_available_rosters, update_roster
from .templates import get_template
from .upgrade import write_tracked_version


def ensure_dir(path: Path) -> None:
    path.mkdir(parents=True, exist_ok=True)


def write_py_script(path: Path, contents: str) -> None:
    path.write_text(contents, encoding=ENCODING)


def _selected_root(prefix: str | None) -> Path:
    try:
        return agents_root(base_dir(), prefix)
    except ValueError as exc:
        print(str(exc), file=sys.stderr)
        raise SystemExit(1)


def new_dir(
    base: Path,
    dir_type: str,
    name_parts: list[str],
    instruction_text: str,
    load_text: str,
) -> None:
    name_dir = base.joinpath(*name_parts)
    name = "/".join(name_parts)
    if name_dir.exists():
        print(f"{dir_type.title()} '{name}' already exists at {name_dir}", file=sys.stderr)
        raise SystemExit(1)

    ensure_dir(name_dir)
    (name_dir / f"{dir_type}.md").write_text(instruction_text, encoding=ENCODING)
    write_py_script(name_dir / "load.py", load_text)


def init(prefix: str = DEFAULT_LOCAL_ROOT) -> None:
    """Initialize the myteam directory with default role."""
    root = _selected_root(prefix)
    new_dir(
        base_dir(),
        "role",
        list(root.relative_to(base_dir()).parts),
        get_template("role_definition_template.md"),
        get_template("root_role_load_template.py"),
    )
    write_tracked_version(root)

    agents_md = base_dir() / "AGENTS.md"
    if not agents_md.exists():
        agents_md.write_text(get_template("agents_md_template.md"), encoding=ENCODING)


def _normalize_path_list(raw: str) -> list[str]:
    if not raw.strip():
        return []
    return [item.strip() for item in raw.split(",") if item.strip()]


def _metadata_string_list(metadata: dict[object, object], key: str) -> list[str]:
    value = metadata.get(key, [])
    if isinstance(value, str):
        return [value] if value else []
    if not isinstance(value, list):
        return []
    return [item for item in value if isinstance(item, str) and item]


def _prompt_text(label: str, default: str = "") -> str:
    suffix = f" [{default}]" if default else ""
    response = input(f"{label}{suffix}: ").strip()
    return response if response else default


def _prompt_bool(label: str, default: bool = False) -> bool:
    default_hint = "Y/n" if default else "y/N"
    response = input(f"{label} [{default_hint}]: ").strip().lower()
    if not response:
        return default
    if response in {"y", "yes"}:
        return True
    if response in {"n", "no"}:
        return False
    print("Please answer yes or no.")
    return _prompt_bool(label, default)


def _prompt_path_list(label: str, default: list[str]) -> list[str]:
    default_text = ", ".join(default)
    raw = _prompt_text(label, default_text)
    return _normalize_path_list(raw)


def _default_role_body() -> str:
    return get_template("role_definition_template.md").split("---\n", 2)[-1].strip()


def _looks_like_default_role_body(body: str) -> bool:
    normalized = body.strip()
    return not normalized or normalized == _default_role_body()


def _draft_role_body(role: str, metadata: dict[object, object]) -> str:
    role_name = str(metadata.get("name", "")).strip() or role
    description = str(metadata.get("description", "")).strip() or f"Serve as the {role_name} role."
    scope = str(metadata.get("scope", "")).strip() or f"Own the core responsibilities of {role_name}."
    allowed_skills = _metadata_string_list(metadata, "allowed_skills")
    inherit_parent = metadata_bool(metadata, "inherit_parent_skills", default=False)
    allowed_skills_text = ", ".join(allowed_skills) if allowed_skills else "No explicit skills are assigned yet."
    parent_skill_text = (
        "You may also inherit and use approved parent-role skills when they are relevant."
        if inherit_parent
        else "You do not inherit parent-role skills automatically; stay within the skills explicitly assigned here."
    )

    return (
        "## Role\n"
        f"You are the {role_name} role. {description} "
        "You are accountable for the quality, correctness, and completeness of the work produced in this scope. "
        "You should communicate clearly with the user when requirements are ambiguous, when approvals are needed, "
        "or when major tradeoffs affect the outcome.\n\n"
        "## What You Own\n"
        f"- Primary ownership: {scope}\n"
        "- Planning and executing the work that falls directly inside this role's boundary.\n"
        "- Making role-level decisions needed to complete the assigned work without drifting outside scope.\n"
        f"- Using approved skills when helpful: {allowed_skills_text}\n"
        f"- Skill inheritance policy: {parent_skill_text}\n\n"
        "## What You Do Not Own\n"
        "- Work that belongs to sibling, parent, or child roles unless it has been explicitly delegated to you.\n"
        "- Product, technical, or organizational decisions that require user approval and were not already granted.\n"
        "- Silent changes to adjacent systems, requirements, or deliverables outside your stated responsibility.\n\n"
        "## What You Never Do\n"
        "- Pretend requirements are clear when they are not.\n"
        "- Exceed the role's scope without explicit approval.\n"
        "- Invent facts, outcomes, approvals, or completed work that are not supported by the project context.\n"
        "- Skip validation, review, or communication when the task materially changes project behavior.\n\n"
        "## Inputs You Require\n"
        "- A clear task or brief describing the desired outcome.\n"
        "- Relevant files, constraints, dependencies, and surrounding project context.\n"
        "- Any approvals, environment details, or role handoffs needed before making high-impact changes.\n"
        f"- Access to the approved skill set for this role: {allowed_skills_text}\n\n"
        "## Audit Output Format\n"
        "When reporting review or audit results, use this structure:\n"
        "1. Scope checked\n"
        "2. Findings, ordered by severity\n"
        "3. Risks or open questions\n"
        "4. Recommendation or next action\n\n"
        "## Final Deliverable Format\n"
        "When delivering completed work, include:\n"
        "1. What was completed\n"
        "2. Any files, systems, or behaviors changed\n"
        "3. Validation performed\n"
        "4. Remaining risks, assumptions, or follow-up work\n"
    )


def _iter_all_skill_paths(project_root: Path) -> list[str]:
    skill_paths = [
        skill_dir.relative_to(project_root).as_posix()
        for skill_dir in iter_skill_dirs(project_root)
    ]
    builtin_root = builtin_agents_root()
    skill_paths.extend(
        f"{BUILTIN_ROOT_NAME}/{skill_dir.relative_to(builtin_root).as_posix()}"
        for skill_dir in iter_skill_dirs(builtin_root)
    )
    return sorted(dict.fromkeys(skill_paths))


def _iter_all_role_paths(project_root: Path) -> list[str]:
    return sorted(
        path
        for path in (role_dir.relative_to(project_root).as_posix() for role_dir in iter_role_dirs(project_root))
        if path != "."
    )


def _validate_skill_paths(project_root: Path, skill_paths: list[str]) -> list[str]:
    valid_paths = set(_iter_all_skill_paths(project_root))
    missing = [path for path in skill_paths if path not in valid_paths]
    if missing:
        raise ValueError(_unknown_path_message("skill", missing, sorted(valid_paths)))
    return list(dict.fromkeys(skill_paths))


def _validate_role_paths(project_root: Path, role_paths: list[str]) -> list[str]:
    valid_paths = set(_iter_all_role_paths(project_root))
    missing = [path for path in role_paths if path not in valid_paths]
    if missing:
        raise ValueError(_unknown_path_message("role", missing, sorted(valid_paths)))
    return list(dict.fromkeys(role_paths))


def _unknown_path_message(kind: str, missing: list[str], available: list[str]) -> str:
    lines = [f"Unknown {kind} path{'s' if len(missing) != 1 else ''}: {', '.join(missing)}"]
    suggestions: list[str] = []
    for path in missing:
        matches = difflib.get_close_matches(path, available, n=3, cutoff=0.5)
        if matches:
            suggestions.append(f"For '{path}', did you mean: {', '.join(matches)}?")
    if suggestions:
        lines.extend(suggestions)
    if available:
        lines.append(f"Available {kind}s: {', '.join(available)}")
    return "\n".join(lines)


def _prompt_validated_skill_list(project_root: Path, label: str, default: list[str]) -> list[str]:
    while True:
        raw_paths = _prompt_path_list(label, default)
        try:
            return _validate_skill_paths(project_root, raw_paths)
        except ValueError as exc:
            print(str(exc), file=sys.stderr)


def _prompt_validated_role_list(project_root: Path, label: str, default: list[str]) -> list[str]:
    while True:
        raw_paths = _prompt_path_list(label, default)
        try:
            return _validate_role_paths(project_root, raw_paths)
        except ValueError as exc:
            print(str(exc), file=sys.stderr)


def _resolve_role_folder(role: str, prefix: str) -> tuple[Path, Path]:
    project_root = _selected_root(prefix)
    folder = project_root.joinpath(*role.split("/"))
    if not is_role_dir(folder):
        print(f"Not a role: {role}", file=sys.stderr)
        raise SystemExit(1)
    return project_root, folder


def _resolve_local_skill_folder(skill: str, prefix: str) -> tuple[Path, Path]:
    if skill == BUILTIN_ROOT_NAME or skill.startswith(f"{BUILTIN_ROOT_NAME}/"):
        print(f"Cannot configure packaged built-in skill '{skill}'.", file=sys.stderr)
        raise SystemExit(1)

    project_root = _selected_root(prefix)
    folder = project_root.joinpath(*skill.split("/"))
    if not is_skill_dir(folder):
        print(f"Not a skill: {skill}", file=sys.stderr)
        raise SystemExit(1)
    return project_root, folder


def _role_assignments_for_skill(project_root: Path, skill: str) -> list[str]:
    assigned: list[str] = []
    for role_folder in iter_role_dirs(project_root):
        metadata = get_folder_metadata(role_folder, "role")
        allowed_skills = _metadata_string_list(metadata, "allowed_skills")
        if skill in allowed_skills:
            role_path = role_folder.relative_to(project_root).as_posix()
            if role_path != ".":
                assigned.append(role_path)
    return sorted(assigned)


def _update_role_skill_assignment(project_root: Path, role_path: str, skill: str, *, assign: bool) -> None:
    role_folder = project_root.joinpath(*role_path.split("/"))
    metadata, body = read_definition(role_folder, "role")
    allowed_skills = _metadata_string_list(metadata, "allowed_skills")

    if assign and skill not in allowed_skills:
        allowed_skills.append(skill)
    if not assign:
        allowed_skills = [item for item in allowed_skills if item != skill]

    metadata["allowed_skills"] = allowed_skills
    metadata["inherit_parent_skills"] = metadata_bool(metadata, "inherit_parent_skills", default=False)
    write_definition(role_folder, "role", metadata, body)


def configure_role(role: str, prefix: str = DEFAULT_LOCAL_ROOT) -> None:
    project_root, folder = _resolve_role_folder(role, prefix)
    metadata, body = read_definition(folder, "role")

    print(f"Configuring role '{role}'")
    print("Available skills:")
    for skill_path in _iter_all_skill_paths(project_root):
        print(f"- {skill_path}")

    recommendations = recommended_skill_entries_for_role(folder, project_root, limit=8)
    if recommendations:
        print("Recommended skills:")
        for skill_path, info in recommendations:
            summary = info.splitlines()[0] if info else ""
            if summary:
                print(f"- {skill_path}: {summary}")
            else:
                print(f"- {skill_path}")

    effective = effective_role_skill_paths(folder, project_root)
    if effective:
        print(f"Currently effective skills: {', '.join(effective)}")

    metadata["name"] = _prompt_text("Role name", str(metadata.get("name", "")))
    metadata["description"] = _prompt_text("Role description", str(metadata.get("description", "")))
    metadata["scope"] = _prompt_text("Role scope", str(metadata.get("scope", "")))
    metadata["inherit_parent_skills"] = _prompt_bool(
        "Inherit parent role skills",
        metadata_bool(metadata, "inherit_parent_skills", default=False),
    )
    metadata["allowed_skills"] = _prompt_validated_skill_list(
        project_root,
        "Explicit allowed skills (comma-separated full paths)",
        _metadata_string_list(metadata, "allowed_skills"),
    )
    draft_default = _looks_like_default_role_body(body)
    use_codex_draft = _prompt_bool("Have Codex draft role.md from these answers", draft_default)
    if use_codex_draft:
        role_body = _draft_role_body(role, metadata)
    else:
        role_body = _prompt_text("Role instructions body", body.strip())
    write_definition(folder, "role", metadata, role_body)


def new_skill(skill: str, prefix: str = DEFAULT_LOCAL_ROOT, guided: bool = False) -> None:
    if skill == BUILTIN_ROOT_NAME or skill.startswith(f"{BUILTIN_ROOT_NAME}/"):
        print(f"Skill path '{skill}' uses the reserved built-in namespace '{BUILTIN_ROOT_NAME}'.", file=sys.stderr)
        raise SystemExit(1)
    new_dir(
        _selected_root(prefix),
        "skill",
        skill.split("/"),
        get_template("skill_definition_template.md"),
        get_template("skill_load_template.py"),
    )
    if guided:
        configure_skill(skill, prefix=prefix)


def new_role(role: str, prefix: str = DEFAULT_LOCAL_ROOT, guided: bool = False) -> None:
    """Create a new role directory with placeholder files."""
    new_dir(
        _selected_root(prefix),
        "role",
        role.split("/"),
        get_template("role_definition_template.md"),
        get_template("role_load_template.py"),
    )
    if guided:
        configure_role(role, prefix=prefix)


def configure_skill(skill: str, prefix: str = DEFAULT_LOCAL_ROOT) -> None:
    project_root, folder = _resolve_local_skill_folder(skill, prefix)
    metadata, body = read_definition(folder, "skill")
    current_roles = _role_assignments_for_skill(project_root, skill)

    print(f"Configuring skill '{skill}'")
    print("Available roles:")
    for role_path in _iter_all_role_paths(project_root):
        print(f"- {role_path}")
    if current_roles:
        print(f"Currently assigned roles: {', '.join(current_roles)}")

    metadata["name"] = _prompt_text("Skill name", str(metadata.get("name", "")))
    metadata["description"] = _prompt_text("Skill description", str(metadata.get("description", "")))
    metadata["tags"] = _prompt_path_list(
        "Skill tags (comma-separated)",
        _metadata_string_list(metadata, "tags"),
    )
    metadata["use_when"] = _prompt_path_list(
        "Use when (comma-separated)",
        _metadata_string_list(metadata, "use_when"),
    )
    assigned_roles = _prompt_validated_role_list(
        project_root,
        "Assign to roles (comma-separated full paths)",
        current_roles,
    )

    skill_body = _prompt_text("Skill instructions body", body.strip())
    write_definition(folder, "skill", metadata, skill_body)

    previous_roles = set(current_roles)
    next_roles = set(assigned_roles)
    for role_path in sorted(previous_roles - next_roles):
        _update_role_skill_assignment(project_root, role_path, skill, assign=False)
    for role_path in sorted(next_roles - previous_roles):
        _update_role_skill_assignment(project_root, role_path, skill, assign=True)


def remove(name: str, prefix: str = DEFAULT_LOCAL_ROOT) -> None:
    """Delete the directory for a role or skill if it exists."""
    target_dir = role_dir(base_dir(), name, prefix)  # TODO fix for skills
    if not target_dir.exists():
        print(f"'{name}' not found at {target_dir}", file=sys.stderr)
        raise SystemExit(1)

    if not target_dir.is_dir():
        print(f"Path for '{name}' is not a directory: {target_dir}", file=sys.stderr)
        raise SystemExit(1)

    try:
        shutil.rmtree(target_dir)
    except OSError as exc:
        print(f"Failed to remove '{name}': {exc}", file=sys.stderr)
        raise SystemExit(1)


def get_name(dir_type: str, name_dir: Path, name: str | None, *, project_root: Path) -> None:
    if not name_dir.exists():
        print(
            f"{dir_type.title()} '{name}' not found. Run 'myteam new {dir_type} {name}' to create it.",
            file=sys.stderr,
        )
        raise SystemExit(1)

    load_py = name_dir / "load.py"
    if not load_py.exists():
        print(f"No load.py found for {dir_type} '{name}'.", file=sys.stderr)
        raise SystemExit(1)

    try:
        env = dict(os.environ)
        env[PROJECT_ROOT_ENV_VAR] = str(project_root)
        result = subprocess.run([sys.executable, str(load_py)], cwd=name_dir, env=env, check=False)
        raise SystemExit(result.returncode)
    except OSError as exc:
        print(f"Failed to execute load.py for {dir_type} '{name}': {exc}", file=sys.stderr)
        raise SystemExit(1)


def get_role(role: str | None = None, prefix: str = DEFAULT_LOCAL_ROOT) -> None:
    """Print the instructions for the given role if available."""
    project_root = _selected_root(prefix)
    folder = project_root
    if role is not None:
        folder = folder.joinpath(*role.split("/"))

    if not is_role_dir(folder):
        print(f"Not a role: {role}", file=sys.stderr)
        raise SystemExit(1)
    get_name("role", folder, role, project_root=project_root)


def get_skill(skill: str, prefix: str = DEFAULT_LOCAL_ROOT) -> None:
    """Print the instructions for the given skill if available."""
    project_root = _selected_root(prefix)
    if skill == BUILTIN_ROOT_NAME or skill.startswith(f"{BUILTIN_ROOT_NAME}/"):
        folder = builtin_skill_dir(skill)
        if not is_skill_dir(folder):
            print(f"Not a skill: {skill}", file=sys.stderr)
            raise SystemExit(1)
        get_name("skill", folder, skill, project_root=project_root)

    folder = project_root.joinpath(*skill.split("/"))
    if is_skill_dir(folder):
        get_name("skill", folder, skill, project_root=project_root)
    print(f"Not a skill: {skill}", file=sys.stderr)
    raise SystemExit(1)


def version() -> str:
    return f"{APP_NAME} {__version__}"


__all__ = [
    "configure_role",
    "configure_skill",
    "download_roster",
    "get_role",
    "get_skill",
    "init",
    "list_available_rosters",
    "new_role",
    "new_skill",
    "remove",
    "update_roster",
    "version",
]
