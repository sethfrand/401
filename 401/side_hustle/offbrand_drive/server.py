from __future__ import annotations

import base64
import hmac
import json
import os
import shutil
import sys
import time
from http import HTTPStatus
from http.cookies import SimpleCookie
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, quote, urlparse

from .config import load_config
from .auth import hash_password, new_session_token, token_digest, verify_password
from .db import (
    Share,
    User,
    clear_login_failures,
    connect as db_connect,
    create_session,
    create_share,
    create_user,
    delete_session,
    get_share,
    get_user_by_username,
    get_user_by_username_simple,
    init_db,
    list_incoming_shares,
    list_outgoing_shares,
    list_users,
    note_login_failure,
    revoke_share,
    session_user,
    user_count,
)
from .security import BadPath, resolve_under_root
from .ui import (
    admin_page,
    browse_page,
    edit_page,
    help_page,
    login,
    new_page,
    setup_page,
    shared_browse_page,
    shared_index_page,
    view_page,
)
from .util import guess_is_text, is_markdown, json_bytes, utc_iso


STATIC_ROOT = Path(__file__).resolve().parent / "static"

_DUMMY_PW_HASH = hash_password("not-the-password")


def _split_host_header(host: str) -> str:
    """
    Return the host portion of a Host header, normalized to lowercase.

    Examples:
    - "localhost:8080" -> "localhost"
    - "127.0.0.1:8080" -> "127.0.0.1"
    - "[::1]:8080" -> "[::1]"
    """
    host = (host or "").strip().lower()
    if host.startswith("["):
        end = host.find("]")
        if end != -1:
            return host[: end + 1]
        return host
    return host.split(":", 1)[0]


def _is_loopback_bind(host: str) -> bool:
    host = (host or "").strip().lower()
    return host in ("127.0.0.1", "::1", "localhost")


def _validate_name_component(name: str, *, what: str) -> str:
    """
    Validate a single path component (filename/folder name).

    We keep this conservative to avoid:
    - path separator tricks
    - control characters (including newlines) that can break headers/logs
    """
    name = (name or "").strip()
    if not name or name in (".", ".."):
        raise ValueError(f"bad {what} name")
    if "/" in name or "\\" in name:
        raise ValueError(f"bad {what} name")
    for ch in name:
        o = ord(ch)
        if o < 32 or o == 127:
            raise ValueError(f"bad {what} name")
    return name


def _normalize_rel_path(rel: str) -> str:
    rel = (rel or "").strip().replace("\\", "/")
    while rel.startswith("/"):
        rel = rel[1:]
    while "//" in rel:
        rel = rel.replace("//", "/")
    if rel in ("", "."):
        return ""
    # Avoid trailing slash ambiguity.
    if rel.endswith("/"):
        rel = rel.rstrip("/")
    return rel


def _validate_rel_path(rel: str, *, allow_empty: bool) -> str:
    """
    Validate a relative path string intended to address something under the drive root.

    We validate each segment using the same conservative rules as uploads/mkdir.
    This prevents creating or targeting names with control characters via endpoints
    like /api/save and /api/move.
    """
    rel = _normalize_rel_path(rel)
    if not rel:
        if allow_empty:
            return ""
        raise ValueError("path required")
    parts = [p for p in rel.split("/") if p]
    for p in parts:
        _validate_name_component(p, what="path")
    return "/".join(parts)


def _validate_username(username: str) -> str:
    username = (username or "").strip()
    if not username:
        raise ValueError("missing username")
    if len(username) > 64:
        raise ValueError("username too long")
    for ch in username:
        o = ord(ch)
        if o < 32 or o == 127:
            raise ValueError("bad username")
        if ch in ('"', "'", "\\", "/", " "):
            raise ValueError("bad username")
    return username


def _read_static(name: str) -> tuple[bytes, str]:
    path = (STATIC_ROOT / name).resolve()
    # Prevent escaping static root.
    path.relative_to(STATIC_ROOT.resolve())
    data = path.read_bytes()
    if name.endswith(".css"):
        return data, "text/css; charset=utf-8"
    if name.endswith(".js"):
        return data, "text/javascript; charset=utf-8"
    return data, "application/octet-stream"


def _cookie_get(handler: BaseHTTPRequestHandler, key: str) -> str | None:
    raw = handler.headers.get("Cookie")
    if not raw:
        return None
    c = SimpleCookie()
    c.load(raw)
    morsel = c.get(key)
    if not morsel:
        return None
    return morsel.value


def _cookie_set(handler: BaseHTTPRequestHandler, key: str, value: str, *, secure: bool) -> None:
    # HttpOnly keeps it out of JS; SameSite=Lax is enough for this app.
    s = f"{key}={value}; Path=/; HttpOnly; SameSite=Lax"
    if secure:
        s += "; Secure"
    handler.send_header(
        "Set-Cookie",
        s,
    )

def _cookie_clear(handler: BaseHTTPRequestHandler, key: str, *, secure: bool) -> None:
    s = f"{key}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0"
    if secure:
        s += "; Secure"
    handler.send_header(
        "Set-Cookie",
        s,
    )


def _safe_content_disposition_filename(name: str) -> tuple[str, str]:
    # Keep the quoted filename ASCII-ish and avoid breaking quoted-string parsing.
    ascii_fallback = "".join((c if 32 <= ord(c) < 127 else "_") for c in (name or "download"))
    ascii_fallback = ascii_fallback.replace("\\", "_").replace('"', "_").strip()
    if not ascii_fallback or ascii_fallback in (".", ".."):
        ascii_fallback = "download"
    return ascii_fallback, quote(name or "download", safe="")


def _auth_token(handler: BaseHTTPRequestHandler) -> str | None:
    # 1) Authorization header
    auth = handler.headers.get("Authorization", "")
    if auth.lower().startswith("bearer "):
        return auth.split(" ", 1)[1].strip() or None
    # 2) Cookie
    tok = _cookie_get(handler, "od_token")
    if tok:
        try:
            return base64.urlsafe_b64decode(tok.encode("ascii") + b"===").decode("utf-8")
        except Exception:
            return None
    # 3) Query param (useful for quick testing)
    q = parse_qs(urlparse(handler.path).query)
    if "token" in q and q["token"]:
        return q["token"][0]
    return None


def _session_token(handler: BaseHTTPRequestHandler) -> str | None:
    # 1) Authorization header
    auth = handler.headers.get("Authorization", "")
    if auth.lower().startswith("bearer "):
        return auth.split(" ", 1)[1].strip() or None
    # 2) Cookie (raw token)
    tok = _cookie_get(handler, "od_sess")
    return tok or None


