from __future__ import annotations

import json
import tempfile
import threading
import time
import unittest
from http.cookies import SimpleCookie
from http.client import HTTPConnection
from pathlib import Path
from urllib.parse import urlencode

from offbrand_drive.config import Config
from offbrand_drive.db import init_db
from offbrand_drive.server import OffbrandHandler, ThreadingHTTPServer


def _req_json(
    conn: HTTPConnection,
    method: str,
    path: str,
    body: dict | None = None,
    *,
    headers: dict[str, str] | None = None,
) -> dict:
    raw = b""
    hdrs: dict[str, str] = dict(headers or {})
    if body is not None:
        raw = json.dumps(body, ensure_ascii=True).encode("utf-8")
        hdrs["Content-Type"] = "application/json"
    conn.request(method, path, body=raw, headers=hdrs)
    res = conn.getresponse()
    data = res.read()
    ct = res.getheader("content-type") or ""
    if "application/json" in ct:
        obj = json.loads(data.decode("utf-8"))
        if isinstance(obj, dict):
            obj.setdefault("status", res.status)
        return obj
    return {"ok": res.status < 400, "status": res.status, "body": data.decode("utf-8", errors="replace")}


class ApiSmokeTests(unittest.TestCase):
    def test_list_upload_save_move_delete(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            data_dir = Path(td) / "data"
            data_dir.mkdir()

            cfg = Config(
                data_dir=data_dir,
                host="127.0.0.1",
                port=0,
                auth_mode="disabled",
                token=None,
                setup_token=None,
                db_path=data_dir / "offbrand_drive.sqlite3",
                session_ttl_seconds=3600,
                cookie_secure=False,
                max_upload_bytes=5 * 1024 * 1024,
                max_text_bytes=1024 * 1024,
            )

            try:
                httpd = ThreadingHTTPServer((cfg.host, 0), OffbrandHandler)
            except PermissionError:
                # Some sandboxed environments forbid binding/listening sockets.
                self.skipTest("socket bind not permitted in this environment")
            httpd.cfg = cfg  # type: ignore[attr-defined]
            port = httpd.server_address[1]

            t = threading.Thread(target=httpd.serve_forever, kwargs={"poll_interval": 0.05}, daemon=True)
            t.start()
            time.sleep(0.05)

            try:
                conn = HTTPConnection("127.0.0.1", port, timeout=2)

                out = _req_json(conn, "GET", "/api/list?path=")
                self.assertTrue(out["ok"])
                self.assertEqual(out["items"], [])

                # Reject control characters in upload names (encoded as %0A etc).
                body = b"x"
                conn.request(
                    "PUT",
                    "/api/upload?path=&name=bad%0Aname.txt",
                    body=body,
                    headers={"Content-Type": "application/octet-stream", "Content-Length": str(len(body))},
                )
                res = conn.getresponse()
                res.read()
                self.assertEqual(res.status, 400)

                # Upload hello.txt into root
                body = b"hello"
                conn.request(
                    "PUT",
                    "/api/upload?path=&name=hello.txt",
                    body=body,
                    headers={"Content-Type": "application/octet-stream", "Content-Length": str(len(body))},
                )
                res = conn.getresponse()
                res.read()
                self.assertEqual(res.status, 200)

                out = _req_json(conn, "GET", "/api/list?path=")
                self.assertTrue(out["ok"])
                names = [it["name"] for it in out["items"]]
                self.assertIn("hello.txt", names)

                # Save edits
                out = _req_json(conn, "POST", "/api/save", {"path": "hello.txt", "content": "bye"})
                self.assertTrue(out["ok"])
                self.assertEqual((data_dir / "hello.txt").read_text("utf-8"), "bye")

                # Reject control characters in save path (encoded in JSON as a literal newline)
                out = _req_json(conn, "POST", "/api/save", {"path": "bad\nname.txt", "content": "x"})
                self.assertFalse(out["ok"])

                # Move/rename
                out = _req_json(conn, "POST", "/api/move", {"src": "hello.txt", "dst": "notes/renamed.txt"})
                self.assertTrue(out["ok"])
                self.assertTrue((data_dir / "notes" / "renamed.txt").exists())

                # Reject control characters via move destination.
                out = _req_json(conn, "POST", "/api/move", {"src": "notes/renamed.txt", "dst": "bad\nname.txt"})
                self.assertFalse(out["ok"])

                # Delete recursively
                conn.request("DELETE", "/api/delete?path=notes&recursive=1")
                res = conn.getresponse()
                data = json.loads(res.read().decode("utf-8"))
                self.assertTrue(data["ok"])
                self.assertFalse((data_dir / "notes").exists())

                # Reject attempts to delete the drive root.
                conn.request("DELETE", "/api/delete?path=&recursive=1")
                res = conn.getresponse()
                data = json.loads(res.read().decode("utf-8"))
                self.assertFalse(data["ok"])
            finally:
                httpd.shutdown()
                httpd.server_close()
                t.join(timeout=2)

    def test_multiuser_isolation(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            data_dir = Path(td) / "data"
            data_dir.mkdir()
            db_path = data_dir / "offbrand_drive.sqlite3"
            init_db(db_path)

            cfg = Config(
                data_dir=data_dir,
                host="127.0.0.1",
                port=0,
                auth_mode="users",
                token=None,
                setup_token=None,
                db_path=db_path,
                session_ttl_seconds=3600,
                cookie_secure=False,
                max_upload_bytes=5 * 1024 * 1024,
                max_text_bytes=1024 * 1024,
            )

            try:
                httpd = ThreadingHTTPServer((cfg.host, 0), OffbrandHandler)
            except PermissionError:
                self.skipTest("socket bind not permitted in this environment")
            httpd.cfg = cfg  # type: ignore[attr-defined]
            port = httpd.server_address[1]

            t = threading.Thread(target=httpd.serve_forever, kwargs={"poll_interval": 0.05}, daemon=True)
            t.start()
            time.sleep(0.05)

            try:
                conn = HTTPConnection("127.0.0.1", port, timeout=2)

                # Before setup, API rejects as not initialized.
                out = _req_json(conn, "GET", "/api/list?path=")
                self.assertEqual(out["status"], 503)

                # Setup first admin.
                form = urlencode(
                    {"username": "admin", "password": "password123", "password2": "password123"},
                    doseq=False,
                ).encode("utf-8")
                conn.request(
                    "POST",
                    "/setup",
                    body=form,
                    headers={"Content-Type": "application/x-www-form-urlencoded", "Content-Length": str(len(form))},
                )
                res = conn.getresponse()
                res.read()
                self.assertEqual(res.status, 303)
                sc = res.getheader("set-cookie") or ""
                c = SimpleCookie()
                c.load(sc)
                admin_cookie = c.get("od_sess").value if c.get("od_sess") else ""
                self.assertTrue(admin_cookie)

                # Create user bob.
                form = urlencode({"username": "bob", "password": "password123"}).encode("utf-8")
                conn.request(
                    "POST",
                    "/admin/create-user",
                    body=form,
                    headers={
                        "Content-Type": "application/x-www-form-urlencoded",
                        "Content-Length": str(len(form)),
                        "Cookie": f"od_sess={admin_cookie}",
                    },
                )
                res = conn.getresponse()
                res.read()
                self.assertEqual(res.status, 303)

                # Upload a file as admin.
                body = b"hello"
                conn.request(
                    "PUT",
                    "/api/upload?path=&name=hello.txt",
                    body=body,
                    headers={
                        "Content-Type": "application/octet-stream",
                        "Content-Length": str(len(body)),
                        "Cookie": f"od_sess={admin_cookie}",
                    },
                )
                res = conn.getresponse()
                res.read()
                self.assertEqual(res.status, 200)

                # Login as bob.
                form = urlencode({"username": "bob", "password": "password123", "next": "/"}).encode("utf-8")
                conn.request(
                    "POST",
                    "/login",
                    body=form,
                    headers={"Content-Type": "application/x-www-form-urlencoded", "Content-Length": str(len(form))},
                )
                res = conn.getresponse()
                res.read()
                self.assertEqual(res.status, 303)
                sc = res.getheader("set-cookie") or ""
                c = SimpleCookie()
                c.load(sc)
                bob_cookie = c.get("od_sess").value if c.get("od_sess") else ""
                self.assertTrue(bob_cookie)

                # Bob should not see admin's file.
                conn.request("GET", "/api/list?path=", headers={"Cookie": f"od_sess={bob_cookie}"})
                res = conn.getresponse()
                data = json.loads(res.read().decode("utf-8"))
                self.assertTrue(data["ok"])
                names = [it["name"] for it in data["items"]]
                self.assertNotIn("hello.txt", names)
            finally:
                httpd.shutdown()
                httpd.server_close()
                t.join(timeout=2)

    def test_multiuser_sharing(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            data_dir = Path(td) / "data"
            data_dir.mkdir()
            db_path = data_dir / "offbrand_drive.sqlite3"
            init_db(db_path)

            cfg = Config(
                data_dir=data_dir,
                host="127.0.0.1",
                port=0,
                auth_mode="users",
                token=None,
                setup_token=None,
                db_path=db_path,
                session_ttl_seconds=3600,
                cookie_secure=False,
                max_upload_bytes=5 * 1024 * 1024,
                max_text_bytes=1024 * 1024,
            )

            try:
                httpd = ThreadingHTTPServer((cfg.host, 0), OffbrandHandler)
            except PermissionError:
                self.skipTest("socket bind not permitted in this environment")
            httpd.cfg = cfg  # type: ignore[attr-defined]
            port = httpd.server_address[1]

            t = threading.Thread(target=httpd.serve_forever, kwargs={"poll_interval": 0.05}, daemon=True)
            t.start()
            time.sleep(0.05)

            try:
                conn = HTTPConnection("127.0.0.1", port, timeout=2)

                # Setup first admin.
                form = urlencode(
                    {"username": "admin", "password": "password123", "password2": "password123"},
                    doseq=False,
                ).encode("utf-8")
                conn.request(
                    "POST",
                    "/setup",
                    body=form,
                    headers={"Content-Type": "application/x-www-form-urlencoded", "Content-Length": str(len(form))},
                )
                res = conn.getresponse()
                res.read()
                self.assertEqual(res.status, 303)
                c = SimpleCookie()
                c.load(res.getheader("set-cookie") or "")
                admin_cookie = c.get("od_sess").value if c.get("od_sess") else ""
                self.assertTrue(admin_cookie)

                # Create user bob.
                form = urlencode({"username": "bob", "password": "password123"}).encode("utf-8")
                conn.request(
                    "POST",
                    "/admin/create-user",
                    body=form,
                    headers={
                        "Content-Type": "application/x-www-form-urlencoded",
                        "Content-Length": str(len(form)),
                        "Cookie": f"od_sess={admin_cookie}",
                    },
                )
                res = conn.getresponse()
                res.read()
                self.assertEqual(res.status, 303)

                # Create folder notes and upload a.txt into it as admin.
                out = _req_json(
                    conn,
                    "POST",
                    "/api/mkdir",
                    {"path": "", "name": "notes"},
                    headers={"Cookie": f"od_sess={admin_cookie}"},
                )
                self.assertTrue(out["ok"])

                body = b"hello"
                conn.request(
                    "PUT",
                    "/api/upload?path=notes&name=a.txt",
                    body=body,
                    headers={
                        "Content-Type": "application/octet-stream",
                        "Content-Length": str(len(body)),
                        "Cookie": f"od_sess={admin_cookie}",
                    },
                )
                res = conn.getresponse()
                res.read()
                self.assertEqual(res.status, 200)

                # Share folder notes read-only to bob.
                out = _req_json(
                    conn,
                    "POST",
                    "/api/shares/create",
                    {"path": "notes", "to": "bob", "perm": "ro"},
                    headers={"Cookie": f"od_sess={admin_cookie}"},
                )
                self.assertTrue(out["ok"])
                sid_notes = int(out["id"])

                # Login as bob.
                form = urlencode({"username": "bob", "password": "password123", "next": "/"}).encode("utf-8")
                conn.request(
                    "POST",
                    "/login",
                    body=form,
                    headers={"Content-Type": "application/x-www-form-urlencoded", "Content-Length": str(len(form))},
                )
                res = conn.getresponse()
                res.read()
                self.assertEqual(res.status, 303)
                c = SimpleCookie()
                c.load(res.getheader("set-cookie") or "")
                bob_cookie = c.get("od_sess").value if c.get("od_sess") else ""
                self.assertTrue(bob_cookie)

                # Bob sees incoming share and can list it.
                conn.request("GET", "/api/shares/incoming", headers={"Cookie": f"od_sess={bob_cookie}"})
                res = conn.getresponse()
                incoming = json.loads(res.read().decode("utf-8"))
                self.assertTrue(incoming["ok"])
                self.assertTrue(any(int(x["id"]) == sid_notes for x in incoming.get("shares") or ()))

                conn.request(
                    "GET",
                    f"/api/shared/list?sid={sid_notes}&path=",
                    headers={"Cookie": f"od_sess={bob_cookie}"},
                )
                res = conn.getresponse()
                listed = json.loads(res.read().decode("utf-8"))
                self.assertTrue(listed["ok"])
                names = [it["name"] for it in listed.get("items") or ()]
                self.assertIn("a.txt", names)

                # Read-only share listing must not create missing directories.
                conn.request(
                    "GET",
                    f"/api/shared/list?sid={sid_notes}&path=made-by-bob",
                    headers={"Cookie": f"od_sess={bob_cookie}"},
                )
                res = conn.getresponse()
                out = json.loads(res.read().decode("utf-8"))
                self.assertFalse(out["ok"])
                self.assertIn(res.status, (400, 404))

                # Confirm admin doesn't see an implicitly created folder.
                form = urlencode({"username": "admin", "password": "password123", "next": "/"}).encode("utf-8")
                conn.request(
                    "POST",
                    "/login",
                    body=form,
                    headers={"Content-Type": "application/x-www-form-urlencoded", "Content-Length": str(len(form))},
                )
                res = conn.getresponse()
                res.read()
                self.assertEqual(res.status, 303)
                c = SimpleCookie()
                c.load(res.getheader("set-cookie") or "")
                admin_cookie_again = c.get("od_sess").value if c.get("od_sess") else ""
                self.assertTrue(admin_cookie_again)

                conn.request("GET", "/api/list?path=notes", headers={"Cookie": f"od_sess={admin_cookie_again}"})
                res = conn.getresponse()
                data = json.loads(res.read().decode("utf-8"))
                self.assertTrue(data["ok"])
                names = [it["name"] for it in data.get("items") or ()]
                self.assertNotIn("made-by-bob", names)

                # Read-only share should reject writes.
                conn.request(
                    "DELETE",
                    f"/api/shared/delete?sid={sid_notes}&path=a.txt",
                    headers={"Cookie": f"od_sess={bob_cookie}"},
                )
                res = conn.getresponse()
                denied = json.loads(res.read().decode("utf-8"))
                self.assertFalse(denied["ok"])
                self.assertEqual(denied.get("status") or res.status, 403)

                # Share a file read-write and allow bob to edit.
                # Switch back to admin by logging in again.
                form = urlencode({"username": "admin", "password": "password123", "next": "/"}).encode("utf-8")
                conn.request(
                    "POST",
                    "/login",
                    body=form,
                    headers={"Content-Type": "application/x-www-form-urlencoded", "Content-Length": str(len(form))},
                )
                res = conn.getresponse()
                res.read()
                self.assertEqual(res.status, 303)
                c = SimpleCookie()
                c.load(res.getheader("set-cookie") or "")
                admin_cookie2 = c.get("od_sess").value if c.get("od_sess") else ""
                self.assertTrue(admin_cookie2)

                body = b"orig"
                conn.request(
                    "PUT",
                    "/api/upload?path=&name=hello.txt",
                    body=body,
                    headers={
                        "Content-Type": "application/octet-stream",
                        "Content-Length": str(len(body)),
                        "Cookie": f"od_sess={admin_cookie2}",
                    },
                )
                res = conn.getresponse()
                res.read()
                self.assertEqual(res.status, 200)

                out = _req_json(
                    conn,
                    "POST",
                    "/api/shares/create",
                    {"path": "hello.txt", "to": "bob", "perm": "rw"},
                    headers={"Cookie": f"od_sess={admin_cookie2}"},
                )
                self.assertTrue(out["ok"])
                sid_file = int(out["id"])

                # Log back in as bob and save via shared endpoint (path="" targets shared file root).
                form = urlencode({"username": "bob", "password": "password123", "next": "/"}).encode("utf-8")
                conn.request(
                    "POST",
                    "/login",
                    body=form,
                    headers={"Content-Type": "application/x-www-form-urlencoded", "Content-Length": str(len(form))},
                )
                res = conn.getresponse()
                res.read()
                self.assertEqual(res.status, 303)
                c = SimpleCookie()
                c.load(res.getheader("set-cookie") or "")
                bob_cookie2 = c.get("od_sess").value if c.get("od_sess") else ""
                self.assertTrue(bob_cookie2)

                out = _req_json(
                    conn,
                    "POST",
                    "/api/shared/save",
                    {"sid": sid_file, "path": "", "content": "changed"},
                    headers={"Cookie": f"od_sess={bob_cookie2}"},
                )
                self.assertTrue(out["ok"])

                conn.request(
                    "GET",
                    f"/api/shared/download?sid={sid_file}&path=",
                    headers={"Cookie": f"od_sess={bob_cookie2}"},
                )
                res = conn.getresponse()
                data = res.read()
                self.assertEqual(res.status, 200)
                self.assertIn(b"changed", data)

                # Revoke as admin and confirm bob loses access.
                form = urlencode({"username": "admin", "password": "password123", "next": "/"}).encode("utf-8")
                conn.request(
                    "POST",
                    "/login",
                    body=form,
                    headers={"Content-Type": "application/x-www-form-urlencoded", "Content-Length": str(len(form))},
                )
                res = conn.getresponse()
                res.read()
                self.assertEqual(res.status, 303)
                c = SimpleCookie()
                c.load(res.getheader("set-cookie") or "")
                admin_cookie3 = c.get("od_sess").value if c.get("od_sess") else ""
                self.assertTrue(admin_cookie3)

                out = _req_json(
                    conn,
                    "POST",
                    "/api/shares/revoke",
                    {"id": sid_file},
                    headers={"Cookie": f"od_sess={admin_cookie3}"},
                )
                self.assertTrue(out["ok"])

                conn.request(
                    "GET",
                    f"/api/shared/download?sid={sid_file}&path=",
                    headers={"Cookie": f"od_sess={bob_cookie2}"},
                )
                res = conn.getresponse()
                res.read()
                self.assertIn(res.status, (404, 400))
            finally:
                httpd.shutdown()
                httpd.server_close()
                t.join(timeout=2)

    def test_sandbox_host_allowlist_blocks_non_local_hosts(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            data_dir = Path(td) / "data"
            data_dir.mkdir()

            cfg = Config(
                data_dir=data_dir,
                host="127.0.0.1",
                port=0,
                auth_mode="disabled",
                token=None,
                setup_token=None,
                db_path=data_dir / "offbrand_drive.sqlite3",
                session_ttl_seconds=3600,
                cookie_secure=False,
                max_upload_bytes=1 * 1024 * 1024,
                max_text_bytes=1024 * 1024,
                sandbox=True,
                sandbox_allowed_hosts=("localhost", "127.0.0.1", "[::1]"),
            )

            try:
                httpd = ThreadingHTTPServer((cfg.host, 0), OffbrandHandler)
            except PermissionError:
                self.skipTest("socket bind not permitted in this environment")
            httpd.cfg = cfg  # type: ignore[attr-defined]
            port = httpd.server_address[1]

            t = threading.Thread(target=httpd.serve_forever, kwargs={"poll_interval": 0.05}, daemon=True)
            t.start()
            time.sleep(0.05)

            try:
                conn = HTTPConnection("127.0.0.1", port, timeout=2)

                conn.request("GET", "/healthz", headers={"Host": "evil.example"})
                res = conn.getresponse()
                res.read()
                self.assertEqual(res.status, 403)

                conn.request("GET", "/healthz", headers={"Host": "localhost"})
                res = conn.getresponse()
                body = res.read().decode("utf-8", errors="replace")
                self.assertEqual(res.status, 200)
                self.assertIn("ok", body)
            finally:
                httpd.shutdown()
                httpd.server_close()
                t.join(timeout=2)

    def test_setup_requires_setup_token_when_configured(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            data_dir = Path(td) / "data"
            data_dir.mkdir()
            db_path = data_dir / "offbrand_drive.sqlite3"
            init_db(db_path)

            cfg = Config(
                data_dir=data_dir,
                host="127.0.0.1",
                port=0,
                auth_mode="users",
                token=None,
                setup_token="sekrit",
                db_path=db_path,
                session_ttl_seconds=3600,
                cookie_secure=False,
                max_upload_bytes=1 * 1024 * 1024,
                max_text_bytes=1024 * 1024,
            )

            try:
                httpd = ThreadingHTTPServer((cfg.host, 0), OffbrandHandler)
            except PermissionError:
                self.skipTest("socket bind not permitted in this environment")
            httpd.cfg = cfg  # type: ignore[attr-defined]
            port = httpd.server_address[1]

            t = threading.Thread(target=httpd.serve_forever, kwargs={"poll_interval": 0.05}, daemon=True)
            t.start()
            time.sleep(0.05)

            try:
                conn = HTTPConnection("127.0.0.1", port, timeout=2)

                form = urlencode({"username": "admin", "password": "password123", "password2": "password123"}).encode(
                    "utf-8"
                )
                conn.request(
                    "POST",
                    "/setup",
                    body=form,
                    headers={"Content-Type": "application/x-www-form-urlencoded", "Content-Length": str(len(form))},
                )
                res = conn.getresponse()
                body = res.read().decode("utf-8", errors="replace")
                self.assertEqual(res.status, 200)
                self.assertIn("invalid setup token", body.lower())

                form = urlencode(
                    {
                        "setup_token": "sekrit",
                        "username": "admin",
                        "password": "password123",
                        "password2": "password123",
                    }
                ).encode("utf-8")
                conn.request(
                    "POST",
                    "/setup",
                    body=form,
                    headers={"Content-Type": "application/x-www-form-urlencoded", "Content-Length": str(len(form))},
                )
                res = conn.getresponse()
                res.read()
                self.assertEqual(res.status, 303)
            finally:
                httpd.shutdown()
                httpd.server_close()
                t.join(timeout=2)
