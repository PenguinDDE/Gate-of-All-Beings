"""Fan Review: the fan gallery, its fallback showcase and the B站 Toy only show approved entries.

Covers the reviewer role (granted by admin/elder or by an approved application), the review queue,
approve / reject, edits sending an entry back to review, the art / text / ai gallery views, and the
one-time migration that keeps entries that were already public before review existed.
"""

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
from http.cookies import SimpleCookie
from pathlib import Path

HUIGUAN = Path(__file__).resolve().parents[1]
PASSWORD = "test-password-123"
PRELUDE = r'''
import sys, http.server
sys.path.insert(0, sys.argv[1])
sys.path.insert(0, str(__import__("pathlib").Path(sys.argv[1]).parents[1] / "services" / "platform"))
from storage_paths import initialize_storage; initialize_storage(); import server_huiguan as s
'''
SEED = PRELUDE + r'''
s.init_user_db()
conn = s.db()
for username, role, reviewer in (("admin_user", "admin", 0), ("reviewer_user", "executor", 1),
                                 ("reviewer2_user", "executor", 1),
                                 ("author_user", "executor", 0), ("applicant_user", "executor", 0),
                                 ("elder_user", "elder", 0)):
    conn.execute("INSERT INTO local_users (username, pass_hash, nickname, role, status, is_fan_reviewer, created_at, last_login) VALUES (?,?,?,?,?,?,?,?)",
                 (username, s.hash_password("test-password-123"), username, role, "active", reviewer, s.now_iso(), s.now_iso()))
# Seeded Accounts have agreed to the current 《用户须知》/《隐私政策》 (uploads require it).
for (uid,) in conn.execute("SELECT uid FROM local_users").fetchall(): s.legal_consent.record(conn, "local", uid)
conn.commit(); conn.close()
http.server.ThreadingHTTPServer(('127.0.0.1', int(sys.argv[2])), s.Handler).serve_forever()
'''
# A database from before Fan Review: fan_characters without the review columns.
LEGACY = PRELUDE + r'''
import os, sqlite3
os.makedirs(os.path.dirname(s.USER_DB), exist_ok=True)
old = sqlite3.connect(s.USER_DB)
old.execute("DROP TABLE IF EXISTS fan_characters")  # importing the server may already have created the current schema
old.execute("""CREATE TABLE fan_characters (id INTEGER PRIMARY KEY AUTOINCREMENT, user_kind TEXT NOT NULL, user_uid TEXT NOT NULL,
    user_name TEXT DEFAULT '', name TEXT NOT NULL, type TEXT DEFAULT '', species TEXT DEFAULT '', gender TEXT DEFAULT '',
    faction TEXT DEFAULT '', ability TEXT DEFAULT '', appearance TEXT DEFAULT '', story TEXT DEFAULT '', image_data TEXT DEFAULT '',
    is_public INTEGER DEFAULT 1, code TEXT DEFAULT '', created_at TEXT, updated_at TEXT)""")
old.execute("INSERT INTO fan_characters (user_kind, user_uid, user_name, name, image_data, is_public, code) VALUES ('local','9','旧作者','旧公开','/assets/uploads/" + "c" * 32 + ".png',1,'OLD-1')")
old.execute("INSERT INTO fan_characters (user_kind, user_uid, user_name, name, image_data, is_public, code) VALUES ('local','9','旧作者','旧私密','/assets/uploads/" + "d" * 32 + ".png',0,'OLD-2')")
old.commit(); old.close()
s.init_user_db()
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

    def call(self, path, body=None, *, origin=None):
        data = None if body is None else json.dumps(body, ensure_ascii=False).encode()
        headers = {"Content-Type": "application/json"}
        if origin is not None:
            headers["Origin"] = origin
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


def start(test_class, launch):
    test_class.root = tempfile.TemporaryDirectory()
    (Path(test_class.root.name) / "apps" / "huiguan").mkdir(parents=True)
    port = free_port()
    env = dict(os.environ, IRIDESCENTLY_STORAGE_ROOT=test_class.root.name,
               IRIDESCENTLY_ENVIRONMENT="test", HX_SSO_SECRET="test-only-secret")
    for key in ("DATA", "ASSETS", "CACHE", "RELEASE", "BACKUP", "PROJECT"):
        env.pop(f"IRIDESCENTLY_{key}_ROOT", None)
    test_class.proc = subprocess.Popen([sys.executable, "-c", launch, str(HUIGUAN), str(port)], env=env,
                                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    test_class.base = f"http://127.0.0.1:{port}"
    for _ in range(100):
        try:
            urllib.request.urlopen(test_class.base + "/api/fan/list", timeout=1).close()
            return
        except OSError:
            time.sleep(0.1)
    stop(test_class)
    raise RuntimeError("huiguan test server did not start")


def stop(test_class):
    test_class.proc.terminate()
    test_class.proc.wait(10)
    test_class.root.cleanup()


def sheet(code, name, story, image=None, art_source=None):
    from test_fan_owner_edit import showcase_fixture
    data = {"code": code, "name": name, "story": story, "species": "猫妖"}
    if image:
        data["image"] = image
    if art_source:
        data["art_source"] = art_source
    return {"code": code, "data": data, "html": showcase_fixture(story)}


def upload(n):
    return "/assets/uploads/" + f"{n:064x}" + ".png"


class FanReviewTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        start(cls, SEED)

    @classmethod
    def tearDownClass(cls):
        stop(cls)

    def login(self, username):
        client = Client(self.base)
        status, result = client.call("/api/auth", {"username": username, "password": PASSWORD})
        self.assertEqual(status, 200, result)
        return client

    def listed(self, view="art", client=None):
        status, listing = (client or Client(self.base)).call("/api/fan/list?limit=60&view=" + view)
        self.assertEqual(status, 200, listing)
        return listing

    def codes(self, view="art"):
        return [c["code"] for c in self.listed(view)["characters"]]

    def my_row(self, client, code):
        _, mine = client.call("/api/fan/my")
        return next(r for r in mine["characters"] if r["code"] == code)

    def publish(self, client, *sheets):
        for body in sheets:
            self.assertEqual(client.call("/api/save-character", body)[0], 200)
        status, result = client.call("/api/fan/publish", {"character_codes": [b["code"] for b in sheets]})
        self.assertEqual(status, 200, result)
        return result

    def test_author_entry_waits_for_review_then_shows(self):
        author, reviewer = self.login("author_user"), self.login("reviewer_user")
        result = self.publish(author, sheet("R-1", "青岚", "第一版", upload(1), "human"))
        self.assertEqual((result["published"], result["pending"]), (1, 1))
        self.assertNotIn("R-1", self.codes())
        row = self.my_row(author, "R-1")
        self.assertEqual(row["review_status"], "pending")
        self.assertNotIn("reviewed_by", row)

        # 普通作者看不到审核队列，也不能做决定
        self.assertEqual(author.call("/api/fan/review/queue")[0], 403)
        self.assertEqual(author.call("/api/fan/review/decide", {"id": row["id"], "decision": "approve"})[0], 403)

        _, queue = reviewer.call("/api/fan/review/queue")
        item = next(r for r in queue["characters"] if r["code"] == "R-1")
        self.assertNotIn("user_uid", item)
        status, result = reviewer.call("/api/fan/review/decide", {"id": item["id"], "decision": "approve", "review_version": item["review_version"]})
        self.assertEqual((status, result["review_status"]), (200, "approved"))
        self.assertIn("R-1", self.codes())

        # 作者修改已通过的设表：内容变了就重新进入审核，审核前不在画廊
        self.assertEqual(author.call("/api/save-character", sheet("R-1", "青岚", "第二版", upload(1), "human"))[0], 200)
        self.assertEqual(self.my_row(author, "R-1")["review_status"], "pending")
        self.assertNotIn("R-1", self.codes())

    def test_stale_review_cannot_approve_edited_content(self):
        author, reviewer = self.login("author_user"), self.login("reviewer_user")
        self.publish(author, sheet("R-STALE", "旧稿", "审核员看到的内容", upload(3), "human"))
        _, queue = reviewer.call("/api/fan/review/queue")
        item = next(r for r in queue["characters"] if r["code"] == "R-STALE")
        body = {"id": item["id"], "decision": "approve", "review_version": item["review_version"]}
        self.assertEqual(author.call("/api/save-character", sheet("R-STALE", "新稿", "尚未审核的新内容", upload(3), "human"))[0], 200)
        self.assertEqual(reviewer.call("/api/fan/review/decide", body)[0], 409)
        self.assertEqual(self.my_row(author, "R-STALE")["review_status"], "pending")
        self.assertNotIn("R-STALE", self.codes())
        self.assertEqual(reviewer.call("/api/fan/review/decide", {"id": item["id"], "decision": "approve"})[0], 409)
        _, queue = reviewer.call("/api/fan/review/queue")
        current = next(r for r in queue["characters"] if r["code"] == "R-STALE")
        body["review_version"] = current["review_version"]
        self.assertEqual(reviewer.call("/api/fan/review/decide", body)[0], 200)
        self.assertIn("R-STALE", self.codes())

    def test_signed_in_public_review_referral_votes_and_closure(self):
        url = "/api/fan/public-review"
        guest = Client(self.base)
        author = self.login("author_user")
        reader = self.login("applicant_user")  # ordinary Account, not staff or a creator
        staff = self.login("reviewer_user")
        code = "R-PUBLIC-ROUND"
        self.publish(author, sheet(code, "燕回", "只展示这版故事\n联系 test@example.com"))
        self.publish(staff, sheet(code, "相同编号的另一个作者", "此稿不该参审"))

        def get_mine():
            return self.my_row(author, code)

        def get_rows():
            status, payload = reader.call(url)
            self.assertEqual(status, 200, payload)
            return [row for row in payload["characters"] if row["name"] == "燕回"]

        def manage(client, enabled, row=None, origin=None, round_id=None):
            row = row or get_mine()
            return client.call("/api/fan/review/public-round", {"id": row["id"], "enabled": enabled,
                               "review_version": row["review_version"], "round_id": round_id},
                               origin=origin or self.base)[0]

        def vote(client, round_id, choice):
            return client.call(url + "/vote", {"round_id": round_id, "vote": choice}, origin=self.base)[0]

        def get_queue_item():
            fan_id = get_mine()["id"]
            return next(r for r in staff.call("/api/fan/review/queue")[1]["characters"] if r["id"] == fan_id)

        self.assertEqual(guest.call(url)[0], 401)
        self.assertEqual(get_rows(), [])
        self.assertEqual(manage(reader, True), 403)
        self.assertEqual(manage(author, True), 403)
        self.assertEqual(manage(staff, True, row=self.my_row(staff, code)), 403)
        self.assertEqual(manage(staff, True, origin="https://other.example"), 403)
        self.assertEqual(manage(staff, True), 200)
        self.assertTrue(get_mine()["public_review_open"])
        first, = get_rows()
        self.assertEqual(first["story"], "只展示这版故事\n联系 [隐去联系信息]")
        self.assertEqual(set(first), {"round_id", "can_vote", "my_vote", "has_image",
                                     "name", "type", "species", "gender", "faction", "ability", "appearance", "story"})
        self.assertEqual(reader.call("/api/fan/review/queue")[0], 403)
        self.assertEqual(guest.call(url + "/image?round=" + first["round_id"])[0], 401)
        self.assertEqual(vote(guest, first["round_id"], "approve"), 401)
        self.assertEqual(vote(author, first["round_id"], "approve"), 403)
        self.assertEqual(vote(reader, first["round_id"], "approve"), 200)
        self.assertEqual(vote(reader, first["round_id"], "revise"), 200)
        self.assertEqual(get_rows()[0]["my_vote"], "revise")
        self.assertEqual(get_queue_item()["public_review_counts"], {"approve": 0, "revise": 1})
        self.assertEqual(get_mine()["review_status"], "pending")
        self.assertNotIn(code, self.codes("text"))

        self.assertEqual(manage(staff, False, round_id=first["round_id"]), 200)
        self.assertEqual(get_rows(), [])
        self.assertEqual(vote(reader, first["round_id"], "approve"), 404)
        self.assertEqual(manage(staff, True), 200)
        second, = get_rows()
        self.assertNotEqual(second["round_id"], first["round_id"])
        self.assertEqual(manage(staff, False, round_id=first["round_id"]), 409)
        self.assertEqual(get_queue_item()["public_review_counts"], {"approve": 0, "revise": 0})
        old = get_mine()
        self.assertEqual(author.call("/api/save-character", sheet(code, "燕回", "新版尚未同意公审"))[0], 200)
        self.assertEqual(manage(staff, True, row=old), 409)
        self.assertEqual(get_rows(), [])
        self.assertEqual(vote(reader, second["round_id"], "approve"), 404)

        self.assertEqual(manage(staff, True), 200)
        third, = get_rows()
        item = get_queue_item()
        decision = {"id": item["id"], "decision": "approve", "review_version": item["review_version"]}
        self.assertEqual(reader.call("/api/fan/review/decide", decision)[0], 403)
        self.assertEqual(staff.call("/api/fan/review/decide", decision)[0], 200)
        self.assertNotIn("public_review_counts", get_mine())
        self.assertEqual(get_rows(), [])
        self.assertEqual(vote(reader, third["round_id"], "revise"), 404)
        self.assertIn(code, self.codes("text"))

    def test_public_review_image_requires_login_and_a_live_round(self):
        from PIL import Image
        author, staff = self.login("author_user"), self.login("elder_user")
        reader = self.login("applicant_user")
        asset = upload(778)
        path = Path(self.root.name) / "test" / "assets" / "managed" / "huiguan" / "uploads" / asset.rsplit("/", 1)[-1]
        path.parent.mkdir(parents=True, exist_ok=True)
        Image.new("RGB", (12, 12), "#b0bfa0").save(path)
        code = "R-PUBLIC-IMAGE"
        self.publish(author, sheet(code, "青山行", "立绘权限测试", asset, "human"))
        row = self.my_row(author, code)
        url = "/api/fan/review/public-round"
        start = {"id": row["id"], "enabled": True, "review_version": row["review_version"]}
        self.assertEqual(staff.call(url, start, origin=self.base)[0], 200)
        _, listing = reader.call("/api/fan/public-review")
        item = next(r for r in listing["characters"] if r["name"] == "青山行")
        self.assertTrue(item["has_image"])
        self.assertNotIn(asset, json.dumps(item))
        image_url = "/api/fan/public-review/image?round=" + item["round_id"]
        self.assertEqual(Client(self.base).call(image_url)[0], 401)
        request = urllib.request.Request(self.base + image_url, headers={"Cookie": "session=" + reader.session})
        with urllib.request.urlopen(request, timeout=10) as response:
            self.assertEqual(response.headers.get_content_type(), "image/webp")
            self.assertEqual(response.headers["Cache-Control"], "private, no-store")
            self.assertEqual(response.read()[:4], b"RIFF")
        self.assertEqual(author.call("/api/fan/toggle", {"id": row["id"], "is_public": False})[0], 200)
        with self.assertRaises(urllib.error.HTTPError) as error:
            urllib.request.urlopen(request, timeout=10)
        error.exception.close()
        self.assertEqual(error.exception.code, 404)

    def test_other_reviewer_cannot_overwrite_a_completed_review(self):
        author = self.login("author_user")
        first, second = self.login("reviewer_user"), self.login("elder_user")
        self.publish(author, sheet("R-TWO", "双人审核", "设定", upload(8), "human"))
        _, queue = first.call("/api/fan/review/queue")
        item = next(r for r in queue["characters"] if r["code"] == "R-TWO")
        body = {"id": item["id"], "review_version": item["review_version"]}
        self.assertEqual(first.call("/api/fan/review/decide", dict(body, decision="approve"))[0], 200)
        self.assertEqual(second.call("/api/fan/review/decide", dict(body, decision="reject", note="旧页面退回"))[0], 409)
        self.assertEqual(self.my_row(author, "R-TWO")["review_status"], "approved")
        _, queue = second.call("/api/fan/review/queue")
        self.assertNotIn(item["id"], [r["id"] for r in queue["characters"]])

    def test_reject_needs_a_note_and_republish_resubmits(self):
        author, reviewer = self.login("author_user"), self.login("reviewer_user")
        self.publish(author, sheet("R-2", "赤羽", "设定", upload(2), "human"))
        fid = self.my_row(author, "R-2")["id"]
        _, queue = reviewer.call("/api/fan/review/queue")
        version = next(r["review_version"] for r in queue["characters"] if r["id"] == fid)
        self.assertEqual(reviewer.call("/api/fan/review/decide", {"id": fid, "decision": "reject"})[0], 400)
        status, _ = reviewer.call("/api/fan/review/decide", {"id": fid, "decision": "reject", "note": "立绘看不清，请换一张", "review_version": version})
        self.assertEqual(status, 200)
        row = self.my_row(author, "R-2")
        self.assertEqual((row["review_status"], row["review_note"]), ("rejected", "立绘看不清，请换一张"))
        self.assertNotIn("R-2", self.codes())
        # 取消公开再重新公开 = 重新提交审核
        author.call("/api/fan/toggle", {"id": fid, "is_public": False})
        status, result = author.call("/api/fan/toggle", {"id": fid, "is_public": True})
        self.assertEqual((status, result["review_status"]), (200, "pending"))

    def test_views_split_art_text_and_ai(self):
        admin = self.login("admin_user")
        result = self.publish(admin, sheet("V-ART", "有图", "有图", upload(10), "human"),
                              sheet("V-TEXT", "文字设", "只有文字"),
                              sheet("V-AI", "AI 立绘", "AI", upload(11), "ai"))
        # 管理员自己的公开也要经他人审核（不能自审）。
        self.assertEqual(result["pending"], 3)
        reviewer = self.login("reviewer_user")
        _, queue = reviewer.call("/api/fan/review/queue")
        for item in [r for r in queue["characters"] if r["code"] in ("V-ART", "V-TEXT", "V-AI")]:
            self.assertEqual(reviewer.call("/api/fan/review/decide", {
                "id": item["id"], "decision": "approve",
                "review_version": item["review_version"]})[0], 200)
        self.assertIn("V-ART", self.codes("art"))
        self.assertNotIn("V-TEXT", self.codes("art"))
        self.assertNotIn("V-AI", self.codes("art"))
        self.assertEqual(self.codes("text").count("V-TEXT"), 1)
        self.assertEqual(self.codes("ai").count("V-AI"), 1)
        listing = self.listed("art")
        self.assertEqual(set(listing["counts"]), {"art", "text", "ai"})
        self.assertEqual(Client(self.base).call("/api/fan/list?view=bogus")[0], 400)
        # 管理员也不能审自己的设表；由另一位审核员把立绘来源更正为 AI。
        fid = self.my_row(admin, "V-ART")["id"]
        item = next(r for r in self.listed(client=reviewer)["characters"] if r["id"] == fid)
        own_status, own = admin.call("/api/fan/review/decide", {"id": fid, "decision": "approve", "art_source": "ai", "review_version": item["review_version"]})
        self.assertEqual((own_status, own["code"]), (403, "fan_self_review_forbidden"))
        status, _ = reviewer.call("/api/fan/review/decide", {"id": fid, "decision": "approve", "art_source": "ai", "review_version": item["review_version"]})
        self.assertEqual(status, 200)
        self.assertNotIn("V-ART", self.codes("art"))
        self.assertIn("V-ART", self.codes("ai"))
        # B站 Toy 与画廊默认分区同一口径
        with urllib.request.urlopen(self.base + "/api/toy/archive", timeout=10) as res:
            toy = [c["code"] for c in json.loads(res.read())["fan"]]
        for hidden in ("V-TEXT", "V-AI", "V-ART"):
            self.assertNotIn(hidden, toy)

    def test_reviewer_role_by_application_and_by_member_admin(self):
        applicant, admin, elder = self.login("applicant_user"), self.login("admin_user"), self.login("elder_user")
        _, me = applicant.call("/api/user")
        self.assertEqual((me["can_review_fan"], me["fan_reviewer_pending"]), (False, False))
        status, result = applicant.call("/api/fan/reviewer-apply", {"message": "常在群里，愿意帮忙审核"})
        self.assertEqual(status, 200, result)
        self.assertEqual(applicant.call("/api/fan/reviewer-apply", {"message": "再来一次"})[0], 409)
        _, me = applicant.call("/api/user")
        self.assertEqual((me["fan_reviewer_pending"], me["scribe_pending"]), (True, False))
        # 编辑申请与审核员申请互不占用
        self.assertEqual(applicant.call("/api/official/scribe-apply", {"message": "也想当编辑"})[0], 200)

        _, requests = admin.call("/api/admin/scribe-requests")
        mine = {r["requested_role"]: r for r in requests["requests"] if r["user_name"] == "applicant_user"}
        self.assertEqual(set(mine), {"scribe", "fan_reviewer"})
        self.assertEqual(admin.call("/api/admin/scribe/decide", {"id": mine["fan_reviewer"]["id"], "approve": True})[0], 200)
        _, me = applicant.call("/api/user")
        self.assertEqual((me["can_review_fan"], me["is_fan_reviewer"], me["edit_role"]), (True, True, "none"))

        # 长老在成员管理里撤销 / 授予审核员
        _, members = elder.call("/api/member/users")
        target = next(u for u in members["users"] if u["name"] == "applicant_user")
        self.assertTrue(target["is_fan_reviewer"])
        status, _ = elder.call("/api/member/user/update", {"kind": "local", "uid": target["uid"], "set": {"is_fan_reviewer": False}})
        self.assertEqual(status, 200)
        _, me = applicant.call("/api/user")
        self.assertFalse(me["can_review_fan"])
        self.assertEqual(elder.call("/api/member/user/update", {"kind": "local", "uid": target["uid"], "set": {"is_fan_reviewer": "yes"}})[0], 400)


    def test_image_requires_declared_art_source(self):
        author = self.login("author_user")
        self.assertEqual(author.call("/api/save-character", sheet("S-SRC", "无来源立绘", "有图但不声明", upload(7)))[0], 200)
        status, result = author.call("/api/fan/publish", {"character_codes": ["S-SRC"]})
        self.assertEqual(status, 400, result)
        self.assertEqual(result["issues"][0]["code"], "fan_art_source_required")
        self.assertNotIn("S-SRC", self.codes())

    def test_rejected_ai_sheet_waits_before_resubmit(self):
        author, reviewer = self.login("author_user"), self.login("reviewer_user")
        self.publish(author, sheet("S-AI", "AI角色", "第一版", upload(8), "ai"))
        _, queue = reviewer.call("/api/fan/review/queue")
        item = next(r for r in queue["characters"] if r["code"] == "S-AI")
        self.assertEqual(reviewer.call("/api/fan/review/decide", {
            "id": item["id"], "decision": "reject", "note": "立绘存在角色或 IP 侵权风险",
            "review_version": item["review_version"]})[0], 200)
        self.assertEqual(self.my_row(author, "S-AI")["review_status"], "rejected")
        status, result = author.call("/api/fan/publish", {"character_codes": ["S-AI"]})
        self.assertEqual(status, 400, result)
        self.assertEqual(result["issues"][0]["code"], "fan_review_cooldown")
        self.assertGreater(result["issues"][0]["retry_after"], 0)
        # 改稿保存同样受冷却约束，不会把卡片重新送回待审
        self.assertEqual(author.call("/api/save-character", sheet("S-AI", "AI角色", "改一版", upload(8), "ai"))[0], 200)
        self.assertEqual(self.my_row(author, "S-AI")["review_status"], "rejected")

    def test_reviewer_cannot_review_own_sheet(self):
        owner, reviewer, admin = self.login("reviewer2_user"), self.login("reviewer_user"), self.login("admin_user")
        self.publish(owner, sheet("S-RV", "审核员的人设", "我自己也是审核员", upload(9), "human"))
        # 审核员自己提交的人设同样进入待审，不能自己批。
        self.assertEqual(self.my_row(owner, "S-RV")["review_status"], "pending")
        _, queue = owner.call("/api/fan/review/queue")
        mine = next(r for r in queue["characters"] if r["code"] == "S-RV")
        self.assertFalse(mine["can_approve"])
        status, result = owner.call("/api/fan/review/decide", {
            "id": mine["id"], "decision": "approve", "review_version": mine["review_version"]})
        self.assertEqual((status, result["code"]), (403, "fan_self_review_forbidden"))
        # 另一位审核员可以正常处理。
        _, queue = reviewer.call("/api/fan/review/queue")
        item = next(r for r in queue["characters"] if r["code"] == "S-RV")
        self.assertEqual(reviewer.call("/api/fan/review/decide", {
            "id": item["id"], "decision": "approve", "review_version": item["review_version"]})[0], 200)
        self.assertEqual(self.my_row(owner, "S-RV")["review_status"], "approved")

    def test_queue_orders_art_before_ai_before_text(self):
        author = self.login("author_user")
        self.publish(author, sheet("S-ORD-T", "纯文字稿", "没有立绘", None, None))
        self.publish(author, sheet("S-ORD-A", "AI 稿", "AI 立绘", upload(10), "ai"))
        self.publish(author, sheet("S-ORD-H", "手绘稿", "手绘立绘", upload(11), "human"))
        reviewer = self.login("reviewer_user")
        _, queue = reviewer.call("/api/fan/review/queue")
        mine = {"S-ORD-H", "S-ORD-A", "S-ORD-T"}
        self.assertEqual([r["code"] for r in queue["characters"] if r["code"] in mine],
                         ["S-ORD-H", "S-ORD-A", "S-ORD-T"])
        for kind in ("art", "ai", "text"):
            self.assertGreaterEqual(queue["counts"].get(kind, 0), 1)

class FanReviewMigrationTest(unittest.TestCase):
    """Owner decision 2026-11-06: every entry from before review existed goes to review; none is deleted or unpublished."""

    @classmethod
    def setUpClass(cls):
        start(cls, LEGACY)

    @classmethod
    def tearDownClass(cls):
        stop(cls)

    def test_legacy_entries_wait_for_review_and_keep_their_data(self):
        _, listing = Client(self.base).call("/api/fan/list?limit=60")
        self.assertEqual(listing["characters"], [])
        with urllib.request.urlopen(self.base + "/api/toy/archive", timeout=10) as res:
            self.assertEqual(json.loads(res.read())["fan"], [])
        import sqlite3
        db = sqlite3.connect(next(Path(self.root.name).rglob("users.db")))
        rows = db.execute("SELECT code, is_public, review_status, image_data FROM fan_characters ORDER BY code").fetchall()
        db.close()
        self.assertEqual([r[:3] for r in rows], [("OLD-1", 1, "pending"), ("OLD-2", 0, "pending")])
        self.assertTrue(all(r[3] for r in rows))


if __name__ == "__main__":
    unittest.main()
