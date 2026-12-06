"""Security-audit regressions: foreign Origins, throttling of every login identifier, no bootstrap
admin, a save budget, and upload checks that happen before the body is read.

Each test fails against the audited code and passes after the fix it names.
"""

import io
import json
import os
import socket
import subprocess
import sys
import tempfile
import time
import unittest
import urllib.error
import urllib.request
from pathlib import Path

from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[3] / "services" / "platform"))
from legal_consent import CURRENT_VERSION as LEGAL_VERSION  # noqa: E402

HUIGUAN = Path(__file__).resolve().parents[1]
LAUNCH = r'''
import sys, http.server, os, sqlite3
sys.path.insert(0, sys.argv[1])
sys.path.insert(0, str(__import__("pathlib").Path(sys.argv[1]).parents[1] / "services" / "platform"))
from storage_paths import initialize_storage; initialize_storage(); import server_huiguan as s
s.init_user_db()
# The shipped worldview database is not in a scratch storage root; give the sticker uploader its table.
os.makedirs(os.path.dirname(s.WV_DB), exist_ok=True)
os.makedirs(s.WV_IMG_DIR, exist_ok=True)
world = sqlite3.connect(s.WV_DB)
world.execute("CREATE TABLE IF NOT EXISTS character_images (id INTEGER PRIMARY KEY AUTOINCREMENT, character_id INTEGER, "
              "image_path TEXT, image_type TEXT, description TEXT, created_at TEXT)")
world.commit(); world.close()
conn = s.db()
# usso_passwords ships with the SSO database; a scratch database gets the columns the login query reads.
conn.execute("CREATE TABLE IF NOT EXISTS usso_passwords (user_id TEXT PRIMARY KEY, pass_hash TEXT NOT NULL, created_at TEXT, updated_at TEXT)")
conn.execute("INSERT OR REPLACE INTO users (user_id, nickname, email) VALUES ('4242', 'audit_usso', 'audit-usso@example.test')")
conn.execute("INSERT OR REPLACE INTO usso_passwords (user_id, pass_hash) VALUES ('4242', ?)", (s.hash_password('audit-usso-password-1'),))
conn.execute("INSERT INTO posters (user_kind, user_uid, user_name, char_code, is_public, created_at) "
             "VALUES ('local', '7', 'owner', 'AUDITPOSTER', 1, ?)", (s.now_iso(),))
conn.commit(); conn.close()
class EdgeHandler(s.Handler):
    # Stands in for portal ingress, which vouches for CF-Connecting-IP (see test_login_throttle).
    def parse_request(self):
        ok = super().parse_request()
        self._edge_identity_trusted = ok
        return ok
http.server.ThreadingHTTPServer(('127.0.0.1', int(sys.argv[2])), EdgeHandler).serve_forever()
'''


def free_port():
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


def png_bytes():
    buffer = io.BytesIO()
    Image.new("RGB", (4, 4), "red").save(buffer, "PNG")
    return buffer.getvalue()


class AuthHardeningTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.root = tempfile.TemporaryDirectory()
        (Path(cls.root.name) / "apps" / "huiguan").mkdir(parents=True)
        cls.port = free_port()
        env = dict(os.environ, IRIDESCENTLY_STORAGE_ROOT=cls.root.name,
                   IRIDESCENTLY_ENVIRONMENT="test", HX_SSO_SECRET="test-only-secret")
        for key in ("DATA", "ASSETS", "CACHE", "RELEASE", "BACKUP", "PROJECT"):
            env.pop(f"IRIDESCENTLY_{key}_ROOT", None)
        env.pop("TURNSTILE_SECRET_KEY", None)
        cls.proc = subprocess.Popen([sys.executable, "-c", LAUNCH, str(HUIGUAN), str(cls.port)], env=env,
                                    stdout=subprocess.DEVNULL, stderr=None)
        cls.base = f"http://127.0.0.1:{cls.port}"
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

    def request(self, path, body=None, headers=None, client_ip="198.51.100.30", data=None):
        raw = data if data is not None else json.dumps(body or {}).encode()
        merged = {"Content-Type": "application/json", "CF-Connecting-IP": client_ip,
                  "CF-Ray": "0123456789abcdef-HKG"}
        merged.update(headers or {})
        request = urllib.request.Request(self.base + path, data=raw, headers=merged)
        try:
            with urllib.request.urlopen(request, timeout=30) as response:
                return response.status, json.loads(response.read() or b"{}"), response.headers
        except urllib.error.HTTPError as error:
            with error:
                return error.code, json.loads(error.read() or b"{}"), error.headers

    def upload(self, path, cookie, metadata):
        boundary = "----auditboundary"
        head = (f"--{boundary}\r\nContent-Disposition: form-data; name=\"metadata\"\r\n\r\n"
                f"{json.dumps(metadata)}\r\n"
                f"--{boundary}\r\nContent-Disposition: form-data; name=\"image\"; filename=\"a.png\"\r\n"
                f"Content-Type: image/png\r\n\r\n").encode()
        payload = head + png_bytes() + f"\r\n--{boundary}--\r\n".encode()
        return self.request(path, headers={"Content-Type": f"multipart/form-data; boundary={boundary}",
                                           "Cookie": cookie}, data=payload)

    def test_foreign_origin_is_refused_but_sibling_roots_and_clients_without_one_are_not(self):
        payload = {"username": "nobody_here", "password": "wrong-password-1"}
        self.assertEqual(self.request("/api/auth", payload, {"Origin": "https://evil.example"})[0], 403)
        # The management app posts here with credentials from another root of the same domain map.
        self.assertNotEqual(self.request("/api/auth", payload,
                                         {"Origin": "https://zszm.iridescently.xyz"})[0], 403)
        self.assertNotEqual(self.request("/api/auth", payload)[0], 403)

    def test_email_identifiers_get_the_same_failure_budget_as_usernames(self):
        statuses = [self.request("/api/auth", {"username": "audit-usso@example.test", "password": "wrong-password"},
                                 client_ip="198.51.100.31")[0] for _ in range(9)]
        self.assertEqual(statuses, [401] * 8 + [429], statuses)

    def test_registration_never_grants_admin(self):
        for name in ("audit_first", "audit_second"):
            status, body, _ = self.request("/api/register", {
                "username": name, "password": "register-password-123", "email": name + "@example.test",
                "legal_version": LEGAL_VERSION}, client_ip="198.51.100.32")
            self.assertEqual(status, 200, body)
            self.assertFalse(body["user"].get("is_admin"), body)

    def test_color_scheme_saves_have_a_budget(self):
        statuses = [self.request("/api/color-schemes", {"primary_name": f"Audit{index}", "accent_name": "Accent",
                                                        "primary": "#112233", "accent": "#445566"},
                                 client_ip="198.51.100.33")[0] for index in range(21)]
        self.assertEqual(statuses, [200] * 20 + [429], statuses)

    def test_anonymous_oversized_sticker_upload_is_rejected_as_unauthenticated(self):
        head = (f"POST /api/official/sticker/upload HTTP/1.1\r\nHost: 127.0.0.1:{self.port}\r\n"
                "Content-Type: multipart/form-data; boundary=x\r\nContent-Length: 9000000\r\n"
                "CF-Connecting-IP: 198.51.100.34\r\nCF-Ray: 0123456789abcdef-HKG\r\nConnection: close\r\n\r\n")
        with socket.create_connection(("127.0.0.1", self.port), timeout=10) as sock:
            sock.sendall(head.encode())
            sock.settimeout(10)
            line = b""
            while b"\r\n" not in line:
                chunk = sock.recv(1024)
                if not chunk:
                    break
                line += chunk
        self.assertEqual(line.split(b" ")[1], b"401", line)  # 413 would mean the body was read first

    def test_sticker_uploads_have_a_daily_budget(self):
        status, body, headers = self.request("/api/register", {
            "username": "audit_sticker", "password": "register-password-123",
            "email": "audit_sticker@example.test", "legal_version": LEGAL_VERSION}, client_ip="198.51.100.35")
        self.assertEqual(status, 200, body)
        cookie = next(value.split(";", 1)[0] for key, value in headers.items()
                      if key.lower() == "set-cookie" and value.startswith("session="))
        statuses = [self.upload("/api/official/sticker/upload", cookie,
                                {"character_id": "", "filename": "a.png", "description": ""})[0] for _ in range(6)]
        self.assertEqual(statuses, [200] * 5 + [429], statuses)

    def test_public_poster_does_not_expose_its_owner_account(self):
        with urllib.request.urlopen(self.base + "/api/poster/get?code=AUDITPOSTER", timeout=10) as response:
            poster = json.loads(response.read())["poster"]
        self.assertEqual(poster["char_code"], "AUDITPOSTER")
        self.assertNotIn("user_uid", poster)
        self.assertNotIn("user_kind", poster)


if __name__ == "__main__":
    unittest.main()
