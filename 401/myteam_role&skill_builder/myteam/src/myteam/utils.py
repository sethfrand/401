import subprocess
import os
import re
from fnmatch import fnmatch
from pathlib import Path
from typing import Any, Callable

import yaml

from myteam.paths import BUILTIN_ROOT_NAME, builtin_agents_root
from myteam.templates import get_template

PROJECT_ROOT_ENV_VAR = "MYTEAM_PROJECT_ROOT"
_TOKEN_STOPWORDS = {
    "agent",
    "agents",
    "and",
    "are",
    "ask",
    "assign",
    "available",
    "body",
    "build",
    "content",
    "current",
    "define",
    "does",
    "for",
    "from",
    "get",
    "goes",
    "guide",
    "has",
    "have",
    "here",
    "into",
    "its",
    "role",
    "roles",
    "scope",
    "should",
    "skill",
    "skills",
    "team",
    "that",
    "the",
    "their",
    "them",
    "then",
    "there",
    "these",
    "this",
    "use",
    "user",
    "users",
    "using",
    "with",
    "your",
}


def get_myteam_root(cur_dir: Path):
    configured_root = os.environ.get(PROJECT_ROOT_ENV_VAR)
    if configured_root:
        return Path(configured_root)
    d = cur_dir
    while d.parent != d:  # i.e. not at root
        if d.name == '.myteam':
            return d
        d = d.parent
    return cur_dir


def get_active_myteam_root(cur_dir: Path) -> Path:
    configured_root = os.environ.get(PROJECT_ROOT_ENV_VAR)
    if configured_root:
        return Path(configured_root)
    return get_myteam_root(cur_dir)


def _print_block(text: str) -> None:
    print(text.rstrip('\n') + '\n')


def _strip_yaml_frontmatter(text: str) -> str:
    lines = text.splitlines()
    if not lines or lines[0].strip() != "---":
        return text

    for i in range(1, len(lines)):
        if lines[i].strip() == "---":
            body = "\n".join(lines[i + 1:])
            if text.endswith("\n"):
                body += "\n"
            return body
    return text


def print_text_block(text: str) -> None:
    _print_block(_strip_yaml_frontmatter(text))


def print_instructions(base: Path):
    for file in ['role.md', 'ROLE.md', 'skill.md', 'SKILL.md']:
        instructions_file = base / file
        if instructions_file.exists():
            print_text_block(instructions_file.read_text(encoding='utf-8'))
            return


def get_definition_file(folder: Path, definition_stem: str) -> Path | None:
    return _get_definition_file(folder, definition_stem)


def _get_definition_file(folder: Path, definition_stem: str) -> Path | None:
    for candidate in (f"{definition_stem}.md", f"{definition_stem.upper()}.md"):
        definition_file = folder / candidate
        if definition_file.exists():
            return definition_file
    return None


def is_role_dir(folder: Path) -> bool:
    return folder.is_dir() and _get_definition_file(folder, "role") is not None


def is_skill_dir(folder: Path) -> bool:
    return folder.is_dir() and _get_definition_file(folder, "skill") is not None


def _parse_yaml_frontmatter(file: Path) -> dict[str, Any]:
    if not file.exists():
        return {}

    return _parse_yaml_frontmatter_text(file.read_text(encoding="utf-8"))


def parse_yaml_frontmatter_text(text: str) -> dict[str, Any]:
    return _parse_yaml_frontmatter_text(text)


def _parse_yaml_frontmatter_text(text: str) -> dict[str, Any]:
    lines = text.splitlines()
    if not lines or lines[0].strip() != "---":
        return {}

    end = None
    for i in range(1, len(lines)):
        if lines[i].strip() == "---":
            end = i
            break
    if end is None:
        return {}

    frontmatter = "\n".join(lines[1:end])
    try:
        loaded = yaml.safe_load(frontmatter)
    except yaml.YAMLError:
        return {}

    if not isinstance(loaded, dict):
        return {}

    data: dict[str, Any] = {}
    for key, value in loaded.items():
        if value is None:
            continue
        data[str(key).lower()] = value

    return data


def _string_metadata(frontmatter: dict[str, Any], key: str) -> str:
    value = frontmatter.get(key)
    if value is None:
        return ""
    if isinstance(value, str):
        return value
    return str(value)


