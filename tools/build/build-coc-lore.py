#!/usr/bin/env python3
"""从世界观库生成仅供内部会馆预览的设定参考。

    python tools/build/build-coc-lore.py --db <世界观库> --out <内部目录>/coc-lore.js

只读打开数据库（mode=ro），不写入。数据库与内部输出路径必须显式传入；
不要覆盖公开版的文字占位配置，或把导出提交到公开分支。
输出是参考与建议：系别说明、技能名、法器灵物、组织、修为档。
标为 placeholder 的数值尚待策划／检定组核定。
"""
import argparse
import json
import os
import re
import sqlite3
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
PUBLIC_LORE = HERE.parents[1] / "apps" / "huiguan" / "coc-lore.js"

# 页面上的系别取值（abilities[].system）保持原样，旧细表不需要迁移。
# 公开构建只打包文字占位（glyph）。内部图标配置与文件不进入公开分支。
# canon: True = 原作六大系 / 御灵五行；False = 共创设定，需另行核对。
SYSTEMS = [
    {"value": "御灵·金", "family": "御灵", "element": "金", "tone": "#c9a640", "canon": True},
    {"value": "御灵·木", "family": "御灵", "element": "木", "tone": "#8fb064", "canon": True},
    {"value": "御灵·水", "family": "御灵", "element": "水", "tone": "#6fa6bf", "canon": True},
    {"value": "御灵·火", "family": "御灵", "element": "火", "tone": "#c4643c", "canon": True},
    {"value": "御灵·土", "family": "御灵", "element": "土", "tone": "#b9a35a", "canon": True},
    {"value": "御灵·风", "family": "御灵", "element": "风", "glyph": "风", "tone": "#9dbfb0", "canon": False,
     "caveat": "原作御灵古法只分金木水火土，没有风系；按共创设定保留，需检定组与文案组确认。"},
    {"value": "生灵", "family": "生灵", "tone": "#8fb064", "canon": True},
    {"value": "造物", "family": "造物", "tone": "#c8a46a", "canon": True},
    {"value": "空间", "family": "空间", "tone": "#7fb0a4", "canon": True,
     "caveat": "空间系附着于灵质空间，无法后天习得，一个灵质空间只能附带一个。"},
    {"value": "心灵", "family": "心灵", "tone": "#c98f93", "canon": True},
    {"value": "锁御", "family": "锁御", "tone": "#a8a47a", "canon": True},
    {"value": "合璧", "family": "合璧", "glyph": "合", "tone": "#edbd58", "canon": True,
     "caveat": "原作称“双系合技”；“合璧”是本页的归档名。"},
    {"value": "未定", "family": "未定", "tone": "#8d9a8f", "canon": False},
]

# 技能定义里的前缀 → 归入哪个系别 family。
SKILL_PREFIX = [
    ("御灵系", "御灵"), ("空间系", "空间"), ("生灵系+", "合璧"),
    ("生灵系", "生灵"), ("强化系", "生灵"), ("心灵系", "心灵"), ("造物系", "造物"), ("锁御系", "锁御"),
]

# 占位数值：等策划 / 检定组核定。页面会标“占位”。
PLACEHOLDER = {
    # 评定 → 建议单次灵力消耗（MP）
    "levelMp": {"初阶": 2, "中阶": 4, "高阶": 7, "自创": 5, "合璧": 8, "禁忌": 10, "失传": None},
    # 修为档 → 修炼加点合计建议上限
    "realmAddCap": {"qi": 20, "foundation": 40, "golden": 60, "nascent": 80, "deity": 100, "tribulation": 120},
    # 体力 / 心智 / 灵力的占位图标（文字），美术工单出图后替换
    "statGlyph": {"hp": "体", "san": "心", "mp": "灵"},
}


def rows(conn, sql, *args):
    conn.row_factory = sqlite3.Row
    return [dict(r) for r in conn.execute(sql, args)]


def clean(text):
    text = re.sub(r"\s+", " ", str(text or "")).strip()
    text = re.sub(r"[（(]?来源[:：][^）)]*[）)]?。?$", "", text).strip()
    return text


def skill_system(definition):
    definition = definition.strip()
    element = re.match(r"御灵系\s*[·・]\s*([金木水火土风])系", definition)
    if element:
        return "御灵·" + element.group(1)
    for prefix, system in SKILL_PREFIX:
        if definition.startswith(prefix):
            return system
    return None


