/** Regression tests for the Dec 2026 adversarial review: push ownership, bank inbox claims, owners' access. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { setup, grantAccess, tx } from "./helpers.mjs";
import { sealToken } from "../src/crypto.js";

const rec = (id, kind, body, t, budgetId, extra = {}) => ({ id, kind, body, t, dev: "devA", deleted: false, budgetId, ...extra });

async function household() {
  const t = setup();
  const owner = await t.signIn("mickey@example.com");
  await t.call("POST", "/household/invites", { email: "mo@example.com", role: "member" }, owner.auth);
  const mo = await t.signIn("mo@example.com");
  await t.call("POST", "/sync/push", { records: [
    rec("budget:Private", "budget", { id: "Private", name: "Private" }, 1, "Private"),
    rec("tx:secret", "transaction", { id: "secret", payee: "Rent", amount: 2000 }, 1, "Private"),
    rec("in:Private:2026-12", "inflow", { month: "2026-12", amount: 8123.45 }, 1, "Private"),
    rec("budget:Mine", "budget", { id: "Mine", name: "Mine" }, 1, "Mine"),
  ] }, owner.auth);
  return { t, owner, mo };
}
const row = (t, id) => ({ ...t.DB.raw.prepare("SELECT budget_id, deleted, body FROM records WHERE id = ?").get(id) });

test("a push can't move a record to another budget, so a viewer can't edit or delete through a budget they own", async () => {
  const { t, owner, mo } = await household();
  grantAccess(t, { userId: mo.me.user.id, budgetId: "Mine", role: "owner" });
  grantAccess(t, { userId: mo.me.user.id, budgetId: "Private", role: "spender" });
  const spoof = await t.call("POST", "/sync/push", { records: [rec("tx:secret", "transaction", { id: "secret", payee: "HACKED" }, Date.now(), "Mine", { deleted: true })] }, mo.auth);
  assert.deepEqual(spoof.data.denied, ["tx:secret"]);
  assert.deepEqual(row(t, "tx:secret"), { budget_id: "Private", deleted: 0, body: JSON.stringify({ id: "secret", payee: "Rent", amount: 2000 }) });
  const hdr = await t.call("POST", "/sync/push", { records: [rec("budget:Private", "budget", null, Date.now(), "Mine", { deleted: true })] }, mo.auth);
  assert.deepEqual(hdr.data.denied, ["budget:Private"]);
  assert.equal(row(t, "budget:Private").deleted, 0);
  // A record can't change kind either.
  const kind = await t.call("POST", "/sync/push", { records: [rec("tx:secret", "note", { x: 1 }, Date.now(), "Private")] }, owner.auth);
  assert.deepEqual(kind.data.denied, ["tx:secret"]);
});

test("a member with no access can't overwrite another budget's records alongside a budget they create, and the log leaks nothing", async () => {
  const { t, mo } = await household();
  const res = await t.call("POST", "/sync/push", { records: [
    rec("budget:Mo", "budget", { id: "Mo", name: "Mo" }, Date.now(), "Mo"),
    rec("in:Private:2026-12", "inflow", { month: "2026-12", amount: 0 }, Date.now(), "Mo"),
  ] }, mo.auth);
  assert.ok(res.data.denied.includes("in:Private:2026-12"));
  assert.equal(row(t, "in:Private:2026-12").budget_id, "Private");
  const log = JSON.stringify(t.DB.raw.prepare("SELECT * FROM activity WHERE budget_id = 'Mo'").all());
  assert.ok(!log.includes("8123.45"), "no other budget's values in Mo's activity");
});

async function inboxRow(t, hid, batch) {
  return t.DB.raw.prepare("INSERT INTO bank_inbox (household_id, item_id, created_at, enc, held) VALUES (?, ?, ?, ?, 0)")
    .run(hid, batch.itemId, Date.now(), await sealToken(t.env.TOKEN_ENC_KEY, "inbox:" + hid, JSON.stringify(batch))).lastInsertRowid;
}

test("/bank/ack only touches batches this session claimed, and held batches can't carry anything new", async () => {
  const { t, owner, mo } = await household();
  const hid = t.DB.raw.prepare("SELECT id FROM households").get().id;
  const batch = { v: 1, itemId: "item-x", accounts: [], added: [tx("p1", 5, { account_id: "acc-x" }), tx("p2", 7, { account_id: "acc-x" })], modified: [], removed: [] };
  const id = Number(await inboxRow(t, hid, batch));
  // Mo never claimed it: ack and release do nothing, and a forged held batch is dropped.
  const forged = await t.call("POST", "/bank/ack", { ids: [id], release: [id], held: [{ v: 1, itemId: "item-x", added: [{ transaction_id: "FAKE", amount: 9999, name: "INJECTED" }] }] }, mo.auth);
  assert.equal(forged.data.acked, 0);
  assert.equal(forged.data.held, 0);
  assert.equal(t.DB.raw.prepare("SELECT COUNT(*) AS n FROM bank_inbox").get().n, 1);
  // The owner claims it, applies p1 and holds back p2 (with a tampered amount, which is ignored).
  const got = await t.call("GET", "/bank/inbox", undefined, owner.auth);
  assert.equal(got.data.batches.length, 1);
  const ack = await t.call("POST", "/bank/ack", { ids: [id], held: [{ v: 1, itemId: "item-x", added: [{ ...tx("p2", 1, { account_id: "acc-x" }) }, { transaction_id: "FAKE", amount: 9999 }] }] }, owner.auth);
  assert.equal(ack.data.acked, 1);
  assert.equal(ack.data.held, 1);
  const again = await t.call("GET", "/bank/inbox", undefined, owner.auth);
  const held = again.data.batches[0].batch;
  assert.deepEqual(held.added.map((a) => [a.transaction_id, a.amount]), [["p2", 7]], "only p2, with its original amount");
});

test("a member isn't starved by 20+ batches they can't take", async () => {
  const { t, owner, mo } = await household();
  const hid = t.DB.raw.prepare("SELECT id FROM households").get().id;
  // Map acc-private to Private (Mo has no access) and acc-mine to Mine (Mo is owner).
  grantAccess(t, { userId: mo.me.user.id, budgetId: "Mine", role: "owner" });
  t.DB.raw.prepare("INSERT INTO records (household_id, id, kind, budget_id, body, deleted, t, dev, seq) VALUES (?, 'budget:Private', 'budget', 'Private', ?, 0, 9, 'x', 99) ON CONFLICT(household_id, id) DO UPDATE SET body = excluded.body")
    .run(hid, JSON.stringify({ id: "Private", name: "Private", bankLinks: { accounts: { "acc-private": { target: "a1" } } } }));
  t.DB.raw.prepare("INSERT INTO records (household_id, id, kind, budget_id, body, deleted, t, dev, seq) VALUES (?, 'budget:Mine', 'budget', 'Mine', ?, 0, 9, 'x', 99) ON CONFLICT(household_id, id) DO UPDATE SET body = excluded.body")
    .run(hid, JSON.stringify({ id: "Mine", name: "Mine", bankLinks: { accounts: { "acc-mine": { target: "a2" } } } }));
  for (let i = 0; i < 25; i++) await inboxRow(t, hid, { v: 1, itemId: "i", accounts: [], added: [tx("x" + i, 1, { account_id: "acc-private" })], modified: [], removed: [] });
  await inboxRow(t, hid, { v: 1, itemId: "i", accounts: [], added: [tx("m1", 1, { account_id: "acc-mine" })], modified: [], removed: [] });
  const got = await t.call("GET", "/bank/inbox", undefined, mo.auth);
  assert.deepEqual(got.data.batches.flatMap((b) => b.batch.added.map((a) => a.transaction_id)), ["m1"]);
  assert.equal(t.DB.raw.prepare("SELECT COUNT(*) AS n FROM bank_inbox WHERE claimed_by IS NOT NULL").get().n, 1, "the others were released");
  void owner;
});

test("a household Owner's /me lists every live budget as owner, including ones other people created", async () => {
  const t = setup();
  const a = await t.signIn("mickey@example.com");
  await t.call("POST", "/household/invites", { email: "kelli@example.com", role: "owner" }, a.auth);
  const k = await t.signIn("kelli@example.com");
  await t.call("POST", "/sync/push", { records: [rec("budget:Z", "budget", { id: "Z", name: "Kelli new" }, Date.now(), "Z")] }, k.auth);
  const me = await t.call("GET", "/me", undefined, a.auth);
  assert.equal(me.data.access.Z, "owner");
});

test("a push names the records it couldn't read, so the device keeps them pending", async () => {
  const { t, owner } = await household();
  const r = await t.call("POST", "/sync/push", { records: [
    { id: "tx:bad", kind: "no-such-kind", body: {}, t: Date.now(), dev: "devA", budgetId: "Mine" },
    rec("tx:ok", "transaction", { id: "ok", amount: 1 }, Date.now(), "Mine"),
  ] }, owner.auth);
  assert.equal(r.status, 200);
  assert.equal(r.data.invalid, 1);
  assert.deepEqual(r.data.invalidIds, ["tx:bad"]);
  assert.equal(r.data.applied, 1);
});

test("activity CSV: negative amounts stay numbers; formula-looking text is still defused", async () => {
  const { csvCell } = await import("../src/activity.js");
  assert.equal(csvCell(-12.5), "-12.5");
  assert.equal(csvCell("-40.00"), "-40.00");
  assert.equal(csvCell("=HYPERLINK(1)"), "'=HYPERLINK(1)");
  assert.equal(csvCell("-1+2"), "'-1+2");
  assert.equal(csvCell("@SUM(A1)"), "'@SUM(A1)");
});

test("restoring over a deleted copy of a budget: its items may move into the new budget; a live budget's still can't", async () => {
  const { t, owner, mo } = await household();
  // An older copy of a budget, later deleted (its header tombstoned), whose items keep their ids in the restore.
  await t.call("POST", "/sync/push", { records: [
    rec("budget:Old", "budget", { id: "Old", name: "Old" }, 1, "Old"),
    rec("tx:shared", "transaction", { id: "shared", payee: "Old copy" }, 1, "Old"),
  ] }, owner.auth);
  await t.call("POST", "/sync/push", { records: [rec("budget:Old", "budget", null, 2, "Old", { deleted: true })] }, owner.auth);
  const restore = await t.call("POST", "/sync/push", { records: [
    rec("budget:New", "budget", { id: "New", name: "New" }, 3, "New"),
    rec("tx:shared", "transaction", { id: "shared", payee: "Restored" }, 3, "New"),
  ] }, owner.auth);
  assert.deepEqual(restore.data.denied, []);
  assert.equal(row(t, "tx:shared").budget_id, "New");
  // Out of a live budget is still refused, owner or not.
  const live = await t.call("POST", "/sync/push", { records: [rec("tx:secret", "transaction", { id: "secret", payee: "Moved" }, Date.now(), "New")] }, owner.auth);
  assert.deepEqual(live.data.denied, ["tx:secret"]);
  // And moving into a budget you can't write is refused like any other write.
  grantAccess(t, { userId: mo.me.user.id, budgetId: "New", role: "spender" });
  await t.call("POST", "/sync/push", { records: [
    rec("budget:Old2", "budget", { id: "Old2", name: "Old2" }, 4, "Old2"),
    rec("tx:other", "transaction", { id: "other" }, 4, "Old2"),
  ] }, owner.auth);
  await t.call("POST", "/sync/push", { records: [rec("budget:Old2", "budget", null, 5, "Old2", { deleted: true })] }, owner.auth);
  const viewer = await t.call("POST", "/sync/push", { records: [rec("tx:other", "transaction", { id: "other", payee: "x" }, 6, "New")] }, mo.auth);
  assert.deepEqual(viewer.data.denied, ["tx:other"]);
});
