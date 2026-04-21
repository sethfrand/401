# tests/test_protocol.py
import json
import pytest
from tron.protocol import (
    write_decision,
    read_pending_decisions,
    read_task_ledger,
    write_worker_spec,
    read_worker_spec,
)


@pytest.fixture
def tmp_dirs(tmp_path):
    decisions_dir = tmp_path / "decisions"
    specs_dir = tmp_path / "specs"
    decisions_dir.mkdir()
    specs_dir.mkdir()
    return {"decisions": str(decisions_dir), "specs": str(specs_dir), "base": str(tmp_path)}


class TestDecisions:
    def test_write_and_read_decision(self, tmp_dirs):
        decision = {"action": "spawn_worker", "worker_id": "w-1"}
        write_decision(tmp_dirs["decisions"], decision)
        pending = read_pending_decisions(tmp_dirs["decisions"])
        assert len(pending) == 1
        assert pending[0]["action"] == "spawn_worker"

    def test_decisions_cleared_after_read(self, tmp_dirs):
        write_decision(tmp_dirs["decisions"], {"action": "test"})
        read_pending_decisions(tmp_dirs["decisions"])
        assert read_pending_decisions(tmp_dirs["decisions"]) == []

    def test_multiple_decisions(self, tmp_dirs):
        write_decision(tmp_dirs["decisions"], {"action": "a"})
        write_decision(tmp_dirs["decisions"], {"action": "b"})
        pending = read_pending_decisions(tmp_dirs["decisions"])
        assert len(pending) == 2


class TestTaskLedger:
    def test_read_nonexistent_ledger(self, tmp_dirs):
        ledger = read_task_ledger(tmp_dirs["base"] + "/ledger.json")
        assert ledger is None

    def test_read_valid_ledger(self, tmp_dirs):
        path = tmp_dirs["base"] + "/ledger.json"
        data = {"objective": "Test", "tasks": [], "current_task": 0, "total_tasks": 0}
        with open(path, "w") as f:
            json.dump(data, f)
        ledger = read_task_ledger(path)
        assert ledger["objective"] == "Test"


class TestWorkerSpecs:
    def test_write_and_read_spec(self, tmp_dirs):
        spec = {"id": "w-1", "type": "claude-max", "repo": "/tmp"}
        write_worker_spec(tmp_dirs["specs"], spec)
        read = read_worker_spec(tmp_dirs["specs"], "w-1")
        assert read is not None
        assert read["type"] == "claude-max"

    def test_read_nonexistent_spec(self, tmp_dirs):
        assert read_worker_spec(tmp_dirs["specs"], "nope") is None
