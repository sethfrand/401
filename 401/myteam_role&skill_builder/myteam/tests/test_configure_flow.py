from __future__ import annotations

from pathlib import Path


def _mock_inputs(monkeypatch, answers: list[str]) -> None:
    remaining = iter(answers)
    monkeypatch.setattr("builtins.input", lambda _prompt="": next(remaining))


def test_new_role_guided_writes_role_metadata(run_myteam, run_myteam_inprocess, initialized_project: Path, monkeypatch):
    run_myteam(initialized_project, "new", "skill", "python/testing")
    _mock_inputs(
        monkeypatch,
        [
            "Developer",
            "Implements product changes",
            "Build features and verify behavior.",
            "y",
            "python/testing",
            "y",
        ],
    )

    result = run_myteam_inprocess(initialized_project, "new", "role", "developer", "--guided=True")

    assert result.exit_code == 0
    role_md = (initialized_project / ".myteam" / "developer" / "role.md").read_text(encoding="utf-8")
    assert "name: Developer" in role_md
    assert "description: Implements product changes" in role_md
    assert "scope: Build features and verify behavior." in role_md
    assert "inherit_parent_skills: true" in role_md
    assert "- python/testing" in role_md
    assert "## Role" in role_md
    assert "You are the Developer role." in role_md
    assert "You are accountable for the quality, correctness, and completeness" in role_md
    assert "Using approved skills when helpful: python/testing" in role_md
    assert "When delivering completed work, include:" in role_md


def test_configure_role_can_keep_manual_body(
    run_myteam,
    run_myteam_inprocess,
    initialized_project: Path,
    monkeypatch,
):
    run_myteam(initialized_project, "new", "role", "developer")
    _mock_inputs(
        monkeypatch,
        [
            "Developer",
            "Implements product changes",
            "Build features and verify behavior.",
            "n",
            "",
            "n",
            "Custom role body",
        ],
    )

    result = run_myteam_inprocess(initialized_project, "configure", "role", "developer")

    assert result.exit_code == 0
    role_md = (initialized_project / ".myteam" / "developer" / "role.md").read_text(encoding="utf-8")
    assert "Custom role body" in role_md


def test_configure_role_reprompts_on_unknown_skill_path(
    run_myteam,
    run_myteam_inprocess,
    initialized_project: Path,
    monkeypatch,
):
    run_myteam(initialized_project, "new", "role", "developer")
    run_myteam(initialized_project, "new", "skill", "changelog")
    _mock_inputs(
        monkeypatch,
        [
            "Developer",
            "Implements product changes",
            "Build features and verify behavior.",
            "n",
            "changlog",
            "changelog",
            "n",
            "Custom role body",
        ],
    )

    result = run_myteam_inprocess(initialized_project, "configure", "role", "developer")

    assert result.exit_code == 0
    assert "Unknown skill path: changlog" in result.stderr
    assert "did you mean: changelog" in result.stderr.lower()
    assert "Available skills:" in result.stderr
    role_md = (initialized_project / ".myteam" / "developer" / "role.md").read_text(encoding="utf-8")
    assert "- changelog" in role_md


def test_configure_skill_assigns_skill_to_selected_roles(
    run_myteam,
    run_myteam_inprocess,
    initialized_project: Path,
    monkeypatch,
):
    run_myteam(initialized_project, "new", "role", "developer")
    run_myteam(initialized_project, "new", "role", "qa")
    run_myteam(initialized_project, "new", "skill", "python/testing")
    _mock_inputs(
        monkeypatch,
        [
            "Python Testing",
            "Testing guidance",
            "python, testing",
            "writing tests, debugging failures",
            "developer",
            "Use this skill when you need tests.",
        ],
    )

    result = run_myteam_inprocess(initialized_project, "configure", "skill", "python/testing")

    assert result.exit_code == 0
    skill_md = (initialized_project / ".myteam" / "python" / "testing" / "skill.md").read_text(encoding="utf-8")
    assert "name: Python Testing" in skill_md
    assert "description: Testing guidance" in skill_md
    assert "- python" in skill_md
    assert "- writing tests" in skill_md

    developer_md = (initialized_project / ".myteam" / "developer" / "role.md").read_text(encoding="utf-8")
    qa_md = (initialized_project / ".myteam" / "qa" / "role.md").read_text(encoding="utf-8")
    assert "- python/testing" in developer_md
    assert "- python/testing" not in qa_md
