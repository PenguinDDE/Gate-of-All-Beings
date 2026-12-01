import sqlite3
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from account_email import init_schema, match_verified_roster_emails  # noqa: E402


class RosterEmailTests(unittest.TestCase):
    def test_only_unique_verified_binding_to_same_owner_matches(self):
        with sqlite3.connect(":memory:") as conn:
            conn.row_factory = sqlite3.Row
            init_schema(conn)
            conn.executemany("INSERT INTO account_emails VALUES (?, ?, ?, ?, ?)", [
                ("usso", uid, email, email, verified)
                for uid, email, verified in [
                    ("101", "match@example.test", "2026-01-01"),
                    ("102", "dup@example.test", "2026-01-01"),
                    ("103", "gone@example.test", "2026-01-01"),
                    ("104", "unverified@example.test", ""),
                ]
            ])

            def resolve(kind, uid):
                return {"kind": kind, "uid": uid if uid != "103" else "999"}

            results = match_verified_roster_emails(conn, [
                " MATCH@EXAMPLE.TEST ", "dup@example.test", "Dup@example.test",
                "", "invalid", "gone@example.test", "unverified@example.test",
                "absent@example.test",
            ], resolve)

            self.assertEqual(results, [
                ("matched", ("usso", "101")),
                ("duplicate_roster_email", None),
                ("duplicate_roster_email", None),
                ("missing_email", None),
                ("invalid_email", None),
                ("inactive_or_changed_account", None),
                ("no_verified_account", None),
                ("no_verified_account", None),
            ])
