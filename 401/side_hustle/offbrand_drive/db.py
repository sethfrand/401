from __future__ import annotations

import sqlite3
import time
from dataclasses import dataclass
from pathlib import Path


@dataclass(frozen=True)
class User:
    id: int
    username: str
    is_admin: bool


@dataclass(frozen=True)
class Share:
    id: int
    owner_id: int
    owner_username: str
    target_id: int
    target_username: str
    root_rel: str
    perm: str  # "ro" or "rw"
    created_at: int
    revoked_at: int | None


def connect(db_path: Path) -> sqlite3.Connection:
    db_path = Path(db_path).expanduser().resolve()
    db_path.parent.mkdir(parents=True, exist_ok=True)
    con = sqlite3.connect(str(db_path), timeout=5, isolation_level=None, check_same_thread=False)
    con.row_factory = sqlite3.Row
    con.execute("PRAGMA journal_mode=WAL;")
    con.execute("PRAGMA foreign_keys=ON;")
    return con


def init_db(db_path: Path) -> None:
    con = connect(db_path)
    try:
        con.execute(
            """
            CREATE TABLE IF NOT EXISTS users (
              id INTEGER PRIMARY KEY AUTOINCREMENT,
              username TEXT NOT NULL UNIQUE,
              pw_hash TEXT NOT NULL,
              is_admin INTEGER NOT NULL DEFAULT 0,
              created_at INTEGER NOT NULL
            )
            """
        )
        con.execute(
            """
            CREATE TABLE IF NOT EXISTS sessions (
              id INTEGER PRIMARY KEY AUTOINCREMENT,
              user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
              token_hash BLOB NOT NULL UNIQUE,
              created_at INTEGER NOT NULL,
              expires_at INTEGER NOT NULL
            )
            """
        )
        con.execute("CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);")
        con.execute("CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at);")
        # Cross-user sharing: explicit grants from owner -> target user.
        con.execute(
            """
            CREATE TABLE IF NOT EXISTS shares (
              id INTEGER PRIMARY KEY AUTOINCREMENT,
              owner_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
              target_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
              root_rel TEXT NOT NULL,
              perm TEXT NOT NULL,
              created_at INTEGER NOT NULL,
              revoked_at INTEGER
            )
            """
        )
        con.execute("CREATE INDEX IF NOT EXISTS idx_shares_owner ON shares(owner_user_id);")
        con.execute("CREATE INDEX IF NOT EXISTS idx_shares_target ON shares(target_user_id);")
        con.execute("CREATE INDEX IF NOT EXISTS idx_shares_revoked ON shares(revoked_at);")
        # Best-effort brute-force throttle (tailnet-scale, not internet-scale).
        con.execute(
            """
            CREATE TABLE IF NOT EXISTS login_failures (
              ip TEXT PRIMARY KEY,
              fail_count INTEGER NOT NULL,
              last_fail_at INTEGER NOT NULL
            )
            """
        )
    finally:
        con.close()


def user_count(con: sqlite3.Connection) -> int:
    row = con.execute("SELECT COUNT(*) AS n FROM users").fetchone()
    return int(row["n"] if row else 0)


def get_user_by_username(con: sqlite3.Connection, username: str) -> tuple[User, str] | None:
    row = con.execute(
        "SELECT id, username, pw_hash, is_admin FROM users WHERE username = ?",
        (username,),
    ).fetchone()
    if not row:
        return None
    u = User(id=int(row["id"]), username=str(row["username"]), is_admin=bool(int(row["is_admin"])))
    return u, str(row["pw_hash"])


def get_user_by_id(con: sqlite3.Connection, user_id: int) -> User | None:
    row = con.execute("SELECT id, username, is_admin FROM users WHERE id = ?", (int(user_id),)).fetchone()
    if not row:
        return None
    return User(id=int(row["id"]), username=str(row["username"]), is_admin=bool(int(row["is_admin"])))


def get_user_by_username_simple(con: sqlite3.Connection, username: str) -> User | None:
    row = con.execute("SELECT id, username, is_admin FROM users WHERE username = ?", (username,)).fetchone()
    if not row:
        return None
    return User(id=int(row["id"]), username=str(row["username"]), is_admin=bool(int(row["is_admin"])))


