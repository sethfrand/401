from __future__ import annotations

import base64
import hashlib
import hmac
import secrets


def new_session_token() -> str:
    # URL-safe token for cookies/Authorization.
    return secrets.token_urlsafe(32)


def token_digest(token: str) -> bytes:
    return hashlib.sha256((token or "").encode("utf-8")).digest()


def hash_password(password: str, *, iterations: int = 260_000) -> str:
    password = password or ""
    salt = secrets.token_bytes(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, iterations)
    return "pbkdf2_sha256${}${}${}".format(
        iterations,
        base64.urlsafe_b64encode(salt).decode("ascii").rstrip("="),
        base64.urlsafe_b64encode(dk).decode("ascii").rstrip("="),
    )


def verify_password(password: str, encoded: str) -> bool:
    try:
        algo, iter_s, salt_s, dk_s = (encoded or "").split("$", 3)
        if algo != "pbkdf2_sha256":
            return False
        iterations = int(iter_s)
        salt = base64.urlsafe_b64decode(salt_s.encode("ascii") + b"===")
        expected = base64.urlsafe_b64decode(dk_s.encode("ascii") + b"===")
    except Exception:
        return False

    got = hashlib.pbkdf2_hmac("sha256", (password or "").encode("utf-8"), salt, iterations)
    return hmac.compare_digest(got, expected)