def metadata_bool(frontmatter: dict[str, Any], key: str, default: bool = False) -> bool:
    value = frontmatter.get(key)
    if value is None:
        return default
    if isinstance(value, bool):
        return value
    if isinstance(value, (int, float)):
        return bool(value)
    text = str(value).strip().lower()
    if text in {"1", "true", "yes", "y", "on"}:
        return True
    if text in {"0", "false", "no", "n", "off"}:
        return False
    return default


def _format_frontmatter_info(frontmatter: dict[str, Any]) -> str:
    name = _string_metadata(frontmatter, "name")
    description = _string_metadata(frontmatter, "description")
    if name and description:
        return f"{name}: {description}"
    if name:
        return name
    if description:
        return description
    return ""


def _get_folder_info(folder: Path, definition_stem: str) -> str:
    definition_file = _get_definition_file(folder, definition_stem)
    if definition_file is not None:
        frontmatter_info = _format_frontmatter_info(_parse_yaml_frontmatter(definition_file))
        if frontmatter_info:
            return frontmatter_info

    info = folder / "info.md"
    if info.exists():
        return info.read_text(encoding="utf-8").rstrip('\n')
    return ""


def _get_folder_metadata(folder: Path, definition_stem: str) -> dict[str, Any]:
    definition_file = _get_definition_file(folder, definition_stem)
    if definition_file is None:
        return {}
    return _parse_yaml_frontmatter(definition_file)


def get_folder_metadata(folder: Path, definition_stem: str) -> dict[str, Any]:
    return _get_folder_metadata(folder, definition_stem)


def read_definition(folder: Path, definition_stem: str) -> tuple[dict[str, Any], str]:
    definition_file = _get_definition_file(folder, definition_stem)
    if definition_file is None:
        return {}, ""

    text = definition_file.read_text(encoding="utf-8")
    metadata = _parse_yaml_frontmatter_text(text)
    body = _strip_yaml_frontmatter(text) if metadata else text
    return metadata, body.lstrip("\n")


def write_definition(folder: Path, definition_stem: str, metadata: dict[str, Any], body: str) -> None:
    definition_file = _get_definition_file(folder, definition_stem)
    if definition_file is None:
        definition_file = folder / f"{definition_stem}.md"

    dumped = yaml.safe_dump(metadata, sort_keys=False, allow_unicode=False).strip()
    text = f"---\n{dumped}\n---\n\n{body.strip()}\n"
    definition_file.write_text(text, encoding="utf-8")


def _builtin_skill_dir(skill_path: str) -> Path:
    parts = skill_path.split("/")
    if not parts or parts[0] != BUILTIN_ROOT_NAME:
        return builtin_agents_root().joinpath(*parts)
    return builtin_agents_root().joinpath(*parts[1:])


def is_builtin_skill_dir(folder: Path) -> bool:
    return is_skill_dir(folder) and _is_under_builtin_root(folder)

def builtin_skill_dir(skill_path: str) -> Path:
    return _builtin_skill_dir(skill_path)


def has_builtin_skill(skill_path: str) -> bool:
    return is_builtin_skill_dir(_builtin_skill_dir(skill_path))


def _is_under_builtin_root(folder: Path) -> bool:
    try:
        folder.resolve().relative_to(builtin_agents_root().resolve())
        return True
    except ValueError:
        return False


def _builtin_root_info() -> str:
    return _get_folder_info(builtin_agents_root(), "skill")


def _is_py_file(file: Path) -> bool:
    return file.is_file() and file.suffix == '.py'


def _print_info(
        header: str,
        folder: Path, base_dir: Path, ignore: list[str],
        is_relevant: Callable[[Path], bool],
        get_info: Callable[[Path], str],
):
    relevant = list(sorted(
        p
        for p in folder.iterdir()
        if is_relevant(p) and p.name not in ignore
    ))
    if not relevant:
        return

    print()
    print(f' {header} '.center(30, '*'))
    for cur_dir in relevant:
        name = cur_dir.relative_to(base_dir).as_posix()
        print(f" {name} ".center(30, '-'))
        if info := get_info(cur_dir):
            print(info)
    print()