def list_users(con: sqlite3.Connection) -> list[User]:
    rows = con.execute("SELECT id, username, is_admin FROM users ORDER BY username COLLATE NOCASE").fetchall()
    out: list[User] = []
    for r in rows or ():
        out.append(User(id=int(r["id"]), username=str(r["username"]), is_admin=bool(int(r["is_admin"]))))
    return out


def create_user(con: sqlite3.Connection, username: str, pw_hash: str, *, is_admin: bool) -> User:
    now = int(time.time())
    cur = con.execute(
        "INSERT INTO users(username, pw_hash, is_admin, created_at) VALUES(?,?,?,?)",
        (username, pw_hash, 1 if is_admin else 0, now),
    )
    user_id = int(cur.lastrowid)
    return User(id=user_id, username=username, is_admin=is_admin)


def create_session(
    con: sqlite3.Connection,
    *,
    user_id: int,
    token_hash: bytes,
    ttl_seconds: int,
) -> None:
    now = int(time.time())
    expires = now + max(60, int(ttl_seconds))
    con.execute(
        "INSERT INTO sessions(user_id, token_hash, created_at, expires_at) VALUES(?,?,?,?)",
        (int(user_id), sqlite3.Binary(token_hash), now, expires),
    )


def delete_session(con: sqlite3.Connection, *, token_hash: bytes) -> None:
    con.execute("DELETE FROM sessions WHERE token_hash = ?", (sqlite3.Binary(token_hash),))


def cleanup_expired_sessions(con: sqlite3.Connection) -> None:
    now = int(time.time())
    con.execute("DELETE FROM sessions WHERE expires_at <= ?", (now,))


def session_user(con: sqlite3.Connection, *, token_hash: bytes) -> User | None:
    cleanup_expired_sessions(con)
    row = con.execute(
        """
        SELECT u.id, u.username, u.is_admin
        FROM sessions s
        JOIN users u ON u.id = s.user_id
        WHERE s.token_hash = ?
        """,
        (sqlite3.Binary(token_hash),),
    ).fetchone()
    if not row:
        return None
    return User(id=int(row["id"]), username=str(row["username"]), is_admin=bool(int(row["is_admin"])))


def note_login_failure(con: sqlite3.Connection, *, ip: str) -> float:
    """
    Record a failed login attempt and return a suggested backoff delay.

    This is intentionally simple and intended for small private deployments.
    """
    ip = (ip or "").strip()
    if not ip:
        return 0.0
    now = int(time.time())
    # Drop entries that haven't failed recently to bound growth.
    con.execute("DELETE FROM login_failures WHERE last_fail_at <= ?", (now - 6 * 60 * 60,))
    row = con.execute("SELECT fail_count, last_fail_at FROM login_failures WHERE ip = ?", (ip,)).fetchone()
    if not row:
        fail_count = 1
        con.execute(
            "INSERT INTO login_failures(ip, fail_count, last_fail_at) VALUES(?,?,?)",
            (ip, fail_count, now),
        )
    else:
        fail_count = int(row["fail_count"]) + 1
        con.execute(
            "UPDATE login_failures SET fail_count = ?, last_fail_at = ? WHERE ip = ?",
            (fail_count, now, ip),
        )

    # 0.25s, 0.5s, 1s, 2s, 2s, ...
    capped = min(4, max(1, fail_count))
    return min(2.0, 0.25 * (2 ** (capped - 1)))


def clear_login_failures(con: sqlite3.Connection, *, ip: str) -> None:
    ip = (ip or "").strip()
    if not ip:
        return
    con.execute("DELETE FROM login_failures WHERE ip = ?", (ip,))


def create_share(
    con: sqlite3.Connection,
    *,
    owner_user_id: int,
    target_user_id: int,
    root_rel: str,
    perm: str,
) -> int:
    now = int(time.time())
    perm = (perm or "ro").strip().lower()
    if perm not in ("ro", "rw"):
        perm = "ro"
    cur = con.execute(
        "INSERT INTO shares(owner_user_id, target_user_id, root_rel, perm, created_at, revoked_at) VALUES(?,?,?,?,?,NULL)",
        (int(owner_user_id), int(target_user_id), str(root_rel), perm, now),
    )
    return int(cur.lastrowid)


