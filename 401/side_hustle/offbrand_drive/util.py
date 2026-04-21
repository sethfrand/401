from __future__ import annotations

import json
from datetime import datetime, timezone


def utc_iso(ts: float | None) -> str | None:
    if ts is None:
        return None
    return datetime.fromtimestamp(ts, tz=timezone.utc).isoformat()


def json_bytes(obj: object) -> bytes:
    return (json.dumps(obj, ensure_ascii=True, separators=(",", ":")) + "\n").encode("utf-8")


def guess_is_text(name: str, data: bytes) -> bool:
    # Heuristic: allow UTF-8 decodable content without NUL bytes.
    if b"\x00" in data:
        return False
    try:
        data.decode("utf-8")
        return True
    except UnicodeDecodeError:
        return False


def is_markdown(name: str) -> bool:
    lower = name.lower()
    return lower.endswith(".md") or lower.endswith(".markdown")

