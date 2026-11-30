const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { PGlite } = require(process.env.PGLITE_PATH || "@electric-sql/pglite");

test("accounts see only their own link presence and cannot modify links", async () => {
  const db = await PGlite.create();
  try {
    await db.exec(fs.readFileSync(path.join(__dirname, "sql/supabase-stub.sql"), "utf8").replace("create extension pgcrypto schema extensions;", ""));
    const owner = "00000000-0000-4000-8000-000000000001";
    const other = "00000000-0000-4000-8000-000000000002";
    await db.exec("create table public.guild_profiles(id uuid primary key)");
    await db.query("insert into public.guild_profiles values ($1), ($2)", [owner, other]);
    await db.exec(fs.readFileSync(path.join(__dirname, "../supabase/026_guild_account_links.sql"), "utf8"));
    await db.query("insert into public.guild_account_links(guild_user_id,kind,uid) values ($1,'local','101')", [owner]);
    await db.exec("set role anon");
    await assert.rejects(() => db.query("select guild_user_id from public.guild_account_links"), /permission denied/);
    await db.exec("reset role");
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [other]);
    await db.exec("set role authenticated");
    assert.deepEqual((await db.query("select guild_user_id from public.guild_account_links")).rows, []);
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [owner]);
    assert.deepEqual((await db.query("select guild_user_id from public.guild_account_links")).rows, [{ guild_user_id: owner }]);
    await assert.rejects(() => db.query("select uid from public.guild_account_links"), /permission denied/);
    await assert.rejects(() => db.query("delete from public.guild_account_links"), /permission denied/);
  } finally {
    await db.close();
  }
});