def revoke_share(con: sqlite3.Connection, *, share_id: int, owner_user_id: int) -> bool:
    now = int(time.time())
    cur = con.execute(
        "UPDATE shares SET revoked_at = ? WHERE id = ? AND owner_user_id = ? AND revoked_at IS NULL",
        (now, int(share_id), int(owner_user_id)),
    )
    return bool(cur.rowcount)


def get_share(con: sqlite3.Connection, *, share_id: int) -> Share | None:
    row = con.execute(
        """
        SELECT
          s.id,
          s.owner_user_id, ou.username AS owner_username,
          s.target_user_id, tu.username AS target_username,
          s.root_rel, s.perm, s.created_at, s.revoked_at
        FROM shares s
        JOIN users ou ON ou.id = s.owner_user_id
        JOIN users tu ON tu.id = s.target_user_id
        WHERE s.id = ?
        """,
        (int(share_id),),
    ).fetchone()
    if not row:
        return None
    return Share(
        id=int(row["id"]),
        owner_id=int(row["owner_user_id"]),
        owner_username=str(row["owner_username"]),
        target_id=int(row["target_user_id"]),
        target_username=str(row["target_username"]),
        root_rel=str(row["root_rel"]),
        perm=str(row["perm"]),
        created_at=int(row["created_at"]),
        revoked_at=(int(row["revoked_at"]) if row["revoked_at"] is not None else None),
    )


def list_incoming_shares(con: sqlite3.Connection, *, target_user_id: int) -> list[Share]:
    rows = con.execute(
        """
        SELECT
          s.id,
          s.owner_user_id, ou.username AS owner_username,
          s.target_user_id, tu.username AS target_username,
          s.root_rel, s.perm, s.created_at, s.revoked_at
        FROM shares s
        JOIN users ou ON ou.id = s.owner_user_id
        JOIN users tu ON tu.id = s.target_user_id
        WHERE s.target_user_id = ? AND s.revoked_at IS NULL
        ORDER BY s.created_at DESC
        """,
        (int(target_user_id),),
    ).fetchall()
    out: list[Share] = []
    for r in rows or ():
        out.append(
            Share(
                id=int(r["id"]),
                owner_id=int(r["owner_user_id"]),
                owner_username=str(r["owner_username"]),
                target_id=int(r["target_user_id"]),
                target_username=str(r["target_username"]),
                root_rel=str(r["root_rel"]),
                perm=str(r["perm"]),
                created_at=int(r["created_at"]),
                revoked_at=(int(r["revoked_at"]) if r["revoked_at"] is not None else None),
            )
        )
    return out


def list_outgoing_shares(con: sqlite3.Connection, *, owner_user_id: int) -> list[Share]:
    rows = con.execute(
        """
        SELECT
          s.id,
          s.owner_user_id, ou.username AS owner_username,
          s.target_user_id, tu.username AS target_username,
          s.root_rel, s.perm, s.created_at, s.revoked_at
        FROM shares s
        JOIN users ou ON ou.id = s.owner_user_id
        JOIN users tu ON tu.id = s.target_user_id
        WHERE s.owner_user_id = ? AND s.revoked_at IS NULL
        ORDER BY s.created_at DESC
        """,
        (int(owner_user_id),),
    ).fetchall()
    out: list[Share] = []
    for r in rows or ():
        out.append(
            Share(
                id=int(r["id"]),
                owner_id=int(r["owner_user_id"]),
                owner_username=str(r["owner_username"]),
                target_id=int(r["target_user_id"]),
                target_username=str(r["target_username"]),
                root_rel=str(r["root_rel"]),
                perm=str(r["perm"]),
                created_at=int(r["created_at"]),
                revoked_at=(int(r["revoked_at"]) if r["revoked_at"] is not None else None),
            )
        )
    return out
