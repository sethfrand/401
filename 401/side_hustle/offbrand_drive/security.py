from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path


class BadPath(ValueError):
    pass


@dataclass(frozen=True)
class ResolvedPath:
    rel: str
    abs: Path


def _normalize_rel(rel: str) -> str:
    rel = (rel or "").strip()
    rel = rel.replace("\\", "/")
    while rel.startswith("/"):
        rel = rel[1:]
    # Collapse consecutive slashes
    while "//" in rel:
        rel = rel.replace("//", "/")
    if rel in ("", "."):
        return ""
    return rel


def resolve_under_root(root: Path, rel: str) -> ResolvedPath:
    """
    Resolve a user-provided relative path under `root` safely.

    Rejects path traversal and absolute paths. Returns an absolute path guaranteed
    to be within `root` after normalization.
    """
    root = root.resolve()
    rel = _normalize_rel(rel)

    # Disallow traversal segments explicitly before hitting filesystem resolution.
    if rel == ".." or rel.startswith("../") or "/../" in f"/{rel}/" or rel.endswith("/.."):
        raise BadPath("path traversal is not allowed")

    # Ensure the joined path stays under root.
    candidate = (root / rel).resolve()
    try:
        candidate.relative_to(root)
    except ValueError as e:
        raise BadPath("path escapes storage root") from e

    return ResolvedPath(rel=rel, abs=candidate)

