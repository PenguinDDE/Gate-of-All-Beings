"""Member moderation: who may read a private persona, and what the audit surfaces expose."""

import json
import os
import socket
import sqlite3
import subprocess
import sys
import tempfile
import time
import unittest
import urllib.error
import urllib.request
from contextlib import closing
from http.cookies import SimpleCookie
from pathlib import Path

HUIGUAN = Path(__file__).resolve().parents[1]
PASSWORD = "test-password-123"
LAUNCH = r'''
import sys, http.server
sys.path.insert(0, sys.argv[1])
sys.path.insert(0, str(__import__("pathlib").Path(sys.argv[1]).parents[1] / "services" / "platform"))
from storage_paths import initialize_storage; initialize_storage(); import server_huiguan as s
s.init_user_db()
conn = s.db()
for uid, username, role, status in ((1, "admin_one", "admin", "active"), (2, "elder_one", "elder", "active"),
                                    (3, "plain_one", "executor", "active"), (4, "banned_admin", "admin", "banned")):
    conn.execute("INSERT INTO local_users (uid, username, pass_hash, nickname, role, status, created_at, last_login) VALUES (?,?,?,?,?,?,?,?)",
                 (uid, username, s.hash_password("test-password-123"), username, role, status, s.now_iso(), s.now_iso()))
conn.execute("INSERT INTO users (user_id, nickname, first_login, last_login) VALUES ('7','站长','2026-01-01','2026-01-01')")
conn.commit(); conn.close()
with s.character_store().transaction(write=True) as session:
    for ident, code, secret in ((("local","1"),"AA01","admin"), (("local","2"),"AA02","elder"),
                                (("local","3"),"AA03","plain"), (("usso","7"),"AA07","env-admin"),
                                (("local","4"),"AA04","banned-admin"),
                                (("local","3"),"AA05","never-submitted"),
                                (("local","2"),"AA03","other-owner")):
        session.save({"kind": ident[0], "uid": ident[1]},
                     {"code": code, "data": {"name": code, "coc": {"secret": secret}},
                      **({"html": '<div>SECRET-SHOWCASE</div><img src="/assets/uploads/'
                                 + "a" * 32 + '.png"> %3Cimg src=x onerror=alert(1)%3E'}
                         if secret == "plain" else {})})
http.server.ThreadingHTTPServer(('127.0.0.1', int(sys.argv[2])), s.Handler).serve_forever()
'''

def free_port():
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


class Client:
    def __init__(self, base):
        self.base = base
        self.session = ""

    def call(self, path, body=None):
        data = None if body is None else json.dumps(body, ensure_ascii=False).encode()
        headers = {"Content-Type": "application/json"}
        if self.session:
            headers["Cookie"] = "session=" + self.session
        request = urllib.request.Request(self.base + path, data=data, headers=headers)
        try:
            with urllib.request.urlopen(request, timeout=10) as response:
                cookie = SimpleCookie()
                for header in response.headers.get_all("Set-Cookie") or []:
                    cookie.load(header)
                if "session" in cookie:
                    self.session = cookie["session"].value
                return response.status, json.loads(response.read() or b"{}")
        except urllib.error.HTTPError as error:
            with error:
                return error.code, json.loads(error.read() or b"{}")


class MemberAuditTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.root = tempfile.TemporaryDirectory()
        app = Path(cls.root.name) / "apps" / "huiguan"
        app.mkdir(parents=True)
        port = free_port()
        env = dict(os.environ, IRIDESCENTLY_STORAGE_ROOT=cls.root.name,
                   IRIDESCENTLY_ENVIRONMENT="test", HX_SSO_SECRET="test-only-secret")
        for key in ("DATA", "ASSETS", "CACHE", "RELEASE", "BACKUP", "PROJECT"):
            env.pop(f"IRIDESCENTLY_{key}_ROOT", None)
        cls.proc = subprocess.Popen([sys.executable, "-c", LAUNCH, str(HUIGUAN), str(port)], env=env,
                                    stdout=subprocess.DEVNULL, stderr=None)
        cls.base = f"http://127.0.0.1:{port}"
        for _ in range(100):
            try:
                urllib.request.urlopen(cls.base + "/api/fan/list", timeout=1).close()
                break
            except OSError:
                time.sleep(0.1)

    @classmethod
    def tearDownClass(cls):
        cls.proc.terminate()
        cls.proc.wait(10)
        cls.root.cleanup()

    def raw(self, client, path):
        headers = {"Cookie": "session=" + client.session} if client.session else {}
        request = urllib.request.Request(self.base + path, headers=headers)
        try:
            with urllib.request.urlopen(request, timeout=10) as response:
                return response.status, response.read().decode("utf-8", "replace")
        except urllib.error.HTTPError as error:
            with error:
                return error.code, error.read().decode("utf-8", "replace")

    def login(self, username):
        client = Client(self.base)
        status, result = client.call("/api/auth", {"username": username, "password": PASSWORD})
        self.assertEqual(status, 200, result)
        return client

    def read(self, client, kind, uid, code):
        return client.call(f"/api/member/character?owner_kind={kind}&owner_uid={uid}&code={code}")

    def test_anonymous_cannot_read_personas(self):
        status, _ = self.read(Client(self.base), "local", "3", "AA03")
        self.assertEqual(status, 401)

    def test_elder_cannot_read_unpublished_personas(self):
        # 未公开设定只给管理员和馆长（站长），长老是普通用户，不能看。
        elder = self.login("elder_one")
        for kind, uid, code in (("local", "3", "AA03"), ("local", "2", "AA02"),
                                ("local", "1", "AA01"), ("usso", "7", "AA07")):
            self.assertEqual(self.read(elder, kind, uid, code)[0], 403, (kind, uid))

    def test_admin_can_audit_banned_admin_persona(self):
        admin = self.login("admin_one")
        status, result = self.read(admin, "local", "4", "AA04")
        self.assertEqual(status, 200, result)
        self.assertEqual(result["data"]["coc"]["secret"], "banned-admin")

    def test_owner_uid_must_be_ascii_digits(self):
        admin = self.login("admin_one")
        self.assertEqual(self.read(admin, "local", "%C2%B2", "AA03")[0], 400)

    def test_admin_reads_every_persona(self):
        admin = self.login("admin_one")
        for kind, uid, code in (("local", "1", "AA01"), ("local", "2", "AA02"),
                                ("local", "3", "AA03"), ("usso", "7", "AA07")):
            self.assertEqual(self.read(admin, kind, uid, code)[0], 200, (kind, uid))
        self.assertEqual(self.read(admin, "local", "3", "NOPE")[0], 404)

    def test_member_preview_requires_exact_owner_and_code(self):
        admin = self.login("admin_one")
        for query in ("code=AA03", "owner_kind=local&code=AA03", "owner_uid=3&code=AA03",
                      "owner_kind=local&owner_uid=3"):
            self.assertEqual(admin.call("/api/member/character?" + query)[0], 400)
        for uid, secret in (("2", "other-owner"), ("03", "plain")):
            status, result = self.read(admin, "local", uid, "AA03")
            self.assertEqual(status, 200, result)
            self.assertEqual(result["data"]["coc"]["secret"], secret)
        self.assertEqual(self.read(admin, "usso", "3", "AA03")[0], 404)

    def test_elder_cannot_list_personas(self):
        elder = self.login("elder_one")
        status, _ = elder.call("/api/member/characters")
        self.assertEqual(status, 403)
        admin = self.login("admin_one")
        status, result = admin.call("/api/member/characters")
        self.assertEqual(status, 200, result)
        self.assertEqual({r["owner"] for r in result["characters"]}, {"local:1", "local:2", "local:3", "7", "local:4"})

    def test_unsubmitted_personas_are_listed_and_auditable(self):
        admin = self.login("admin_one")
        status, result = admin.call("/api/member/characters")
        rows = {r["code"]: r for r in result["characters"]}
        self.assertFalse(rows["AA05"]["submitted"])  # 只登记、没送审
        self.assertEqual(self.read(admin, "local", "3", "AA05")[0], 200)
        db = next(Path(self.root.name).rglob("users.db"))
        conn = sqlite3.connect(str(db))
        conn.execute("INSERT INTO fan_characters (user_kind, user_uid, name, code) VALUES ('local','3','AA05','AA05')")
        conn.commit(); conn.close()
        status, result = admin.call("/api/member/characters")
        self.assertTrue({r["code"]: r for r in result["characters"]}["AA05"]["submitted"])

    def test_unapproved_show_page_is_not_public(self):
        path = "/api/get-character?code=AA03"
        status, body = self.raw(Client(self.base), path)
        self.assertEqual(status, 404, body)
        self.assertEqual(self.raw(self.login("elder_one"), path)[0], 404)
        owner = self.login("plain_one")
        status, body = self.raw(owner, path)
        self.assertEqual(status, 200, body)
        self.assertIn("SECRET-SHOWCASE", body)
        # 只解码单个地址；文档里的百分号编码标签不能被还原成可执行标签。
        self.assertIn("%3Cimg", body)
        self.assertNotIn("<img src=x onerror", body)
        self.assertEqual(self.raw(self.login("admin_one"), path)[0], 200)
        db = next(Path(self.root.name).rglob("users.db"))
        with closing(sqlite3.connect(db)) as conn, conn:
            other = conn.execute("""INSERT INTO fan_characters (user_kind, user_uid, name, code, is_public, review_status)
                                    VALUES ('local','2','OTHER-SHOWCASE','AA03',1,'approved')""").lastrowid
            own = conn.execute("""INSERT INTO fan_characters (user_kind, user_uid, name, code, is_public, review_status)
                                  VALUES ('local','3','AA03','AA03',1,'pending')""").lastrowid
        try:
            status, body = self.raw(Client(self.base), path)
            self.assertEqual(status, 200, body)
            self.assertIn("OTHER-SHOWCASE", body)
            self.assertNotIn("SECRET-SHOWCASE", body)
            with closing(sqlite3.connect(db)) as conn, conn:
                conn.execute("UPDATE fan_characters SET is_public=0 WHERE id=?", (other,))
            self.assertEqual(self.raw(Client(self.base), path)[0], 404)
            with closing(sqlite3.connect(db)) as conn, conn:
                conn.execute("UPDATE fan_characters SET review_status='approved', is_public=0 WHERE id=?", (own,))
            self.assertEqual(self.raw(Client(self.base), path)[0], 404)
            with closing(sqlite3.connect(db)) as conn, conn:
                conn.execute("UPDATE fan_characters SET is_public=1 WHERE id=?", (own,))
            status, body = self.raw(Client(self.base), path)
            self.assertEqual(status, 200, body)
            self.assertIn("SECRET-SHOWCASE", body)
        finally:
            with closing(sqlite3.connect(db)) as conn, conn:
                conn.execute("DELETE FROM fan_characters WHERE id IN (?,?)", (own, other))

    def test_login_ip_is_recorded_and_shown(self):
        plain = self.login("plain_one")
        plain.call("/api/auth", {"username": "plain_one", "password": PASSWORD})
        status, result = plain.call("/api/member/users")
        self.assertEqual(status, 403)
        admin = self.login("admin_one")
        status, result = admin.call("/api/member/users")
        self.assertEqual(status, 200, result)
        me = next(u for u in result["users"] if u["name"] == "plain_one")
        self.assertEqual(me["last_ip"], "127.0.0.1")
        self.assertEqual(me["prev_ip"], "127.0.0.1")

    def test_elder_cannot_appoint_fan_reviewer_or_edit_missing_account(self):
        elder = self.login("elder_one")
        status, _ = elder.call("/api/member/user/update",
                               {"kind": "local", "uid": "3", "set": {"is_fan_reviewer": True}})
        self.assertEqual(status, 403)
        status, _ = elder.call("/api/member/user/update",
                               {"kind": "local", "uid": "3", "set": {"is_fan_reviewer": False}})
        self.assertEqual(status, 200)
        status, _ = elder.call("/api/member/user/update",
                               {"kind": "local", "uid": "999", "set": {"edit_role": "scribe"}})
        self.assertEqual(status, 404)
        # 1 == True 在 Python 里成立，非布尔值必须直接拒绝，不能绕过上面的任命守卫。
        status, _ = elder.call("/api/member/user/update",
                               {"kind": "local", "uid": "3", "set": {"is_fan_reviewer": 1}})
        self.assertEqual(status, 400)

    def test_admin_update_of_unknown_usso_is_404(self):
        admin = self.login("admin_one")
        status, _ = admin.call("/api/member/user/update",
                               {"kind": "usso", "uid": "999999", "set": {"role": "executor"}})
        self.assertEqual(status, 404)

    def test_legacy_admin_update_keeps_admin_permission(self):
        patch = {"kind": "local", "uid": "3", "set": {"edit_role": "none"}}
        path = "/api/admin/user/update"
        self.assertEqual(Client(self.base).call(path, patch)[0], 401)
        for username in ("plain_one", "elder_one"):
            self.assertEqual(self.login(username).call(path, patch)[0], 403)
        self.assertEqual(self.login("admin_one").call(path, patch)[0], 200)
        self.assertEqual(self.login("elder_one").call("/api/member/user/update", patch)[0], 200)

    def test_elder_does_not_see_login_ips(self):
        elder = self.login("elder_one")
        status, result = elder.call("/api/member/users")
        self.assertEqual(status, 200, result)
        me = next(u for u in result["users"] if u["name"] == "plain_one")
        self.assertEqual((me["last_ip"], me["prev_ip"]), ("", ""))

    def test_admin_account_actions_normalize_local_uid(self):
        admin = self.login("admin_one")
        for path in ("/api/admin/user/delete", "/api/admin/reset-password",
                     "/api/admin/user/update", "/api/member/user/update"):
            for uid in ("01", " 1", "1.0"):
                with self.subTest(path=path, uid=uid):
                    status, result = admin.call(path, {"kind": "local", "uid": uid, "set": {"status": "banned"}})
                    self.assertEqual(status, 400, result)
        self.login("admin_one")

    def test_login_ip_retention_clears_current_and_previous_in_both_tables(self):
        admin = self.login("admin_one")
        db = next(Path(self.root.name).rglob("users.db"))
        fresh = "datetime('now','-179 days')"
        expired = "datetime('now','-181 days')"
        accounts = (("local_users", "uid", "2", "local"), ("users", "user_id", "7", "usso"))
        try:
            # A fresh last login must not extend the lifetime of the older IP.
            for last, previous, expected in ((fresh, expired, ("192.0.2.1", "")),
                                             (expired, expired, ("", ""))):
                with closing(sqlite3.connect(db)) as conn, conn:
                    for table, key, uid, _ in accounts:
                        conn.execute(f"""UPDATE {table} SET last_ip='192.0.2.1', prev_ip='192.0.2.2',
                                         last_ip_at={last}, prev_ip_at={previous} WHERE {key}=?""", (uid,))
                for endpoint in ("/api/member/users", "/api/admin/users"):
                    status, result = admin.call(endpoint)
                    self.assertEqual(status, 200, result)
                    users = {(u["kind"], str(u["uid"])): u for u in result["users"]}
                    for _, _, uid, kind in accounts:
                        current = users[kind, uid]
                        self.assertEqual((current["last_ip"], current["prev_ip"]), expected)
                with closing(sqlite3.connect(db)) as conn:
                    for table, key, uid, _ in accounts:
                        self.assertEqual(conn.execute(
                            f"SELECT last_ip, prev_ip FROM {table} WHERE {key}=?", (uid,)).fetchone(), expected)
        finally:
            with closing(sqlite3.connect(db)) as conn, conn:
                for table, key, uid, _ in accounts:
                    conn.execute(f"UPDATE {table} SET last_ip='', prev_ip='', last_ip_at='', prev_ip_at='' WHERE {key}=?", (uid,))

    def test_delete_clears_account_recovery_rows(self):
        db = next(Path(self.root.name).rglob("users.db"))
        conn = sqlite3.connect(str(db))
        conn.execute("INSERT INTO local_users (uid, username, pass_hash, nickname, role, status, created_at, last_login) "
                     "VALUES (9,'doomed','x','doomed','executor','active','2026-01-01','2026-01-01')")
        conn.execute("INSERT INTO account_profiles (kind, uid) VALUES ('local','9')")
        conn.execute("INSERT INTO account_emails (kind, uid, email, email_norm, verified_at) "
                     "VALUES ('local','9','d@example.com','d@example.com','2026-01-01')")
        conn.commit(); conn.close()
        admin = self.login("admin_one")
        status, _ = admin.call("/api/admin/user/delete", {"kind": "local", "uid": "9"})
        self.assertEqual(status, 200)
        conn = sqlite3.connect(str(db))
        try:
            left = [conn.execute("SELECT COUNT(*) FROM local_users WHERE uid=9").fetchone()[0]]
            left += [conn.execute(f"SELECT COUNT(*) FROM {t} WHERE kind='local' AND uid='9'").fetchone()[0]
                     for t in ("account_profiles", "account_emails")]
        finally:
            conn.close()
        self.assertEqual(left, [0, 0, 0])
        self.login("admin_one")

    def test_prev_ip_is_the_previous_login_ip(self):
        plain = self.login("plain_one")
        db = next(Path(self.root.name).rglob("users.db"))
        conn = sqlite3.connect(str(db))
        conn.execute("UPDATE local_users SET last_ip='10.0.0.1', last_ip_at=datetime('now'), prev_ip='10.0.0.2' WHERE username='plain_one'")
        conn.commit(); conn.close()
        plain.call("/api/auth", {"username": "plain_one", "password": PASSWORD})
        admin = self.login("admin_one")
        status, result = admin.call("/api/member/users")
        me = next(u for u in result["users"] if u["name"] == "plain_one")
        self.assertEqual((me["last_ip"], me["prev_ip"]), ("127.0.0.1", "10.0.0.1"))


if __name__ == "__main__":
    unittest.main()
