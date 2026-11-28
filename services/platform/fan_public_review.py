"""Staff-referred review rounds for signed-in Accounts, separate from final decisions."""

from secrets import token_urlsafe


OPEN = "f.is_public=1 AND f.review_status='pending' AND COALESCE(f.type,'')!='配色海报'"
SELECT = ("SELECT f.*, p.round_id, p.review_version AS opted_version "
          "FROM fan_public_reviews p JOIN fan_characters f ON f.id=p.fan_id "
          "WHERE " + OPEN)


def init_schema(conn, version_fields):
    conn.execute("""CREATE TABLE IF NOT EXISTS fan_public_reviews (
        fan_id INTEGER PRIMARY KEY, round_id TEXT NOT NULL UNIQUE, review_version TEXT NOT NULL
    )""")
    conn.execute("""CREATE TABLE IF NOT EXISTS fan_public_review_votes (
        round_id TEXT NOT NULL, user_kind TEXT NOT NULL, user_uid TEXT NOT NULL,
        vote TEXT NOT NULL CHECK(vote IN ('approve', 'revise')),
        PRIMARY KEY(round_id, user_kind, user_uid)
    )""")
    conn.execute("""CREATE TRIGGER IF NOT EXISTS fan_public_review_clear_votes
        AFTER DELETE ON fan_public_reviews BEGIN
            DELETE FROM fan_public_review_votes WHERE round_id=OLD.round_id;
        END""")
    # Invalidate rounds and votes on revisions, staff decisions, withdrawal, and deletion.
    fields = tuple(dict.fromkeys((*version_fields, "is_public", "user_kind", "user_uid")))
    changed = " OR ".join(f"OLD.{column} IS NOT NEW.{column}" for column in fields)
    conn.execute(f"""CREATE TRIGGER IF NOT EXISTS fan_public_review_close_on_change
        AFTER UPDATE OF {', '.join(fields)} ON fan_characters WHEN {changed} BEGIN
            DELETE FROM fan_public_reviews WHERE fan_id=OLD.id;
        END""")
    conn.execute("""CREATE TRIGGER IF NOT EXISTS fan_public_review_close_on_delete
        AFTER DELETE ON fan_characters BEGIN
            DELETE FROM fan_public_reviews WHERE fan_id=OLD.id;
        END""")


def open_round(conn, fan_id, version):
    conn.execute("INSERT OR IGNORE INTO fan_public_reviews VALUES (?, ?, ?)",
                 (fan_id, token_urlsafe(18), version))


def counts(conn, round_id):
    result = {"approve": 0, "revise": 0}
    for vote, count in conn.execute(
            "SELECT vote, COUNT(*) FROM fan_public_review_votes WHERE round_id=? GROUP BY vote", (round_id,)):
        result[vote] = count
    return result


def own_vote(conn, round_id, identity):
    row = conn.execute("""SELECT vote FROM fan_public_review_votes
        WHERE round_id=? AND user_kind=? AND user_uid=?""",
        (round_id, identity["kind"], str(identity["uid"]))).fetchone()
    return row[0] if row else None


def record_vote(conn, round_id, identity, vote):
    conn.execute("""INSERT INTO fan_public_review_votes (round_id,user_kind,user_uid,vote)
        VALUES (?,?,?,?) ON CONFLICT(round_id,user_kind,user_uid) DO UPDATE SET vote=excluded.vote""",
        (round_id, identity["kind"], str(identity["uid"]), vote))
