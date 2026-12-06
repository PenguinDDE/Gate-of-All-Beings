"""Binding an address that another account already verified fails without naming that account."""

import json
import sqlite3
import sys
import tempfile
import threading
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from account_email import handle_email, init_schema  # noqa: E402


class Handler:
    headers = {"Content-Type": "application/json"}

    def __init__(self, body=None, uid="1", ip="127.0.0.1"):
        self.body = json.dumps(body or {}).encode()
        self.uid = uid
        self.ip = ip
        self.response = None

    def _json(self, status, body, **kwargs):
        self.response = (status, body)
        return self.response

    def _read_json(self):
        return json.loads(self.body)

    def _get_session(self):
        return {"kind": "local", "uid": self.uid}

    def _client_ip(self):
        return self.ip


class EmailTakenTest(unittest.TestCase):
    def test_a_taken_address_never_names_its_owner(self):
        with tempfile.TemporaryDirectory() as directory:
            database = Path(directory) / "accounts.sqlite"

            def db():
                conn = sqlite3.connect(database)
                conn.row_factory = sqlite3.Row
                return conn

            conn = db()
            try:
                init_schema(conn)
            finally:
                conn.close()
            sent = []
            api = {"db": db, "DB_LOCK": threading.Lock(), "read_session": lambda session: session,
                   "resolve_identity": lambda kind, uid: {"kind": kind, "uid": uid},
                   "send_email": lambda email, token: sent.append((email, token))}

            first = Handler({"email": "owner@example.test"}, uid="1")
            self.assertEqual(handle_email(first, "send", api)[0], 200)
            self.assertEqual(handle_email(Handler({"token": sent[0][1]}, uid="1"), "verify", api)[0], 200)

            second = Handler({"email": "owner@example.test"}, uid="2", ip="127.0.0.2")  # a 2s per-IP debounce would 429 first
            status, body = handle_email(second, "send", api)
            self.assertEqual(status, 409)
            self.assertEqual(body["code"], "email_taken")
            self.assertEqual(set(body), {"error", "code"})  # no username, uid or hint about the owner


if __name__ == "__main__":
    unittest.main()
