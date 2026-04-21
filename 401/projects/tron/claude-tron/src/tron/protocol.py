# src/tron/protocol.py
"""File-based communication protocol between daemon and brain."""

from __future__ import annotations

import json
import logging
import os
import threading
import time
from pathlib import Path

logger = logging.getLogger("tron.protocol")

_counter = 0
_counter_lock = threading.Lock()


def write_decision(decisions_dir: str, decision: dict) -> str:
    """Write a decision file. Returns the file path."""
    global _counter
    Path(decisions_dir).mkdir(parents=True, exist_ok=True)
    with _counter_lock:
        _counter += 1
        seq = _counter
    filename = f"{int(time.time() * 1000)}_{seq}.json"
    path = os.path.join(decisions_dir, filename)
    with open(path, "w") as f:
        json.dump(decision, f)
    return path


def read_pending_decisions(decisions_dir: str) -> list[dict]:
    """Read and delete all pending decision files. Returns list of decisions."""
    Path(decisions_dir).mkdir(parents=True, exist_ok=True)
    decisions = []
    for filename in sorted(os.listdir(decisions_dir)):
        if not filename.endswith(".json"):
            continue
        path = os.path.join(decisions_dir, filename)
        try:
            with open(path) as f:
                decisions.append(json.load(f))
            os.remove(path)
        except (json.JSONDecodeError, OSError) as e:
            logger.warning(f"Failed to read decision {filename}: {e}")
    return decisions


def read_task_ledger(path: str) -> dict | None:
    """Read the task ledger file. Returns None if not found."""
    try:
        with open(path) as f:
            return json.load(f)
    except (FileNotFoundError, json.JSONDecodeError):
        return None


def write_worker_spec(specs_dir: str, spec: dict) -> str:
    """Write a worker spec file. Returns the file path."""
    Path(specs_dir).mkdir(parents=True, exist_ok=True)
    worker_id = spec["id"]
    path = os.path.join(specs_dir, f"{worker_id}.json")
    with open(path, "w") as f:
        json.dump(spec, f)
    return path


def read_worker_spec(specs_dir: str, worker_id: str) -> dict | None:
    """Read a worker spec file. Returns None if not found."""
    path = os.path.join(specs_dir, f"{worker_id}.json")
    try:
        with open(path) as f:
            return json.load(f)
    except (FileNotFoundError, json.JSONDecodeError):
        return None
