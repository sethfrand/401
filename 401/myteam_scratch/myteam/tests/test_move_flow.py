from __future__ import annotations

from pathlib import Path


def test_move_existing_role_directory(run_myteam, initialized_project: Path):
    run_myteam(initialized_project, "new", "role", "developer")

    result = run_myteam(initialized_project, "move", "developer", "engineer/backend")

    assert result.exit_code == 0
    assert not (initialized_project / ".myteam" / "developer").exists()
    assert (initialized_project / ".myteam" / "engineer" / "backend" / "role.md").exists()


def test_move_missing_path_fails(run_myteam, initialized_project: Path):
    result = run_myteam(initialized_project, "move", "missing", "somewhere")

    assert result.exit_code == 1
    assert "not found" in result.stderr


def test_move_existing_destination_fails(run_myteam, initialized_project: Path):
    run_myteam(initialized_project, "new", "role", "developer")
    run_myteam(initialized_project, "new", "role", "engineer/backend")

    result = run_myteam(initialized_project, "move", "developer", "engineer/backend")

    assert result.exit_code == 1
    assert "already exists" in result.stderr
    assert (initialized_project / ".myteam" / "developer" / "role.md").exists()