def _print_named_info(header: str, entries: list[tuple[str, str]]) -> None:
    if not entries:
        return

    print()
    print(f' {header} '.center(30, '*'))
    for name, info in entries:
        print(f" {name} ".center(30, '-'))
        if info:
            print(info)
    print()


def _normalize_string_list(value: Any) -> list[str]:
    if value is None:
        return []
    if isinstance(value, str):
        items = [value]
    elif isinstance(value, list):
        items = value
    else:
        return []

    normalized: list[str] = []
    for item in items:
        if item is None:
            continue
        text = str(item).strip()
        if text:
            normalized.append(text)
    return normalized


def _definition_text(folder: Path, definition_stem: str) -> str:
    definition_file = _get_definition_file(folder, definition_stem)
    if definition_file is None:
        return ""
    return definition_file.read_text(encoding="utf-8")


def _tokenize_metadata_text(*values: Any) -> set[str]:
    combined = " ".join(
        value.strip()
        for value in (
            item
            for value in values
            for item in (_normalize_string_list(value) if isinstance(value, list) else [str(value or "")])
        )
        if value
    )
    return {
        token
        for token in re.findall(r"[a-z0-9][a-z0-9_/-]+", combined.lower())
        if len(token) >= 3 and token not in _TOKEN_STOPWORDS
    }


def _iter_skill_dirs(root: Path) -> list[Path]:
    if not root.exists():
        return []
    return sorted(
        (
            path
            for path in root.rglob("*")
            if path.is_dir() and is_skill_dir(path)
        ),
        key=lambda path: path.as_posix(),
    )


def iter_skill_dirs(root: Path) -> list[Path]:
    return _iter_skill_dirs(root)


def iter_role_dirs(root: Path) -> list[Path]:
    if not root.exists():
        return []
    return sorted(
        (
            path
            for path in root.rglob("*")
            if path.is_dir() and is_role_dir(path)
        ),
        key=lambda path: path.as_posix(),
    )


def _resolve_skill_path(skill_path: str, base_dir: Path) -> Path | None:
    if skill_path == BUILTIN_ROOT_NAME or skill_path.startswith(f"{BUILTIN_ROOT_NAME}/"):
        folder = builtin_skill_dir(skill_path)
        return folder if is_skill_dir(folder) else None

    folder = base_dir.joinpath(*skill_path.split("/"))
    return folder if is_skill_dir(folder) else None


def _skill_entry(skill_path: str, skill_dir: Path) -> tuple[str, str]:
    info = _get_folder_info(skill_dir, "skill")
    return skill_path, info


def _role_allowed_skill_paths(folder: Path) -> list[str]:
    metadata = _get_folder_metadata(folder, "role")
    return _normalize_string_list(metadata.get("allowed_skills"))


def role_inherits_parent_skills(folder: Path) -> bool:
    metadata = _get_folder_metadata(folder, "role")
    return metadata_bool(metadata, "inherit_parent_skills", default=False)


def parent_role(folder: Path, base_dir: Path) -> Path | None:
    current = folder.parent
    while current != base_dir.parent and current != current.parent:
        if is_role_dir(current):
            return current
        current = current.parent
    return None


def effective_role_skill_paths(folder: Path, base_dir: Path) -> list[str]:
    allowed: list[str] = []
    seen: set[str] = set()

    if role_inherits_parent_skills(folder):
        parent = parent_role(folder, base_dir)
        if parent is not None:
            for skill_path in effective_role_skill_paths(parent, base_dir):
                if skill_path in seen:
                    continue
                seen.add(skill_path)
                allowed.append(skill_path)

    for skill_path in _role_allowed_skill_paths(folder):
        if skill_path in seen:
            continue
        seen.add(skill_path)
        allowed.append(skill_path)

    return allowed


def _role_scope_tokens(folder: Path) -> set[str]:
    metadata = _get_folder_metadata(folder, "role")
    return _tokenize_metadata_text(
        metadata.get("name"),
        metadata.get("description"),
        metadata.get("scope"),
        _strip_yaml_frontmatter(_definition_text(folder, "role")),
    )


