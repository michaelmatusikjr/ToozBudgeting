import { test } from "node:test";
import assert from "node:assert/strict";
import { setup } from "./helpers.mjs";

const rec = (id, kind, body, t) => ({ id, kind, body, t, dev: "devA", deleted: false, budgetId: "B" });

test("seen marks and the alert switch are per owner, off until turned on", async () => {
  const t = setup();
  const boss = await t.signIn("mickey@example.com", { name: "Boss" });
  await t.call("POST", "/household/invites", { email: "mo@example.com", role: "member" }, boss.auth);
  const mo = await t.signIn("mo@example.com", { name: "Mo" });
  const get = async (who) => (await t.call("GET", "/activity/seen?budgets=B", undefined, who.auth)).data.budgets.B;
  await t.call("POST", "/sync/push", { records: [rec("budget:B", "budget", { id: "B", name: "B" }, 1)] }, boss.auth);
  const first = await get(boss);
  assert.deepEqual([first.notify, first.unseen], [false, 0]);
  assert.equal(await get(mo), undefined);
  await t.call("POST", "/household/invites", { email: "ann@example.com", role: "owner" }, boss.auth);
  const ann = await t.signIn("ann@example.com", { name: "Ann" });
  await t.call("POST", "/sync/push", { records: [rec("tx:1", "transaction", { id: "1", payee: "A", amount: 1 }, 2)] }, ann.auth);
  const after = await get(boss);
  assert.deepEqual([after.unseen, after.untold], [0, 0]);
  await t.call("POST", "/activity/seen", { budget: "B", notify: true }, boss.auth);
  const on = await get(boss);
  assert.deepEqual([on.notify, on.unseen, on.untold], [true, 1, 0]);
  await t.call("POST", "/sync/push", { records: [rec("tx:2", "transaction", { id: "2", payee: "B", amount: 1 }, 3)] }, ann.auth);
  const next = await get(boss);
  assert.equal(next.untold, 1);
  await t.call("POST", "/activity/seen", { budget: "B", seen: next.seen + 100 }, boss.auth);
  const read = await get(boss);
  assert.deepEqual([read.unseen, read.untold, read.notify], [0, 0, true]);
});
