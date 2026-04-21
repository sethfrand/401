from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path


@dataclass(frozen=True)
class Config:
    data_dir: Path
    host: str
    port: int
    # Auth modes:
    # - "users": multi-user username/password + sessions (default)
    # - "token": legacy shared token mode (OFFBRAND_DRIVE_TOKEN)
    # - "disabled": no auth (intended only for local sandbox preview)
    auth_mode: str
    token: str | None
    # One-time bootstrap protection for /setup. Strongly recommended when the
    # server is reachable beyond localhost (for example over a tailnet).
    setup_token: str | None
    db_path: Path
    session_ttl_seconds: int
    # When true, session/token cookies include the Secure attribute.
    cookie_secure: bool
    max_upload_bytes: int
    max_text_bytes: int
    # Extra guardrails for local preview mode. This is not an auth system; it is
    # a best-effort footgun reducer for accidental exposure.
    sandbox: bool = False
    sandbox_allowed_hosts: tuple[str, ...] = ("localhost", "127.0.0.1", "[::1]")


def _parse_bool(raw: str | None) -> bool:
    return (raw or "").strip().lower() in ("1", "true", "yes", "y", "on")


def load_config() -> Config:
    data_dir = Path(os.environ.get("OFFBRAND_DRIVE_DATA_DIR", "data")).expanduser()
    host = os.environ.get("OFFBRAND_DRIVE_HOST", "127.0.0.1")
    port = int(os.environ.get("OFFBRAND_DRIVE_PORT", "8080"))
    auth_mode = (os.environ.get("OFFBRAND_DRIVE_AUTH_MODE") or "users").strip().lower()
    if auth_mode not in ("users", "token", "disabled"):
        auth_mode = "users"

    token = os.environ.get("OFFBRAND_DRIVE_TOKEN") or None
    setup_token = os.environ.get("OFFBRAND_DRIVE_SETUP_TOKEN") or None
    db_path = Path(os.environ.get("OFFBRAND_DRIVE_DB_PATH") or (data_dir / "offbrand_drive.sqlite3")).expanduser()
    session_ttl_seconds = int(os.environ.get("OFFBRAND_DRIVE_SESSION_TTL_SECONDS") or str(7 * 24 * 60 * 60))
    cookie_secure = _parse_bool(os.environ.get("OFFBRAND_DRIVE_COOKIE_SECURE"))

    # Keep limits conservative for v1; can be overridden later if needed.
    max_upload_bytes = int(os.environ.get("OFFBRAND_DRIVE_MAX_UPLOAD_BYTES", str(250 * 1024 * 1024)))
    max_text_bytes = int(os.environ.get("OFFBRAND_DRIVE_MAX_TEXT_BYTES", str(2 * 1024 * 1024)))

    sandbox = _parse_bool(os.environ.get("OFFBRAND_DRIVE_SANDBOX"))
    hosts_raw = os.environ.get("OFFBRAND_DRIVE_SANDBOX_ALLOWED_HOSTS")
    if hosts_raw:
        sandbox_allowed_hosts = tuple(h.strip().lower() for h in hosts_raw.split(",") if h.strip())
    else:
        sandbox_allowed_hosts = Config.sandbox_allowed_hosts

    return Config(
        data_dir=data_dir,
        host=host,
        port=port,
        auth_mode=auth_mode,
        token=token,
        setup_token=setup_token,
        db_path=db_path,
        session_ttl_seconds=session_ttl_seconds,
        cookie_secure=cookie_secure,
        max_upload_bytes=max_upload_bytes,
        max_text_bytes=max_text_bytes,
        sandbox=sandbox,
        sandbox_allowed_hosts=sandbox_allowed_hosts,
    )