def _skill_match_tokens(folder: Path) -> set[str]:
    metadata = _get_folder_metadata(folder, "skill")
    return _tokenize_metadata_text(
        metadata.get("name"),
        metadata.get("description"),
        metadata.get("tags"),
        metadata.get("use_when"),
        _strip_yaml_frontmatter(_definition_text(folder, "skill")),
    )


def _matches_tree_glob(path: Path, root: Path, glob: str) -> bool:
    return path.relative_to(root).match(glob)


def _is_excluded_tree_path(path: Path, root: Path, exclude: tuple[str, ...]) -> bool:
    relative_path = path.relative_to(root).as_posix()
    return any(
        fnmatch(path.name, pattern) or fnmatch(relative_path, pattern)
        for pattern in exclude
    )


def _get_git_ignored_paths(root: Path) -> set[str]:
    try:
        repo_root_text = subprocess.check_output(
            ["git", "-C", str(root), "rev-parse", "--show-toplevel"],
            stderr=subprocess.DEVNULL,
            text=True,
        ).strip()
    except (OSError, subprocess.CalledProcessError):
        return set()

    repo_root = Path(repo_root_text)
    try:
        relative_root = root.relative_to(repo_root)
    except ValueError:
        return set()

    pathspec = relative_root.as_posix()
    if not pathspec:
        pathspec = "."

    try:
        output = subprocess.check_output(
            [
                "git",
                "-C",
                str(repo_root),
                "ls-files",
                "--ignored",
                "--exclude-standard",
                "--others",
                "--directory",
                pathspec,
            ],
            stderr=subprocess.DEVNULL,
            text=True,
        )
    except (OSError, subprocess.CalledProcessError):
        return set()

    ignored: set[str] = set()
    prefix = "" if pathspec == "." else f"{pathspec.rstrip('/')}/"
    for line in output.splitlines():
        normalized = line.rstrip("/")
        if prefix and normalized.startswith(prefix):
            normalized = normalized.removeprefix(prefix)
        ignored.add(normalized)
    return ignored


def _is_git_ignored_tree_path(path: Path, root: Path, ignored_paths: set[str]) -> bool:
    relative_path = path.relative_to(root).as_posix()
    for ignored in ignored_paths:
        if relative_path == ignored or relative_path.startswith(f"{ignored}/"):
            return True
    return False


def _collect_tree_entries(
        root: Path,
        folder: Path,
        glob: str,
        max_levels: int | None,
        level: int,
        exclude: tuple[str, ...],
        ignored_paths: set[str],
) -> list[tuple[Path, list[tuple[Path, list]]]]:
    entries: list[tuple[Path, list[tuple[Path, list]]]] = []
    children = sorted(folder.iterdir(), key=lambda path: (not path.is_dir(), path.name.lower(), path.name))

    for child in children:
        if _is_excluded_tree_path(child, root, exclude):
            continue
        if ignored_paths and _is_git_ignored_tree_path(child, root, ignored_paths):
            continue

        if child.is_dir():
            if max_levels is not None and level > max_levels:
                continue

            descendants: list[tuple[Path, list[tuple[Path, list]]]] = []
            if max_levels is None or level < max_levels:
                descendants = _collect_tree_entries(root, child, glob, max_levels, level + 1, exclude, ignored_paths)

            if descendants or glob == "*":
                entries.append((child, descendants))
            continue

        if max_levels is not None and level > max_levels:
            continue
        if _matches_tree_glob(child, root, glob):
            entries.append((child, []))

    return entries


def _print_tree_entries(entries: list[tuple[Path, list[tuple[Path, list]]]], prefix: str) -> None:
    for index, (path, children) in enumerate(entries):
        is_last = index == len(entries) - 1
        branch = "\\-- " if is_last else "|-- "
        extension = "    " if is_last else "|   "
        print(f"{prefix}{branch}{path.name}")
        if children:
            _print_tree_entries(children, prefix + extension)


def print_directory_tree(
        root: Path,
        glob: str = "*",
        max_levels: int | None = None,
        exclude: tuple[str, ...] = (".*", "_*"),
        use_gitignore: bool = True,
        relative_to: Path | None = None,
) -> None:
    root = root.resolve()
    header = root.name or root.as_posix()
    if relative_to is not None:
        header = root.relative_to(relative_to.resolve()).as_posix()

    print(header)
    ignored_paths = _get_git_ignored_paths(root) if use_gitignore else set()
    _print_tree_entries(
        _collect_tree_entries(root, root, glob, max_levels, 1, exclude, ignored_paths),
        "",
    )
    print()


