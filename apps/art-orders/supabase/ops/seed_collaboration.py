"""Generate private candidate seed SQL from the local workbook staging database."""
import argparse
import json
from pathlib import Path
import sqlite3


def cell(row, column):
    value = row.get(column, {}).get("value")
    return str(value).strip() if value is not None else ""


def rows(db, source, sheet):
    return [
        (number, json.loads(payload))
        for number, payload in db.execute(
            """SELECT row_number, payload FROM workbook_rows
               WHERE source=? AND sheet=? AND row_number >= 5 ORDER BY row_number""",
            (source, sheet),
        )
    ]


def records(db):
    groups = {cell(row, "B"): (cell(row, "G") or "待确认")
              for _, row in rows(db, "org", "01_组织架构") if cell(row, "B")}
    for _, row in rows(db, "roster", "00_组别与负责人"):
        if cell(row, "B"):
            groups.setdefault(cell(row, "B"), cell(row, "F") or "待确认")
    if not groups:
        raise ValueError("缺少组别资料")
    members = [
        (cell(row, "A"), cell(row, "C") or "姓名待核实", cell(row, "B"), "待核实邮箱")
        for _, row in rows(db, "roster", "01_成员名录") if cell(row, "A")
    ]
    tasks = [
        ("wps-task:" + cell(row, "A"), cell(row, "H") if cell(row, "H") in groups else None,
         cell(row, "D") or cell(row, "C"), cell(row, "K"))
        for _, row in rows(db, "org", "05_存量任务清点") if cell(row, "A")
    ]
    routes = [
        (f"wps-route:{number}", cell(row, "A"), cell(row, "C"), cell(row, "D"))
        for number, row in rows(db, "org", "03_任务对接链") if cell(row, "A")
    ]
    if not all((members, tasks, routes)):
        raise ValueError("缺少成员、工单或对接链资料")
    return {
        "guild_groups": ("name,organization_status", list(groups.items())),
        "guild_roster_review": ("roster_id,display_name,suggested_group,verification", members),
        "guild_work_orders": ("source_key,target_group,title,acceptance", tasks),
        "guild_handoff_templates": ("id,title,route,deliverable", routes),
    }


def seed_sql(db):
    yield "BEGIN;\nSET LOCAL standard_conforming_strings = on;\n"
    for table, (columns, entries) in records(db).items():
        key = columns.split(",")[0]
        for entry in entries:
            values = ", ".join("NULL" if value is None else "'" + value.replace("'", "''") + "'"
                               for value in entry)
            yield (f"INSERT INTO public.{table} ({columns}) VALUES ({values}) "
                   f"ON CONFLICT ({key}) DO NOTHING;\n")
    yield "COMMIT;\n"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("staging_db", type=Path)
    parser.add_argument("private_sql", type=Path)
    args = parser.parse_args()
    uri = args.staging_db.resolve(strict=True).as_uri() + "?mode=ro"
    with sqlite3.connect(uri, uri=True) as db:
        sql = "".join(seed_sql(db))
    with args.private_sql.open("x", encoding="utf-8", newline="\n") as output:
        output.write(sql)


if __name__ == "__main__":
    main()
