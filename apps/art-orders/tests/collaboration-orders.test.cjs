const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { PGlite } = require(process.env.PGLITE_PATH || "@electric-sql/pglite");
const read = (file) => fs.readFileSync(path.join(__dirname, file), "utf8");
const ids = Array.from({ length: 5 }, (_, i) => "00000000-0000-4000-8000-00000000000" + (i + 1));
const [admin, requester, producer, outsider, pending] = ids;

async function database() {
  const db = await PGlite.create();
  const platformSql = (file) => read(file)
    .replace(/(?:create|alter) publication[^;]+;/g, "")
    .replace("create extension pgcrypto schema extensions;", "");
  for (const file of ["sql/supabase-stub.sql", "../supabase/schema.sql",
                      "../supabase/026_guild_account_links.sql", "../supabase/027_collaboration_orders.sql"]) {
    await db.exec(platformSql(file));
  }
  return db;
}

test("cross-group draft and handoff preserve existing member and artwork boundaries", async () => {
  const db = await database();
  try {
    for (const id of ids) await db.query("insert into auth.users(id) values($1)", [id]);
    await db.query("update guild_profiles set active=id not in ($1,$2), role=case when id=$3 then 'admin' else 'artist' end", [pending, producer, admin]);
    await db.exec("insert into guild_groups values ('writing','active'),('voice','active'),('ops','active'); insert into guild_roster_review values ('draft-1','fixture','voice','pending')");
    await db.exec("insert into guild_tasks(title,category,brief,points) values ('existing art','art','brief',5)");
    async function login(id, role = "authenticated") {
      await db.exec("reset role");
      await db.query("select set_config('request.jwt.claim.sub',$1,false)", [id || ""]);
      await db.exec("set role " + role);
    }
    const count = async (table) => (await db.query("select count(*)::int n from " + table)).rows[0].n;
    const advance = (status, note = "") => db.query("select guild_advance_work_order(1,$1,$2)", [status, note]);
    await login(admin);
    await db.query("select guild_save_work_order(null,'fixture','writing','voice','approved recording')");
    await assert.rejects(() => advance("ready"), /请先确认/);
    await db.exec("reset role");
    for (const [id, group] of [[requester, "writing"], [producer, "voice"], [outsider, "ops"]]) {
      await db.query("insert into guild_account_links values($1,'local',$2,now())", [id, id]);
      await db.query("insert into guild_group_members values($1,$2,true)", [group, id]);
    }
    await login(producer);
    assert.equal(await count("guild_work_orders"), 0);
    assert.equal(await count("guild_roster_review"), 0);
    await assert.rejects(() => advance("ready"), /不可操作/);
    await login(admin);
    assert.equal(await count("guild_roster_review"), 1);
    await advance("ready");
    await login(outsider);
    assert.equal(await count("guild_work_orders"), 0);
    await assert.rejects(() => advance("active"), /不可操作/);
    await login(producer);
    assert.equal(await count("guild_work_orders"), 1);
    await assert.rejects(() => advance("done"), /不可操作/);
    await assert.rejects(() => db.exec("update guild_work_orders set status='done'"), /permission denied/);
    assert.equal((await db.query("select guild_member() as active")).rows[0].active, false);
    await advance("active");
    await advance("review", "recording v1");
    await login(requester);
    await assert.rejects(() => advance("active"), /请填写/);
    await advance("active", "台词需要重录");
    await login(producer);
    await advance("review", "recording v2");
    await login(requester);
    await advance("done");
    assert.equal((await db.query("select status from guild_work_orders")).rows[0].status, "done");
    assert.equal(await count("guild_tasks"), 1);
    await login(pending);
    assert.equal(await count("guild_work_orders"), 0);
    await login("", "anon");
    await assert.rejects(() => count("guild_work_orders"), /permission denied/);
    await db.exec("reset role");
    await db.exec(read("../supabase/ops/disable_collaboration.sql"));
    assert.equal(await count("guild_work_orders"), 1);
    await login(admin);
    await assert.rejects(() => count("guild_work_orders"), /permission denied/);
    await assert.rejects(() => advance("ready"), /permission denied/);
    assert.equal(await count("guild_tasks"), 1);
  } finally {
    await db.close();
  }
});

test("private workbook snapshots import as drafts and can be reapplied", { skip: !process.env.COLLABORATION_PRIVATE_SQL }, async () => {
  const db = await database();
  try {
    const sql = fs.readFileSync(process.env.COLLABORATION_PRIVATE_SQL, "utf8");
    await db.exec(sql);
    await db.exec(sql);
    const counts = await db.query(`select
      (select count(*)::int from guild_groups) as groups,
      (select count(*)::int from guild_roster_review) as roster,
      (select count(*)::int from guild_handoff_templates) as routes,
      (select count(*)::int from guild_work_orders) as orders,
      (select count(*)::int from guild_work_orders where status <> 'draft') as published`);
    assert.deepEqual(counts.rows[0], { groups: 18, roster: 145, routes: 16, orders: 108, published: 0 });
  } finally {
    await db.close();
  }
});