def build(db_path):
    uri = Path(db_path).resolve().as_uri() + "?mode=ro"
    conn = sqlite3.connect(uri, uri=True)
    meta = {r["key"]: r["value"] for r in rows(conn, "SELECT key, value FROM meta")}

    branches = {r["branch_name"].replace("系", ""): clean(r["branch_desc"])
                for r in rows(conn, "SELECT branch_name, branch_desc FROM ability_branches")}
    life_sub = {k: v for k, v in branches.items() if k in ("强化", "治愈")}

    skills = rows(conn, "SELECT term, definition FROM spirit_lifecycle WHERE category = '技能' ORDER BY id")
    by_system = {}
    for s in skills:
        target = skill_system(s["definition"] or "")
        if target:
            by_system.setdefault(target, []).append({"name": s["term"], "desc": clean(s["definition"])})

    dual = rows(conn, "SELECT name, description FROM dual_skills ORDER BY id")
    element_desc = {}
    yuling = branches.get("御灵", "")
    for m in re.finditer(r"([金木水火土])（([^）]+)）", yuling):
        element_desc[m.group(1)] = m.group(2)

    systems = []
    for spec in SYSTEMS:
        item = dict(spec)
        fam = spec["family"]
        if fam == "御灵":
            el = spec["element"]
            item["desc"] = "御灵·" + el + ("：" + element_desc[el] if el in element_desc else "") + "。" + yuling.split("。")[0] + "。"
            # 未标明元素的御灵技能作为跨分支参考，不凭空分配元素。
            item["skills"] = by_system.get("御灵·" + el, []) + by_system.get("御灵", [])
        elif fam == "合璧":
            item["desc"] = "两系合用的技法。原作已知：" + "；".join(d["name"] + "（" + clean(d["description"]) + "）" for d in dual) + "。"
            item["skills"] = by_system.get("合璧", [])
        elif fam == "未定":
            item["desc"] = "尚未归入任何系别。填写后请改成具体系别。"
            item["skills"] = []
        else:
            item["desc"] = branches.get(fam, "")
            if fam == "生灵" and life_sub:
                item["desc"] += " 分支：" + "；".join(k + "——" + v.split("。")[0] for k, v in life_sub.items()) + "。"
            item["skills"] = by_system.get(fam, [])
        item["desc"] = clean(item["desc"])
        systems.append(item)

    items = [{"name": r["term"], "desc": clean(r["definition"])}
             for r in rows(conn, "SELECT term, definition FROM spirit_lifecycle WHERE category = '法器灵物' ORDER BY id")]

    orgs = []
    for o in rows(conn, "SELECT id, name FROM organizations ORDER BY id"):
        orgs.append(o["name"])
    for b in rows(conn, "SELECT b.branch_name AS name FROM org_branches b ORDER BY b.id"):
        name = b["name"].replace("（总馆）", "")
        label = name + "会馆"
        if label not in orgs and not any(label in x for x in orgs):
            orgs.append(label)

    realms = [{"key": r["realm_key"], "name": r["realm_name"],
               "addCap": PLACEHOLDER["realmAddCap"].get(r["realm_key"])}
              for r in rows(conn, "SELECT realm_key, realm_name FROM cultivation_realm ORDER BY order_index")]

    conn.close()
    return {
        "source": {
            "db": os.path.basename(db_path),
            "dbVersion": meta.get("version", ""),
            "schemaVersion": meta.get("schema_version", ""),
            "origin": meta.get("source", ""),
            "note": "设定参考取自世界观库（公开百科整理），不等于官方设定集原文；共创内容另行标注。",
        },
        "systems": systems,
        "items": items,
        "orgs": orgs,
        "realms": realms,
        "placeholder": {
            "levelMp": PLACEHOLDER["levelMp"],
            "statGlyph": PLACEHOLDER["statGlyph"],
            "note": "标“占位”的数值尚未经策划 / 检定组核定。",
        },
    }


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--db", required=True, help="worldview_luoxiaohei_v4.db 路径（只读）")
    ap.add_argument("--out", type=Path, required=True, help="内部预览输出路径")
    args = ap.parse_args(argv)
    if args.out.resolve() == PUBLIC_LORE.resolve():
        ap.error("不能覆盖公开版占位配置，请输出到内部预览目录")
    if not os.path.isfile(args.db):
        print("找不到数据库：" + args.db, file=sys.stderr)
        return 2
    data = build(args.db)
    body = json.dumps(data, ensure_ascii=False, indent=1, sort_keys=False)
    text = ("/* 由 tools/build/build-coc-lore.py 生成，不要手改；改脚本后重新生成。 */\n"
            "window.COC_LORE = " + body + ";\n")
    with open(args.out, "w", encoding="utf-8", newline="\n") as fh:
        fh.write(text)
    print("wrote %s (%d systems, %d items, %d orgs, %d realms)" % (
        args.out, len(data["systems"]), len(data["items"]), len(data["orgs"]), len(data["realms"])))
    return 0


if __name__ == "__main__":
    sys.exit(main())
