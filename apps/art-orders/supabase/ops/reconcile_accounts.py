"""Reconcile an operator-only Supabase Auth export with a HuiGuan SQLite snapshot."""
import argparse
from collections import Counter
import csv
from pathlib import Path
import sqlite3
import sys
from uuid import UUID

REPO = Path(__file__).resolve().parents[4]
sys.path.insert(0, str(REPO / "services" / "platform"))

from account_email import match_verified_roster_emails


def active_identity(conn, kind, uid):
    if kind == "local":
        active = conn.execute(
            "SELECT 1 FROM local_users WHERE uid = ? AND status = 'active'", (uid,)
        ).fetchone()
    elif kind == "usso":
        active = conn.execute(
            """SELECT 1 FROM users WHERE user_id = ? AND NOT EXISTS (
                SELECT 1 FROM user_flags WHERE kind = 'usso' AND uid = ? AND status = 'banned'
            )""", (uid, uid)
        ).fetchone()
    else:
        active = None
    return {"kind": kind, "uid": uid} if active else None


def reconcile(accounts, source, target):
    guild_ids = [str(UUID(row["guild_user_id"])) for row in accounts]
    if len(set(guild_ids)) != len(guild_ids):
        raise ValueError("工单账号 UUID 重复")
    source.execute("BEGIN")
    try:
        matches = match_verified_roster_emails(
            source, [row["email"] for row in accounts],
            lambda kind, uid: active_identity(source, kind, uid),
        )
    finally:
        source.rollback()
    with target:
        target.execute("""
            CREATE TABLE IF NOT EXISTS guild_account_reconciliation (
                guild_user_id TEXT PRIMARY KEY,
                verification TEXT NOT NULL,
                kind TEXT,
                uid TEXT,
                UNIQUE (kind, uid),
                CHECK ((verification = 'matched' AND kind IS NOT NULL AND uid IS NOT NULL)
                    OR (verification <> 'matched' AND kind IS NULL AND uid IS NULL))
            )
        """)
        target.execute("DELETE FROM guild_account_reconciliation")
        target.executemany(
            "INSERT INTO guild_account_reconciliation VALUES (?,?,?,?)",
            [(guild_id, status, *(owner or (None, None)))
             for guild_id, (status, owner) in zip(guild_ids, matches, strict=True)],
        )
    return Counter(status for status, _ in matches)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--guild-export", required=True, type=Path)
    parser.add_argument("--huiguan-db", required=True, type=Path)
    parser.add_argument("--staging-db", required=True, type=Path)
    args = parser.parse_args()
    paths = {p.resolve(strict=True) for p in (
        args.guild_export, args.huiguan_db, args.staging_db,
    )}
    if len(paths) != 3 or args.huiguan_db.samefile(args.staging_db):
        parser.error("工单导出、会馆来源和暂存库必须是不同文件")
    with args.guild_export.open(encoding="utf-8-sig", newline="") as stream:
        accounts = list(csv.DictReader(stream))
    if not accounts or set(accounts[0]) != {"guild_user_id", "email"}:
        parser.error("工单导出为空或字段不符")
    source_uri = args.huiguan_db.resolve().as_uri() + "?mode=ro"
    target_uri = args.staging_db.resolve().as_uri() + "?mode=rw"
    with sqlite3.connect(source_uri, uri=True) as source, sqlite3.connect(target_uri, uri=True) as target:
        if not target.execute("SELECT 1 FROM workbook_rows LIMIT 1").fetchone():
            parser.error("暂存库缺少工作簿快照")
        print(dict(reconcile(accounts, source, target)))


if __name__ == "__main__":
    main()