def list_roles(folder: Path, base_dir: Path, ignore: list[str]):
    _print_info(
        'Team Members',
        folder,
        base_dir,
        ignore,
        is_role_dir,
        lambda role_dir: _get_folder_info(role_dir, "role"),
    )


def list_skills(folder: Path, base_dir: Path, ignore: list[str]):
    effective_ignore = list(ignore)
    entries: list[tuple[str, str]] = []
    if folder == base_dir and not _is_under_builtin_root(folder):
        effective_ignore.append(BUILTIN_ROOT_NAME)

    if folder.exists():
        for skill_dir in sorted(
            (
                path
                for path in folder.iterdir()
                if is_skill_dir(path) and path.name not in effective_ignore
            ),
            key=lambda path: path.name,
        ):
            name = skill_dir.relative_to(base_dir).as_posix()
            entries.append((name, _get_folder_info(skill_dir, "skill")))

    if folder == base_dir and not _is_under_builtin_root(folder) and has_builtin_skill(BUILTIN_ROOT_NAME):
        entries.append((BUILTIN_ROOT_NAME, _builtin_root_info()))

    _print_named_info('Skills', entries)


def list_role_skills(folder: Path, base_dir: Path, ignore: list[str]):
    allowed_skill_paths = effective_role_skill_paths(folder, base_dir)
    if not allowed_skill_paths:
        list_skills(folder, base_dir, ignore)
        return

    entries: list[tuple[str, str]] = []
    missing: list[tuple[str, str]] = []
    for skill_path in allowed_skill_paths:
        skill_dir = _resolve_skill_path(skill_path, base_dir)
        if skill_dir is None:
            missing.append((skill_path, "Configured in this role but not found."))
            continue
        entries.append(_skill_entry(skill_path, skill_dir))

    _print_named_info("Skills", entries)
    _print_named_info("Missing Skills", missing)


def recommend_skills_for_role(folder: Path, base_dir: Path, *, limit: int = 5):
    _print_named_info("Recommended Skills", recommended_skill_entries_for_role(folder, base_dir, limit=limit))


def recommended_skill_entries_for_role(folder: Path, base_dir: Path, *, limit: int = 5) -> list[tuple[str, str]]:
    role_tokens = _role_scope_tokens(folder)
    if not role_tokens:
        return []

    allowed = set(effective_role_skill_paths(folder, base_dir))
    candidates: list[tuple[int, str, str]] = []
    skill_roots = [base_dir]
    builtin_root = builtin_agents_root()
    if builtin_root != base_dir:
        skill_roots.append(builtin_root)

    for skill_root in skill_roots:
        for skill_dir in _iter_skill_dirs(skill_root):
            if skill_root == builtin_root:
                skill_path = f"{BUILTIN_ROOT_NAME}/{skill_dir.relative_to(skill_root).as_posix()}"
            else:
                skill_path = skill_dir.relative_to(base_dir).as_posix()

            if skill_path in allowed or skill_path == BUILTIN_ROOT_NAME:
                continue

            overlap = sorted(role_tokens & _skill_match_tokens(skill_dir))
            if not overlap:
                continue

            score = len(overlap)
            info = _get_folder_info(skill_dir, "skill")
            reason = ", ".join(overlap[:4])
            body = info if info else "Potentially useful for this role."
            candidates.append((score, skill_path, f"{body}\nMatched scope: {reason}"))

    candidates.sort(key=lambda item: (-item[0], item[1]))
    return [(path, info) for _, path, info in candidates[:limit]]


def list_tools(folder: Path, base_dir: Path, ignore: list[str]):
    _print_info('Tools', folder, base_dir, ignore + ['load.py'], _is_py_file, lambda f: '')
    # TODO - get usage from py file


def explain_skills():
    _print_block(get_template('explain_skills.md'))


def explain_roles():
    _print_block(get_template('explain_roles.md'))

def explain_tools():
    _print_block(get_template('explain_tools.md'))