class OffbrandHandler(BaseHTTPRequestHandler):
    server_version = "OffbrandDrive/0.1"

    def _cfg(self):
        return self.server.cfg  # type: ignore[attr-defined]

    def _db(self):
        return db_connect(self._cfg().db_path)

    def _users_mode(self) -> bool:
        return (self._cfg().auth_mode or "").lower() == "users"

    def _setup_token_required(self) -> bool:
        cfg = self._cfg()
        if (cfg.auth_mode or "").lower() != "users":
            return False
        if getattr(cfg, "setup_token", None):
            return True
        return not _is_loopback_bind(cfg.host)

    def _setup_locked(self) -> bool:
        cfg = self._cfg()
        return bool(self._setup_token_required() and not getattr(cfg, "setup_token", None))

    def _needs_setup(self) -> bool:
        cfg = self._cfg()
        if (cfg.auth_mode or "").lower() != "users":
            return False
        if hasattr(self, "_cached_user_count"):
            return getattr(self, "_cached_user_count") == 0
        con = self._db()
        try:
            n = user_count(con)
        finally:
            con.close()
        setattr(self, "_cached_user_count", n)
        return n == 0

    def _current_user(self) -> User | None:
        if not self._users_mode():
            return None
        if hasattr(self, "_cached_user"):
            return getattr(self, "_cached_user")
        tok = _session_token(self)
        if not tok:
            setattr(self, "_cached_user", None)
            return None
        con = self._db()
        try:
            u = session_user(con, token_hash=token_digest(tok))
        finally:
            con.close()
        setattr(self, "_cached_user", u)
        return u

    def _root(self) -> Path:
        cfg = self._cfg()
        mode = (cfg.auth_mode or "").lower()
        if mode == "users":
            u = self._current_user()
            # Only call after auth enforcement.
            if not u:
                return cfg.data_dir / "__unauthorized__"
            return cfg.data_dir / "users" / str(u.id)
        return cfg.data_dir

    def _require_auth(self) -> bool:
        cfg = self._cfg()
        mode = (cfg.auth_mode or "").lower()
        if mode == "disabled":
            return True
        if mode == "token":
            tok = cfg.token
            if not tok:
                # Token mode requires a configured token. Use auth_mode=disabled
                # explicitly for local sandbox preview.
                return False
            provided = _auth_token(self)
            return provided == tok
        # users mode
        return self._current_user() is not None

    def _require_admin(self) -> bool:
        u = self._current_user()
        return bool(u and u.is_admin)

    def _send_security_headers(self) -> None:
        # Minimal baseline hardening. CSP is intentionally not set because the UI
        # uses a small inline boot script.
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Referrer-Policy", "no-referrer")

    def _sandbox_guard(self) -> bool:
        """
        Best-effort footgun reducer for local sandbox preview.

        In sandbox mode, reject requests whose Host header isn't one of the
        configured allowed local hostnames.
        """
        cfg = self._cfg()
        if not getattr(cfg, "sandbox", False):
            return True

        host_hdr = self.headers.get("Host", "")
        host = _split_host_header(host_hdr)
        allowed = {h.lower() for h in (getattr(cfg, "sandbox_allowed_hosts", ()) or ())}
        if host and host in allowed:
            return True

        self.send_response(HTTPStatus.FORBIDDEN)
        self._send_security_headers()
        self.send_header("Content-Type", "text/plain; charset=utf-8")
        body = b"sandbox mode: host not allowed\n"
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)
        return False

    def _send_bytes(self, status: int, data: bytes, content_type: str) -> None:
        self.send_response(status)
        self._send_security_headers()
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)

    def _send_json(self, status: int, payload: dict) -> None:
        self._send_bytes(status, json_bytes(payload), "application/json; charset=utf-8")

    def _send_unauthorized(self) -> None:
        self._send_json(HTTPStatus.UNAUTHORIZED, {"ok": False, "error": "unauthorized"})

    def _read_json(self, *, limit: int = 2 * 1024 * 1024) -> dict:
        length = int(self.headers.get("Content-Length") or "0")
        if length <= 0:
            return {}
        if length > limit:
            raise ValueError("request body too large")
        raw = self.rfile.read(length)
        return json.loads(raw.decode("utf-8"))

    def _read_form(self, *, limit: int = 64 * 1024) -> dict[str, str]:
        # Minimal application/x-www-form-urlencoded for login.
        length = int(self.headers.get("Content-Length") or "0")
        if length > limit:
            raise ValueError("form too large")
        raw = self.rfile.read(length).decode("utf-8", errors="replace")
        return {k: (v[0] if v else "") for k, v in parse_qs(raw).items()}

    def _resolve(self, rel: str):
        return resolve_under_root(self._root(), rel)

    def _require_users_mode(self) -> bool:
        if not self._users_mode():
            self.send_error(HTTPStatus.NOT_FOUND)
            return False
        return True

    def _share_for_recipient(self, share_id: int) -> Share | None:
        """
        Fetch a share and ensure it belongs to the current user (as recipient).
        """
        if not self._require_users_mode():
            return None
        u = self._current_user()
        if not u:
            return None
        con = self._db()
        try:
            s = get_share(con, share_id=share_id)
        finally:
            con.close()
        if not s or s.revoked_at is not None:
            return None
        if int(s.target_id) != int(u.id):
            return None
        return s

    def _share_root_abs(self, s: Share) -> Path:
        cfg = self._cfg()
        owner_root = (cfg.data_dir / "users" / str(s.owner_id)).resolve()
        return resolve_under_root(owner_root, s.root_rel).abs

    def _resolve_shared(self, s: Share, rel: str, *, allow_empty: bool):
        # Resolve rel under the share root (not just under the owner's drive root).
        share_root = self._share_root_abs(s)
        rel = _validate_rel_path(rel, allow_empty=allow_empty)
        return resolve_under_root(share_root, rel)

    def _share_allows_write(self, s: Share) -> bool:
        return (s.perm or "").strip().lower() == "rw"

    def log_message(self, fmt: str, *args) -> None:
        # Keep logs readable.
        sys.stderr.write("%s - - [%s] %s\n" % (self.address_string(), self.log_date_time_string(), fmt % args))

    def do_GET(self) -> None:
        if not self._sandbox_guard():
            return
        cfg = self._cfg()
        parsed = urlparse(self.path)
        path = parsed.path
        q = parse_qs(parsed.query)

        if path == "/healthz":
            # No auth: used for container health checks.
            self._send_bytes(HTTPStatus.OK, b"ok\n", "text/plain; charset=utf-8")
            return

        # Static assets
        if path.startswith("/static/"):
            name = path.removeprefix("/static/").lstrip("/")
            try:
                data, ct = _read_static(name)
            except Exception:
                self.send_error(HTTPStatus.NOT_FOUND)
                return
            self._send_bytes(HTTPStatus.OK, data, ct)
            return

        # Multi-user bootstrap: if no users exist yet, force setup before any other UI.
        if self._needs_setup():
            if path == "/setup":
                if self._setup_locked():
                    body = (
                        "setup is locked for non-local binds.\n"
                        "Set OFFBRAND_DRIVE_SETUP_TOKEN and restart, then open /setup.\n"
                    ).encode("utf-8")
                    self._send_bytes(HTTPStatus.SERVICE_UNAVAILABLE, body, "text/plain; charset=utf-8")
                    return
                self._send_bytes(
                    HTTPStatus.OK,
                    setup_page(require_setup_token=self._setup_token_required()),
                    "text/html; charset=utf-8",
                )
                return
            if path.startswith("/api/"):
                self._send_json(HTTPStatus.SERVICE_UNAVAILABLE, {"ok": False, "error": "not initialized"})
                return
            self.send_response(HTTPStatus.SEE_OTHER)
            self._send_security_headers()
            self.send_header("Location", "/setup")
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            return

        u = self._current_user()
        user_name = u.username if u else None
        is_admin = bool(u and u.is_admin)

        if path == "/logout":
            mode = (cfg.auth_mode or "").lower()
            if mode == "users":
                tok = _session_token(self)
                if tok:
                    con = self._db()
                    try:
                        delete_session(con, token_hash=token_digest(tok))
                    finally:
                        con.close()
                self.send_response(HTTPStatus.SEE_OTHER)
                self._send_security_headers()
                _cookie_clear(self, "od_sess", secure=bool(getattr(cfg, "cookie_secure", False)))
                self.send_header("Location", "/login")
                self.send_header("Cache-Control", "no-store")
                self.end_headers()
                return
            if mode == "token":
                self.send_response(HTTPStatus.SEE_OTHER)
                self._send_security_headers()
                _cookie_clear(self, "od_token", secure=bool(getattr(cfg, "cookie_secure", False)))
                self.send_header("Location", "/login")
                self.send_header("Cache-Control", "no-store")
                self.end_headers()
                return
            self.send_error(HTTPStatus.NOT_FOUND)
            return

        if path == "/help":
            if not self._require_auth():
                self._send_bytes(HTTPStatus.OK, login(self.path, mode=cfg.auth_mode), "text/html; charset=utf-8")
                return
            self._send_bytes(HTTPStatus.OK, help_page(user=user_name, is_admin=is_admin), "text/html; charset=utf-8")
            return

        if path == "/shared":
            if not self._require_auth():
                self._send_bytes(HTTPStatus.OK, login(self.path, mode=cfg.auth_mode), "text/html; charset=utf-8")
                return
            if not self._require_users_mode():
                return
            u = self._current_user()
            assert u is not None
            con = self._db()
            try:
                incoming = list_incoming_shares(con, target_user_id=u.id)
                outgoing = list_outgoing_shares(con, owner_user_id=u.id)
            finally:
                con.close()
            self._send_bytes(
                HTTPStatus.OK,
                shared_index_page(
                    incoming=incoming,
                    outgoing=outgoing,
                    user=user_name,
                    is_admin=is_admin,
                ),
                "text/html; charset=utf-8",
            )
            return

        if path == "/shared/browse":
            if not self._require_auth():
                self._send_bytes(HTTPStatus.OK, login(self.path, mode=cfg.auth_mode), "text/html; charset=utf-8")
                return
            if not self._require_users_mode():
                return
            sid_raw = (q.get("sid") or [""])[0]
            try:
                sid = int(sid_raw)
            except Exception:
                self.send_error(HTTPStatus.BAD_REQUEST)
                return
            s = self._share_for_recipient(sid)
            if not s:
                self.send_error(HTTPStatus.NOT_FOUND)
                return
            # Optional subpath inside a shared folder.
            rel = (q.get("path") or [""])[0]
            try:
                rel = _validate_rel_path(rel, allow_empty=True)
            except Exception:
                self.send_error(HTTPStatus.BAD_REQUEST)
                return
            root_abs = self._share_root_abs(s)
            if not root_abs.exists():
                self.send_error(HTTPStatus.NOT_FOUND)
                return
            if root_abs.is_file():
                # Browsing a file-share opens the file.
                self.send_response(HTTPStatus.SEE_OTHER)
                self._send_security_headers()
                self.send_header("Location", f"/shared/view?sid={sid}&path=")
                self.send_header("Cache-Control", "no-store")
                self.end_headers()
                return
            self._send_bytes(
                HTTPStatus.OK,
                shared_browse_page(
                    rel,
                    share_id=sid,
                    owner=s.owner_username,
                    perm=(s.perm or "ro"),
                    user=user_name,
                    is_admin=is_admin,
                ),
                "text/html; charset=utf-8",
            )
            return

        if path == "/shared/view":
            if not self._require_auth():
                self._send_bytes(HTTPStatus.OK, login(self.path, mode=cfg.auth_mode), "text/html; charset=utf-8")
                return
            if not self._require_users_mode():
                return
            sid_raw = (q.get("sid") or [""])[0]
            try:
                sid = int(sid_raw)
            except Exception:
                self.send_error(HTTPStatus.BAD_REQUEST)
                return
            s = self._share_for_recipient(sid)
            if not s:
                self.send_error(HTTPStatus.NOT_FOUND)
                return
            rel = (q.get("path") or [""])[0]
            try:
                resolved = self._resolve_shared(s, rel, allow_empty=True)
            except Exception:
                self.send_error(HTTPStatus.BAD_REQUEST)
                return
            if not resolved.abs.exists() or resolved.abs.is_dir():
                self.send_error(HTTPStatus.NOT_FOUND)
                return
            name = resolved.abs.name
            try:
                raw = resolved.abs.read_bytes()
            except Exception:
                self.send_error(HTTPStatus.INTERNAL_SERVER_ERROR)
                return
            too_large = len(raw) > cfg.max_text_bytes
            if too_large:
                raw = raw[: cfg.max_text_bytes]
            is_text = guess_is_text(name, raw)
            content = raw.decode("utf-8", errors="replace") if is_text else None
            kind = "text" if is_text else "binary"
            self._send_bytes(
                HTTPStatus.OK,
                view_page(
                    resolved.rel,
                    name=name,
                    kind=kind,
                    content=content,
                    too_large=too_large,
                    user=user_name,
                    is_admin=is_admin,
                    share={"id": sid, "perm": (s.perm or "ro"), "owner": s.owner_username},
                ),
                "text/html; charset=utf-8",
            )
            return

        if path == "/shared/edit":
            if not self._require_auth():
                self._send_bytes(HTTPStatus.OK, login(self.path, mode=cfg.auth_mode), "text/html; charset=utf-8")
                return
            if not self._require_users_mode():
                return
            sid_raw = (q.get("sid") or [""])[0]
            try:
                sid = int(sid_raw)
            except Exception:
                self.send_error(HTTPStatus.BAD_REQUEST)
                return
            s = self._share_for_recipient(sid)
            if not s:
                self.send_error(HTTPStatus.NOT_FOUND)
                return
            if not self._share_allows_write(s):
                self._send_bytes(HTTPStatus.FORBIDDEN, b"forbidden\n", "text/plain; charset=utf-8")
                return
            rel = (q.get("path") or [""])[0]
            try:
                resolved = self._resolve_shared(s, rel, allow_empty=True)
            except Exception:
                self.send_error(HTTPStatus.BAD_REQUEST)
                return
            if not resolved.abs.exists() or resolved.abs.is_dir():
                self.send_error(HTTPStatus.NOT_FOUND)
                return
            name = resolved.abs.name
            raw = resolved.abs.read_bytes()
            too_large = len(raw) > cfg.max_text_bytes
            if too_large:
                content = ""
            else:
                content = raw.decode("utf-8", errors="replace")
            self._send_bytes(
                HTTPStatus.OK,
                edit_page(
                    resolved.rel,
                    name=name,
                    content=content,
                    too_large=too_large,
                    user=user_name,
                    is_admin=is_admin,
                    share={"id": sid, "perm": (s.perm or "ro"), "owner": s.owner_username},
                ),
                "text/html; charset=utf-8",
            )
            return

        if path == "/login":
            if user_name:
                self.send_response(HTTPStatus.SEE_OTHER)
                self._send_security_headers()
                self.send_header("Location", "/")
                self.send_header("Cache-Control", "no-store")
                self.end_headers()
                return
            next_path = (q.get("next") or ["/"])[0]
            self._send_bytes(HTTPStatus.OK, login(next_path, mode=cfg.auth_mode), "text/html; charset=utf-8")
            return

        if path == "/setup":
            # Setup is only valid when there are 0 users; otherwise it's disabled.
            self.send_error(HTTPStatus.NOT_FOUND)
            return

        if path == "/admin":
            if not self._require_auth():
                self._send_bytes(HTTPStatus.OK, login(self.path, mode=cfg.auth_mode), "text/html; charset=utf-8")
                return
            if not self._require_admin():
                self._send_bytes(HTTPStatus.FORBIDDEN, b"forbidden\n", "text/plain; charset=utf-8")
                return
            con = self._db()
            try:
                users = [{"username": x.username, "is_admin": x.is_admin} for x in list_users(con)]
            finally:
                con.close()
            self._send_bytes(HTTPStatus.OK, admin_page(user_name or "admin", users), "text/html; charset=utf-8")
            return

        # UI pages
        if path in ("/", "/browse"):
            if not self._require_auth():
                self._send_bytes(HTTPStatus.OK, login(self.path, mode=cfg.auth_mode), "text/html; charset=utf-8")
                return
            rel = (q.get("path") or [""])[0]
            try:
                resolved = self._resolve(rel)
                resolved.abs.mkdir(parents=True, exist_ok=True)
            except BadPath:
                self.send_error(HTTPStatus.BAD_REQUEST)
                return
            self._send_bytes(
                HTTPStatus.OK,
                browse_page(resolved.rel, user=user_name, is_admin=is_admin),
                "text/html; charset=utf-8",
            )
            return

        if path == "/new":
            if not self._require_auth():
                self._send_bytes(HTTPStatus.OK, login(self.path, mode=cfg.auth_mode), "text/html; charset=utf-8")
                return
            rel = (q.get("path") or [""])[0]
            try:
                resolved = self._resolve(rel)
                resolved.abs.mkdir(parents=True, exist_ok=True)
            except BadPath:
                self.send_error(HTTPStatus.BAD_REQUEST)
                return
            self._send_bytes(
                HTTPStatus.OK,
                new_page(resolved.rel, user=user_name, is_admin=is_admin),
                "text/html; charset=utf-8",
            )
            return

        if path == "/view":
            if not self._require_auth():
                self._send_bytes(HTTPStatus.OK, login(self.path, mode=cfg.auth_mode), "text/html; charset=utf-8")
                return
            rel = (q.get("path") or [""])[0]
            try:
                resolved = self._resolve(rel)
            except BadPath:
                self.send_error(HTTPStatus.BAD_REQUEST)
                return
            if not resolved.abs.exists() or resolved.abs.is_dir():
                self.send_error(HTTPStatus.NOT_FOUND)
                return
            name = resolved.abs.name
            try:
                raw = resolved.abs.read_bytes()
            except Exception:
                self.send_error(HTTPStatus.INTERNAL_SERVER_ERROR)
                return
            too_large = len(raw) > cfg.max_text_bytes
            if too_large:
                raw = raw[: cfg.max_text_bytes]
            is_text = guess_is_text(name, raw)
            content = raw.decode("utf-8", errors="replace") if is_text else None
            kind = "text" if is_text else "binary"
            self._send_bytes(
                HTTPStatus.OK,
                view_page(
                    resolved.rel,
                    name=name,
                    kind=kind,
                    content=content,
                    too_large=too_large,
                    user=user_name,
                    is_admin=is_admin,
                ),
                "text/html; charset=utf-8",
            )
            return

        if path == "/edit":
            if not self._require_auth():
                self._send_bytes(HTTPStatus.OK, login(self.path, mode=cfg.auth_mode), "text/html; charset=utf-8")
                return
            rel = (q.get("path") or [""])[0]
            try:
                resolved = self._resolve(rel)
            except BadPath:
                self.send_error(HTTPStatus.BAD_REQUEST)
                return
            if not resolved.abs.exists() or resolved.abs.is_dir():
                self.send_error(HTTPStatus.NOT_FOUND)
                return
            name = resolved.abs.name
            raw = resolved.abs.read_bytes()
            too_large = len(raw) > cfg.max_text_bytes
            if too_large:
                content = ""
            else:
                content = raw.decode("utf-8", errors="replace")
            self._send_bytes(
                HTTPStatus.OK,
                edit_page(
                    resolved.rel,
                    name=name,
                    content=content,
                    too_large=too_large,
                    user=user_name,
                    is_admin=is_admin,
                ),
                "text/html; charset=utf-8",
            )
            return

        # API
        if path == "/api/list":
            if not self._require_auth():
                self._send_unauthorized()
                return
            rel = (q.get("path") or [""])[0]
            try:
                rel = _validate_rel_path(rel, allow_empty=True)
            except Exception:
                self._send_json(HTTPStatus.BAD_REQUEST, {"ok": False, "error": "bad path"})
                return
            try:
                resolved = self._resolve(rel)
            except BadPath:
                self._send_json(HTTPStatus.BAD_REQUEST, {"ok": False, "error": "bad path"})
                return
            resolved.abs.mkdir(parents=True, exist_ok=True)
            if not resolved.abs.is_dir():
                self._send_json(HTTPStatus.BAD_REQUEST, {"ok": False, "error": "not a directory"})
                return
            items = []
            for p in sorted(resolved.abs.iterdir(), key=lambda x: (not x.is_dir(), x.name.lower())):
                st = p.stat()
                items.append(
                    {
                        "name": p.name,
                        "type": "dir" if p.is_dir() else "file",
                        "size": st.st_size,
                        "mtime": utc_iso(st.st_mtime),
                        "isMarkdown": is_markdown(p.name),
                    }
                )
            self._send_json(HTTPStatus.OK, {"ok": True, "path": resolved.rel, "items": items})
            return

        if path == "/api/shares/incoming":
            if not self._require_auth():
                self._send_unauthorized()
                return
            if not self._require_users_mode():
                return
            u = self._current_user()
            assert u is not None
            con = self._db()
            try:
                shares = list_incoming_shares(con, target_user_id=u.id)
            finally:
                con.close()
            out = []
            for s in shares:
                # Best-effort kind; missing shares still show up but won't open.
                kind = "unknown"
                try:
                    rp = self._share_root_abs(s)
                    if rp.exists():
                        kind = "dir" if rp.is_dir() else "file"
                except Exception:
                    kind = "unknown"
                out.append(
                    {
                        "id": s.id,
                        "owner": s.owner_username,
                        "root": s.root_rel,
                        "perm": s.perm,
                        "kind": kind,
                    }
                )
            self._send_json(HTTPStatus.OK, {"ok": True, "shares": out})
            return

        if path == "/api/shares/outgoing":
            if not self._require_auth():
                self._send_unauthorized()
                return
            if not self._require_users_mode():
                return
            u = self._current_user()
            assert u is not None
            con = self._db()
            try:
                shares = list_outgoing_shares(con, owner_user_id=u.id)
            finally:
                con.close()
            out = []
            for s in shares:
                out.append(
                    {
                        "id": s.id,
                        "to": s.target_username,
                        "root": s.root_rel,
                        "perm": s.perm,
                    }
                )
            self._send_json(HTTPStatus.OK, {"ok": True, "shares": out})
            return

        if path == "/api/shared/list":
            if not self._require_auth():
                self._send_unauthorized()
                return
            if not self._require_users_mode():
                return
            sid_raw = (q.get("sid") or [""])[0]
            rel = (q.get("path") or [""])[0]
            try:
                sid = int(sid_raw)
                rel = _validate_rel_path(rel, allow_empty=True)
            except Exception:
                self._send_json(HTTPStatus.BAD_REQUEST, {"ok": False, "error": "bad request"})
                return
            s = self._share_for_recipient(sid)
            if not s:
                self._send_json(HTTPStatus.NOT_FOUND, {"ok": False, "error": "share not found"})
                return
            root_abs = self._share_root_abs(s)
            if not root_abs.exists():
                self._send_json(HTTPStatus.NOT_FOUND, {"ok": False, "error": "share missing"})
                return
            if root_abs.is_file():
                self._send_json(HTTPStatus.BAD_REQUEST, {"ok": False, "error": "not a directory"})
                return
            try:
                resolved = self._resolve_shared(s, rel, allow_empty=True)
            except Exception:
                self._send_json(HTTPStatus.BAD_REQUEST, {"ok": False, "error": "bad path"})
                return
            # Shared listing must be read-only (especially for ro shares). Do not
            # implicitly create missing directories on behalf of the recipient.
            if not resolved.abs.exists():
                self._send_json(HTTPStatus.NOT_FOUND, {"ok": False, "error": "not found"})
                return
            if not resolved.abs.is_dir():
                self._send_json(HTTPStatus.BAD_REQUEST, {"ok": False, "error": "not a directory"})
                return
            items = []
            for p in sorted(resolved.abs.iterdir(), key=lambda x: (not x.is_dir(), x.name.lower())):
                st = p.stat()
                items.append(
                    {
                        "name": p.name,
                        "type": "dir" if p.is_dir() else "file",
                        "size": st.st_size,
                        "mtime": utc_iso(st.st_mtime),
                        "isMarkdown": is_markdown(p.name),
                    }
                )
            self._send_json(
                HTTPStatus.OK,
                {
                    "ok": True,
                    "path": resolved.rel,
                    "share": {"id": s.id, "owner": s.owner_username, "perm": s.perm},
                    "items": items,
                },
            )
            return

        if path == "/api/shared/download":
            if not self._require_auth():
                self._send_unauthorized()
                return
            if not self._require_users_mode():
                return
            sid_raw = (q.get("sid") or [""])[0]
            rel = (q.get("path") or [""])[0]
            try:
                sid = int(sid_raw)
                # allow_empty so file-shares can use path=""
                rel = _validate_rel_path(rel, allow_empty=True)
            except Exception:
                self.send_error(HTTPStatus.BAD_REQUEST)
                return
            s = self._share_for_recipient(sid)
            if not s:
                self.send_error(HTTPStatus.NOT_FOUND)
                return
            try:
                resolved = self._resolve_shared(s, rel, allow_empty=True)
            except Exception:
                self.send_error(HTTPStatus.BAD_REQUEST)
                return
            if not resolved.abs.exists() or resolved.abs.is_dir():
                self.send_error(HTTPStatus.NOT_FOUND)
                return
            data = resolved.abs.read_bytes()
            fname_ascii, fname_star = _safe_content_disposition_filename(resolved.abs.name)
            self.send_response(HTTPStatus.OK)
            self._send_security_headers()
            self.send_header("Content-Type", "application/octet-stream")
            self.send_header("Content-Length", str(len(data)))
            self.send_header(
                "Content-Disposition",
                f"attachment; filename=\"{fname_ascii}\"; filename*=UTF-8''{fname_star}",
            )
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(data)
            return

        if path == "/api/download":
            if not self._require_auth():
                self._send_unauthorized()
                return
            rel = (q.get("path") or [""])[0]
            try:
                rel = _validate_rel_path(rel, allow_empty=False)
            except Exception:
                self.send_error(HTTPStatus.BAD_REQUEST)
                return
            try:
                resolved = self._resolve(rel)
            except BadPath:
                self.send_error(HTTPStatus.BAD_REQUEST)
                return
            if not resolved.abs.exists() or resolved.abs.is_dir():
                self.send_error(HTTPStatus.NOT_FOUND)
                return
            data = resolved.abs.read_bytes()
            fname_ascii, fname_star = _safe_content_disposition_filename(resolved.abs.name)
            self.send_response(HTTPStatus.OK)
            self._send_security_headers()
            self.send_header("Content-Type", "application/octet-stream")
            self.send_header("Content-Length", str(len(data)))
            self.send_header(
                "Content-Disposition",
                f"attachment; filename=\"{fname_ascii}\"; filename*=UTF-8''{fname_star}",
            )
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(data)
            return

        self.send_error(HTTPStatus.NOT_FOUND)

    def do_POST(self) -> None:
        if not self._sandbox_guard():
            return
        cfg = self._cfg()
        parsed = urlparse(self.path)
        path = parsed.path
        mode = (cfg.auth_mode or "").lower()

        if self._needs_setup():
            if path != "/setup":
                if path.startswith("/api/"):
                    self._send_json(HTTPStatus.SERVICE_UNAVAILABLE, {"ok": False, "error": "not initialized"})
                    return
                self.send_response(HTTPStatus.SEE_OTHER)
                self._send_security_headers()
                self.send_header("Location", "/setup")
                self.send_header("Cache-Control", "no-store")
                self.end_headers()
                return

        if path == "/setup":
            if mode != "users" or not self._needs_setup():
                self.send_error(HTTPStatus.NOT_FOUND)
                return
            if self._setup_locked():
                body = (
                    "setup is locked for non-local binds.\n"
                    "Set OFFBRAND_DRIVE_SETUP_TOKEN and restart, then open /setup.\n"
                ).encode("utf-8")
                self._send_bytes(HTTPStatus.SERVICE_UNAVAILABLE, body, "text/plain; charset=utf-8")
                return
            form = self._read_form()
            try:
                if self._setup_token_required():
                    expected = getattr(cfg, "setup_token", None) or ""
                    provided = form.get("setup_token", "")
                    if not expected or not hmac.compare_digest(provided, expected):
                        raise ValueError("invalid setup token")
                username = _validate_username(form.get("username", ""))
                pw = form.get("password", "")
                pw2 = form.get("password2", "")
                if not pw or len(pw) < 8:
                    raise ValueError("password too short")
                if pw != pw2:
                    raise ValueError("passwords do not match")
            except Exception as e:
                self._send_bytes(
                    HTTPStatus.OK,
                    setup_page(error=str(e), require_setup_token=self._setup_token_required()),
                    "text/html; charset=utf-8",
                )
                return

            con = self._db()
            ip = self.client_address[0] if self.client_address else ""
            delay = 0.0
            err: str | None = None
            try:
                # Ensure only one first-admin creation can win.
                con.execute("BEGIN IMMEDIATE")
                if user_count(con) != 0:
                    con.execute("ROLLBACK")
                    self.send_error(HTTPStatus.NOT_FOUND)
                    return
                admin = create_user(con, username, hash_password(pw), is_admin=True)
                sess = new_session_token()
                create_session(
                    con,
                    user_id=admin.id,
                    token_hash=token_digest(sess),
                    ttl_seconds=cfg.session_ttl_seconds,
                )
                clear_login_failures(con, ip=ip)
                con.execute("COMMIT")
            except Exception as e:
                try:
                    con.execute("ROLLBACK")
                except Exception:
                    pass
                delay = note_login_failure(con, ip=ip)
                err = str(e)
            finally:
                con.close()
            if err:
                if delay:
                    time.sleep(delay)
                self._send_bytes(
                    HTTPStatus.OK,
                    setup_page(error=err, require_setup_token=self._setup_token_required()),
                    "text/html; charset=utf-8",
                )
                return

            # Create storage root for this user.
            user_root = (cfg.data_dir / "users" / str(admin.id)).resolve()
            user_root.mkdir(parents=True, exist_ok=True)

            # Optional import: move existing files from storage root into this new account.
            if form.get("import_root") == "1":
                reserved = {
                    (cfg.data_dir / "users").resolve(),
                    Path(cfg.db_path).resolve(),
                }
                for child in cfg.data_dir.iterdir():
                    try:
                        c = child.resolve()
                    except Exception:
                        continue
                    if c in reserved:
                        continue
                    try:
                        shutil.move(str(child), str(user_root / child.name))
                    except Exception:
                        # Best-effort import; leave anything we can't move.
                        pass

            self.send_response(HTTPStatus.SEE_OTHER)
            self._send_security_headers()
            _cookie_set(self, "od_sess", sess, secure=bool(getattr(cfg, "cookie_secure", False)))
            self.send_header("Location", "/")
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            return

        if path == "/login":
            form = self._read_form()
            next_path = form.get("next") or "/"
            if mode == "users":
                username = form.get("username", "")
                password = form.get("password", "")
                try:
                    username = _validate_username(username)
                except Exception:
                    time.sleep(0.25)
                    self._send_bytes(
                        HTTPStatus.OK,
                        login(next_path, error="invalid username or password", mode=cfg.auth_mode),
                        "text/html; charset=utf-8",
                    )
                    return
                con = self._db()
                ip = self.client_address[0] if self.client_address else ""
                delay = 0.0
                err: str | None = None
                u: User | None = None
                sess: str | None = None
                try:
                    found = get_user_by_username(con, username)
                    if not found:
                        # Spend comparable time to reduce username timing leaks.
                        verify_password(password, _DUMMY_PW_HASH)
                        raise ValueError("invalid")
                    u, pw_hash = found
                    if not verify_password(password, pw_hash):
                        raise ValueError("invalid")
                    sess = new_session_token()
                    create_session(
                        con,
                        user_id=u.id,
                        token_hash=token_digest(sess),
                        ttl_seconds=cfg.session_ttl_seconds,
                    )
                    clear_login_failures(con, ip=ip)
                except Exception:
                    delay = note_login_failure(con, ip=ip)
                    err = "invalid username or password"
                finally:
                    con.close()
                if err:
                    if delay:
                        time.sleep(delay)
                    self._send_bytes(
                        HTTPStatus.OK,
                        login(next_path, error=err, mode=cfg.auth_mode),
                        "text/html; charset=utf-8",
                    )
                    return
                if not u or not sess:
                    self.send_error(HTTPStatus.INTERNAL_SERVER_ERROR)
                    return
                # Ensure per-user storage root exists.
                try:
                    (cfg.data_dir / "users" / str(u.id)).mkdir(parents=True, exist_ok=True)
                except Exception:
                    pass
                self.send_response(HTTPStatus.SEE_OTHER)
                self._send_security_headers()
                _cookie_set(self, "od_sess", sess, secure=bool(getattr(cfg, "cookie_secure", False)))
                self.send_header("Location", next_path)
                self.send_header("Cache-Control", "no-store")
                self.end_headers()
                return

            if mode == "token":
                if not cfg.token:
                    self._send_bytes(
                        HTTPStatus.OK,
                        login(next_path, error="token auth is not configured", mode=cfg.auth_mode),
                        "text/html; charset=utf-8",
                    )
                    return
                token = form.get("token", "")
                if cfg.token and token == cfg.token:
                    self.send_response(HTTPStatus.SEE_OTHER)
                    self._send_security_headers()
                    enc = base64.urlsafe_b64encode(token.encode("utf-8")).decode("ascii").rstrip("=")
                    _cookie_set(self, "od_token", enc, secure=bool(getattr(cfg, "cookie_secure", False)))
                    self.send_header("Location", next_path)
                    self.send_header("Cache-Control", "no-store")
                    self.end_headers()
                    return
                self._send_bytes(
                    HTTPStatus.OK,
                    login(next_path, error="invalid token", mode=cfg.auth_mode),
                    "text/html; charset=utf-8",
                )
                return

            # disabled mode: just bounce back.
            self.send_response(HTTPStatus.SEE_OTHER)
            self._send_security_headers()
            self.send_header("Location", next_path)
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            return

        if path == "/admin/create-user":
            if mode != "users":
                self.send_error(HTTPStatus.NOT_FOUND)
                return
            if not self._require_auth():
                self._send_bytes(HTTPStatus.OK, login(self.path, mode=cfg.auth_mode), "text/html; charset=utf-8")
                return
            if not self._require_admin():
                self._send_bytes(HTTPStatus.FORBIDDEN, b"forbidden\n", "text/plain; charset=utf-8")
                return
            form = self._read_form()
            try:
                username = _validate_username(form.get("username", ""))
                pw = form.get("password", "")
                if not pw or len(pw) < 8:
                    raise ValueError("password too short")
                is_admin = form.get("is_admin") == "1"
            except Exception as e:
                self._send_bytes(HTTPStatus.BAD_REQUEST, str(e).encode("utf-8"), "text/plain; charset=utf-8")
                return
            con = self._db()
            try:
                create_user(con, username, hash_password(pw), is_admin=is_admin)
            except Exception as e:
                self._send_bytes(HTTPStatus.BAD_REQUEST, str(e).encode("utf-8"), "text/plain; charset=utf-8")
                return
            finally:
                con.close()
            self.send_response(HTTPStatus.SEE_OTHER)
            self._send_security_headers()
            self.send_header("Location", "/admin")
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            return

        if path == "/shared/revoke":
            if not self._require_auth():
                self._send_bytes(HTTPStatus.OK, login(self.path, mode=cfg.auth_mode), "text/html; charset=utf-8")
                return
            if not self._require_users_mode():
                return
            u = self._current_user()
            assert u is not None
            form = self._read_form()
            try:
                sid = int(form.get("id") or "0")
            except Exception:
                self.send_error(HTTPStatus.BAD_REQUEST)
                return
            con = self._db()
            try:
                revoke_share(con, share_id=sid, owner_user_id=u.id)
            finally:
                con.close()
            self.send_response(HTTPStatus.SEE_OTHER)
            self._send_security_headers()
            self.send_header("Location", "/shared")
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            return

        if path == "/api/mkdir":
            if not self._require_auth():
                self._send_unauthorized()
                return
            try:
                body = self._read_json()
                parent = _validate_rel_path(body.get("path", ""), allow_empty=True)
                name = _validate_name_component((body.get("name") or "").replace("\\", "/").strip("/"), what="folder")
                resolved = self._resolve(parent)
                dest = (resolved.abs / name).resolve()
                dest.relative_to(self._root().resolve())
                dest.mkdir(parents=True, exist_ok=False)
            except Exception as e:
                self._send_json(HTTPStatus.BAD_REQUEST, {"ok": False, "error": str(e)})
                return
            self._send_json(HTTPStatus.OK, {"ok": True})
            return

        if path == "/api/move":
            if not self._require_auth():
                self._send_unauthorized()
                return
            try:
                body = self._read_json()
                src_rel = _validate_rel_path(body.get("src", ""), allow_empty=False)
                dst_rel = _validate_rel_path(body.get("dst", ""), allow_empty=False)
                src = self._resolve(src_rel)
                dst = self._resolve(dst_rel)
                if not src.abs.exists():
                    raise FileNotFoundError("source not found")
                dst.abs.parent.mkdir(parents=True, exist_ok=True)
                os.replace(src.abs, dst.abs)
            except Exception as e:
                self._send_json(HTTPStatus.BAD_REQUEST, {"ok": False, "error": str(e)})
                return
            self._send_json(HTTPStatus.OK, {"ok": True})
            return

        if path == "/api/save":
            if not self._require_auth():
                self._send_unauthorized()
                return
            try:
                body = self._read_json(limit=cfg.max_text_bytes + 256 * 1024)
                rel = _validate_rel_path(body.get("path", ""), allow_empty=False)
                content = body.get("content", "")
                resolved = self._resolve(rel)
                raw = content.encode("utf-8")
                if len(raw) > cfg.max_text_bytes:
                    raise ValueError("content too large")
                resolved.abs.parent.mkdir(parents=True, exist_ok=True)
                resolved.abs.write_bytes(raw)
            except Exception as e:
                self._send_json(HTTPStatus.BAD_REQUEST, {"ok": False, "error": str(e)})
                return
            self._send_json(HTTPStatus.OK, {"ok": True})
            return

        if path == "/api/shares/create":
            if not self._require_auth():
                self._send_unauthorized()
                return
            if not self._require_users_mode():
                return
            u = self._current_user()
            assert u is not None
            try:
                body = self._read_json()
                root_rel = _validate_rel_path(body.get("path", ""), allow_empty=False)
                to_name = _validate_username(body.get("to", ""))
                perm = (body.get("perm", "ro") or "ro").strip().lower()
                if perm not in ("ro", "rw"):
                    perm = "ro"
            except Exception as e:
                self._send_json(HTTPStatus.BAD_REQUEST, {"ok": False, "error": str(e)})
                return
            if to_name == u.username:
                self._send_json(HTTPStatus.BAD_REQUEST, {"ok": False, "error": "cannot share to yourself"})
                return
            try:
                resolved = self._resolve(root_rel)
            except BadPath:
                self._send_json(HTTPStatus.BAD_REQUEST, {"ok": False, "error": "bad path"})
                return
            if not resolved.abs.exists():
                self._send_json(HTTPStatus.NOT_FOUND, {"ok": False, "error": "path not found"})
                return
            con = self._db()
            try:
                tgt = get_user_by_username_simple(con, to_name)
                if not tgt:
                    self._send_json(HTTPStatus.BAD_REQUEST, {"ok": False, "error": "unknown user"})
                    return
                sid = create_share(
                    con,
                    owner_user_id=u.id,
                    target_user_id=tgt.id,
                    root_rel=root_rel,
                    perm=perm,
                )
            finally:
                con.close()
            kind = "dir" if resolved.abs.is_dir() else "file"
            self._send_json(HTTPStatus.OK, {"ok": True, "id": sid, "kind": kind})
            return

        if path == "/api/shares/revoke":
            if not self._require_auth():
                self._send_unauthorized()
                return
            if not self._require_users_mode():
                return
            u = self._current_user()
            assert u is not None
            try:
                body = self._read_json()
                sid = int(body.get("id") or 0)
            except Exception:
                self._send_json(HTTPStatus.BAD_REQUEST, {"ok": False, "error": "bad request"})
                return
            con = self._db()
            try:
                ok = revoke_share(con, share_id=sid, owner_user_id=u.id)
            finally:
                con.close()
            if not ok:
                self._send_json(HTTPStatus.NOT_FOUND, {"ok": False, "error": "share not found"})
                return
            self._send_json(HTTPStatus.OK, {"ok": True})
            return

        if path == "/api/shared/mkdir":
            if not self._require_auth():
                self._send_unauthorized()
                return
            if not self._require_users_mode():
                return
            try:
                body = self._read_json()
                sid = int(body.get("sid") or 0)
                parent = _validate_rel_path(body.get("path", ""), allow_empty=True)
                name = _validate_name_component((body.get("name") or "").replace("\\", "/").strip("/"), what="folder")
            except Exception as e:
                self._send_json(HTTPStatus.BAD_REQUEST, {"ok": False, "error": str(e)})
                return
            s = self._share_for_recipient(sid)
            if not s:
                self._send_json(HTTPStatus.NOT_FOUND, {"ok": False, "error": "share not found"})
                return
            if not self._share_allows_write(s):
                self._send_json(HTTPStatus.FORBIDDEN, {"ok": False, "error": "forbidden"})
                return
            root_abs = self._share_root_abs(s)
            if not root_abs.exists() or not root_abs.is_dir():
                self._send_json(HTTPStatus.BAD_REQUEST, {"ok": False, "error": "not a directory"})
                return
            try:
                base = self._resolve_shared(s, parent, allow_empty=True)
                base.abs.mkdir(parents=True, exist_ok=True)
                dest = (base.abs / name).resolve()
                dest.relative_to(root_abs.resolve())
                dest.mkdir(parents=True, exist_ok=False)
            except Exception as e:
                self._send_json(HTTPStatus.BAD_REQUEST, {"ok": False, "error": str(e)})
                return
            self._send_json(HTTPStatus.OK, {"ok": True})
            return

        if path == "/api/shared/move":
            if not self._require_auth():
                self._send_unauthorized()
                return
            if not self._require_users_mode():
                return
            try:
                body = self._read_json()
                sid = int(body.get("sid") or 0)
                src_rel = _validate_rel_path(body.get("src", ""), allow_empty=False)
                dst_rel = _validate_rel_path(body.get("dst", ""), allow_empty=False)
            except Exception as e:
                self._send_json(HTTPStatus.BAD_REQUEST, {"ok": False, "error": str(e)})
                return
            s = self._share_for_recipient(sid)
            if not s:
                self._send_json(HTTPStatus.NOT_FOUND, {"ok": False, "error": "share not found"})
                return
            if not self._share_allows_write(s):
                self._send_json(HTTPStatus.FORBIDDEN, {"ok": False, "error": "forbidden"})
                return
            root_abs = self._share_root_abs(s)
            if not root_abs.exists() or not root_abs.is_dir():
                self._send_json(HTTPStatus.BAD_REQUEST, {"ok": False, "error": "not a directory"})
                return
            try:
                src = self._resolve_shared(s, src_rel, allow_empty=False)
                dst = self._resolve_shared(s, dst_rel, allow_empty=False)
                if not src.abs.exists():
                    raise FileNotFoundError("source not found")
                dst.abs.parent.mkdir(parents=True, exist_ok=True)
                os.replace(src.abs, dst.abs)
            except Exception as e:
                self._send_json(HTTPStatus.BAD_REQUEST, {"ok": False, "error": str(e)})
                return
            self._send_json(HTTPStatus.OK, {"ok": True})
            return

        if path == "/api/shared/save":
            if not self._require_auth():
                self._send_unauthorized()
                return
            if not self._require_users_mode():
                return
            try:
                body = self._read_json(limit=cfg.max_text_bytes + 256 * 1024)
                sid = int(body.get("sid") or 0)
                rel = _validate_rel_path(body.get("path", ""), allow_empty=True)
                content = body.get("content", "")
            except Exception as e:
                self._send_json(HTTPStatus.BAD_REQUEST, {"ok": False, "error": str(e)})
                return
            s = self._share_for_recipient(sid)
            if not s:
                self._send_json(HTTPStatus.NOT_FOUND, {"ok": False, "error": "share not found"})
                return
            if not self._share_allows_write(s):
                self._send_json(HTTPStatus.FORBIDDEN, {"ok": False, "error": "forbidden"})
                return
            try:
                resolved = self._resolve_shared(s, rel, allow_empty=True)
                raw = content.encode("utf-8")
                if len(raw) > cfg.max_text_bytes:
                    raise ValueError("content too large")
                if resolved.abs.is_dir():
                    raise ValueError("not a file")
                resolved.abs.parent.mkdir(parents=True, exist_ok=True)
                resolved.abs.write_bytes(raw)
            except Exception as e:
                self._send_json(HTTPStatus.BAD_REQUEST, {"ok": False, "error": str(e)})
                return
            self._send_json(HTTPStatus.OK, {"ok": True})
            return

        self.send_error(HTTPStatus.NOT_FOUND)

    def do_PUT(self) -> None:
        if not self._sandbox_guard():
            return
        cfg = self._cfg()
        parsed = urlparse(self.path)
        path = parsed.path
        q = parse_qs(parsed.query)

        if path == "/api/upload":
            if not self._require_auth():
                self._send_unauthorized()
                return
            parent = (q.get("path") or [""])[0]
            name = (q.get("name") or [""])[0]
            name = name.strip().replace("\\", "/").split("/")[-1]
            try:
                name = _validate_name_component(name, what="file")
            except ValueError:
                self._send_json(HTTPStatus.BAD_REQUEST, {"ok": False, "error": "bad name"})
                return
            try:
                parent = _validate_rel_path(parent, allow_empty=True)
            except Exception:
                self._send_json(HTTPStatus.BAD_REQUEST, {"ok": False, "error": "bad path"})
                return

            length = int(self.headers.get("Content-Length") or "0")
            if length <= 0:
                self._send_json(HTTPStatus.BAD_REQUEST, {"ok": False, "error": "missing body"})
                return
            if length > cfg.max_upload_bytes:
                self._send_json(HTTPStatus.REQUEST_ENTITY_TOO_LARGE, {"ok": False, "error": "upload too large"})
                return

            try:
                base = self._resolve(parent)
                base.abs.mkdir(parents=True, exist_ok=True)
                dest = (base.abs / name).resolve()
                dest.relative_to(self._root().resolve())
                raw = self.rfile.read(length)
                dest.write_bytes(raw)
            except Exception as e:
                self._send_json(HTTPStatus.BAD_REQUEST, {"ok": False, "error": str(e)})
                return

            self._send_json(HTTPStatus.OK, {"ok": True})
            return

        if path == "/api/shared/upload":
            if not self._require_auth():
                self._send_unauthorized()
                return
            if not self._require_users_mode():
                return
            sid_raw = (q.get("sid") or [""])[0]
            parent = (q.get("path") or [""])[0]
            name = (q.get("name") or [""])[0]
            name = name.strip().replace("\\", "/").split("/")[-1]
            try:
                sid = int(sid_raw)
                name = _validate_name_component(name, what="file")
                parent = _validate_rel_path(parent, allow_empty=True)
            except Exception:
                self._send_json(HTTPStatus.BAD_REQUEST, {"ok": False, "error": "bad request"})
                return
            s = self._share_for_recipient(sid)
            if not s:
                self._send_json(HTTPStatus.NOT_FOUND, {"ok": False, "error": "share not found"})
                return
            if not self._share_allows_write(s):
                self._send_json(HTTPStatus.FORBIDDEN, {"ok": False, "error": "forbidden"})
                return
            root_abs = self._share_root_abs(s)
            if not root_abs.exists() or not root_abs.is_dir():
                self._send_json(HTTPStatus.BAD_REQUEST, {"ok": False, "error": "not a directory"})
                return

            length = int(self.headers.get("Content-Length") or "0")
            if length <= 0:
                self._send_json(HTTPStatus.BAD_REQUEST, {"ok": False, "error": "missing body"})
                return
            if length > cfg.max_upload_bytes:
                self._send_json(HTTPStatus.REQUEST_ENTITY_TOO_LARGE, {"ok": False, "error": "upload too large"})
                return

            try:
                base = self._resolve_shared(s, parent, allow_empty=True)
                base.abs.mkdir(parents=True, exist_ok=True)
                dest = (base.abs / name).resolve()
                dest.relative_to(root_abs.resolve())
                raw = self.rfile.read(length)
                dest.write_bytes(raw)
            except Exception as e:
                self._send_json(HTTPStatus.BAD_REQUEST, {"ok": False, "error": str(e)})
                return

            self._send_json(HTTPStatus.OK, {"ok": True})
            return

        self.send_error(HTTPStatus.NOT_FOUND)

    def do_DELETE(self) -> None:
        if not self._sandbox_guard():
            return
        parsed = urlparse(self.path)
        path = parsed.path
        q = parse_qs(parsed.query)

        if path == "/api/delete":
            if not self._require_auth():
                self._send_unauthorized()
                return
            rel = (q.get("path") or [""])[0]
            try:
                rel = _validate_rel_path(rel, allow_empty=False)
            except Exception:
                self._send_json(HTTPStatus.BAD_REQUEST, {"ok": False, "error": "bad path"})
                return
            recursive = (q.get("recursive") or ["0"])[0] == "1"
            try:
                resolved = self._resolve(rel)
                if not resolved.abs.exists():
                    raise FileNotFoundError("not found")
                if resolved.abs.is_dir():
                    if recursive:
                        shutil.rmtree(resolved.abs)
                    else:
                        resolved.abs.rmdir()
                else:
                    resolved.abs.unlink()
            except Exception as e:
                self._send_json(HTTPStatus.BAD_REQUEST, {"ok": False, "error": str(e)})
                return
            self._send_json(HTTPStatus.OK, {"ok": True})
            return

        if path == "/api/shared/delete":
            if not self._require_auth():
                self._send_unauthorized()
                return
            if not self._require_users_mode():
                return
            sid_raw = (q.get("sid") or [""])[0]
            rel = (q.get("path") or [""])[0]
            recursive = (q.get("recursive") or ["0"])[0] == "1"
            try:
                sid = int(sid_raw)
                rel = _validate_rel_path(rel, allow_empty=False)
            except Exception:
                self._send_json(HTTPStatus.BAD_REQUEST, {"ok": False, "error": "bad request"})
                return
            s = self._share_for_recipient(sid)
            if not s:
                self._send_json(HTTPStatus.NOT_FOUND, {"ok": False, "error": "share not found"})
                return
            if not self._share_allows_write(s):
                self._send_json(HTTPStatus.FORBIDDEN, {"ok": False, "error": "forbidden"})
                return
            root_abs = self._share_root_abs(s)
            if not root_abs.exists() or not root_abs.is_dir():
                self._send_json(HTTPStatus.BAD_REQUEST, {"ok": False, "error": "not a directory"})
                return
            try:
                resolved = self._resolve_shared(s, rel, allow_empty=False)
                if not resolved.abs.exists():
                    raise FileNotFoundError("not found")
                if resolved.abs.is_dir():
                    if recursive:
                        shutil.rmtree(resolved.abs)
                    else:
                        resolved.abs.rmdir()
                else:
                    resolved.abs.unlink()
            except Exception as e:
                self._send_json(HTTPStatus.BAD_REQUEST, {"ok": False, "error": str(e)})
                return
            self._send_json(HTTPStatus.OK, {"ok": True})
            return

        self.send_error(HTTPStatus.NOT_FOUND)


