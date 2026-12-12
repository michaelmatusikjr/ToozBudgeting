/** 0009: logins table, invite links, records.created_by and the Spender role, run against the schema before it. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";

const PRE = readFileSync(new URL("./schema-pre-0009.sql", import.meta.url), "utf8");
const SCHEMA = readFileSync(new URL("../schema.sql", import.meta.url), "utf8");
const MIGRATION = readFileSync(new URL("../migrations/0009_logins_spender.sql", import.meta.url), "utf8");
const now = 1_700_000_000_000;

/** Runs a file in one transaction, as wrangler d1 execute does. */
function runFile(raw, sql) {
  raw.exec("BEGIN");
  try { raw.exec(sql); raw.exec("COMMIT"); }
  catch (e) { try { raw.exec("ROLLBACK"); } catch { /* ignore */ } throw e; }
}

function seeded() {
  const raw = new DatabaseSync(":memory:");
  raw.exec(PRE);
  raw.prepare("INSERT INTO households (id, name, created_at, seq) VALUES ('h1', 'House', ?, 0)").run(now);
  raw.prepare("INSERT INTO users (id, google_sub, email, name, created_at) VALUES ('u_mick', 'sub-1', 'mick@example.com', 'Mick', ?)").run(now);
  raw.prepare("INSERT INTO users (id, google_sub, email, name, created_at) VALUES ('u_kim', 'sub-2', 'kim@example.com', 'Kim', ?)").run(now);
  raw.prepare("INSERT INTO memberships (household_id, user_id, role, created_at) VALUES ('h1', 'u_mick', 'owner', ?)").run(now);
  raw.prepare("INSERT INTO memberships (household_id, user_id, role, created_at) VALUES ('h1', 'u_kim', 'member', ?)").run(now);
  const access = raw.prepare("INSERT INTO budget_access (household_id, budget_id, user_id, role, granted_by, granted_at) VALUES ('h1', ?, ?, ?, 'u_mick', ?)");
  for (let i = 0; i < 7; i++) access.run("b" + i, "u_mick", "owner", now + i);
  access.run("b0", "u_kim", "member", now);
  access.run("b1", "u_kim", "viewer", now);
  raw.prepare(`INSERT INTO records (household_id, id, kind, budget_id, body, deleted, t, dev, seq, updated_at)
    VALUES ('h1', 'tx1', 'transaction', 'b0', '{"id":"tx1","amount":-500}', 0, ?, 'd', 1, ?)`).run(now, now);
  raw.prepare(`INSERT INTO invites (id, household_id, email, role, invited_by, created_at, expires_at)
    VALUES ('i_abcdefgh', 'h1', 'pat@example.com', 'member', 'u_mick', ?, ?)`).run(now, now + 86_400_000);
  return raw;
}

const cols = (raw, table) => raw.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name).sort();
const rows = (raw, table) => raw.prepare(`SELECT * FROM ${table} ORDER BY 1, 2, 3`).all().map((r) => ({ ...r }));

test("0009 runs after schema.sql, as Deploy server does, and keeps every row", () => {
  const raw = seeded();
  const before = { access: rows(raw, "budget_access"), records: rows(raw, "records"), invites: rows(raw, "invites"), users: rows(raw, "users") };
  runFile(raw, SCHEMA);
  runFile(raw, MIGRATION);
  assert.deepEqual(rows(raw, "budget_access"), before.access);
  assert.equal(rows(raw, "budget_access").length, 9);
  assert.deepEqual(rows(raw, "users"), before.users);
  const recs = rows(raw, "records");
  assert.equal(recs.length, 1);
  assert.equal(recs[0].body, before.records[0].body);
  assert.equal(recs[0].created_by, null);
  const inv = rows(raw, "invites");
  assert.equal(inv.length, 1);
  assert.equal(inv[0].email, "pat@example.com");
  assert.equal(inv[0].kind, null);
  // Spender is now allowed, and the CHECK still refuses anything else.
  raw.prepare("INSERT INTO budget_access (household_id, budget_id, user_id, role) VALUES ('h1', 'b2', 'u_kim', 'spender')").run();
  assert.throws(() => raw.prepare("INSERT INTO budget_access (household_id, budget_id, user_id, role) VALUES ('h1', 'b3', 'u_kim', 'boss')").run());
  // The index came back, and no guard table was left behind.
  assert.ok(raw.prepare("SELECT 1 FROM sqlite_master WHERE type = 'index' AND name = 'budget_access_user'").get());
  assert.equal(raw.prepare("SELECT 1 FROM sqlite_master WHERE name IN ('_0009_guard', 'budget_access_0009')").get(), undefined);
});

test("after 0009 the tables match a fresh schema.sql", () => {
  const migrated = seeded();
  runFile(migrated, SCHEMA);
  runFile(migrated, MIGRATION);
  const fresh = new DatabaseSync(":memory:");
  fresh.exec(SCHEMA);
  for (const t of ["invites", "records", "logins", "budget_access", "users", "sessions", "memberships"]) {
    assert.deepEqual(cols(migrated, t), cols(fresh, t), t);
  }
  const sqlOf = (raw) => raw.prepare("SELECT sql FROM sqlite_master WHERE name = 'budget_access'").get().sql;
  assert.match(sqlOf(migrated), /'spender'/);
});

test("0009 stops on a second run and changes nothing", () => {
  const raw = seeded();
  runFile(raw, SCHEMA);
  runFile(raw, MIGRATION);
  const access = rows(raw, "budget_access");
  assert.throws(() => runFile(raw, MIGRATION), /duplicate column/);
  assert.deepEqual(rows(raw, "budget_access"), access);
});

test("the lost-rows guard refuses a copy that dropped a row", () => {
  const raw = seeded();
  runFile(raw, SCHEMA);
  // Same file, but the copy skips one row: the guard must stop it and the rollback must keep the old table.
  const broken = MIGRATION.replace("FROM budget_access;", "FROM budget_access WHERE role <> 'viewer';");
  assert.notEqual(broken, MIGRATION);
  assert.throws(() => runFile(raw, broken), /CHECK constraint failed/);
  assert.equal(rows(raw, "budget_access").length, 9);
  assert.ok(!cols(raw, "records").includes("created_by"));
});