def run() -> None:
    cfg = load_config()
    cfg.data_dir.mkdir(parents=True, exist_ok=True)
    if (cfg.auth_mode or "").lower() == "users":
        init_db(cfg.db_path)

    httpd = ThreadingHTTPServer((cfg.host, cfg.port), OffbrandHandler)
    httpd.cfg = cfg  # type: ignore[attr-defined]

    print(f"Offbrand Drive listening on http://{cfg.host}:{cfg.port}")
    print(f"Data dir: {cfg.data_dir.resolve()}")
    if getattr(cfg, "sandbox", False):
        allowed = ", ".join(getattr(cfg, "sandbox_allowed_hosts", ()))
        print(f"Mode: SANDBOX (local preview). Allowed Host values: {allowed}")
    mode = (cfg.auth_mode or "").lower()
    if mode == "users":
        try:
            con = db_connect(cfg.db_path)
            try:
                n = user_count(con)
            finally:
                con.close()
        except Exception:
            n = -1
        print("Auth: multi-user (username/password)")
        if n == 0:
            print("Setup: no users exist yet; open /setup to create the first admin")
    elif mode == "token":
        if cfg.token:
            print("Auth: token required (set via OFFBRAND_DRIVE_TOKEN)")
        else:
            print("Auth: token mode selected but OFFBRAND_DRIVE_TOKEN is unset (no one can log in)")
    else:
        print("Auth: disabled")

    try:
        httpd.serve_forever(poll_interval=0.2)
    except KeyboardInterrupt:
        pass
