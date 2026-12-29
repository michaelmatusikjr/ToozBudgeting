import { test } from "node:test";
import assert from "node:assert/strict";
import { OVER, liveTargets, addAsk, autoClose, alertsFor, asksForMe, sentBack, closeAsk, txKey } from "../js/asks.js";
import { canWait } from "../js/notify.js";
import { setTxCategory } from "../js/mutate.js";
import { checkCommit } from "../js/spender.js";
import { normalizeBudget } from "../js/mutate/normalize.js";
import { explode, assemble } from "../js/store.js";
import { todayKey } from "../js/util.js";

const budget = () => ({
  id: "b", accounts: [{ id: "chk", name: "Checking" }], creditCards: [], categoryGroups: [{ id: "g", name: "G" }],
  categories: [{ id: "c1", name: "Party", groupId: "g" }], monthlyBudgets: {}, inflows: {}, categoryNotes: {}, payees: [],
  transactions: [{ id: "t1", type: "expense", amount: 64.18, accountId: "chk", payee: "Target", date: todayKey(), categoryId: null, addedBy: "me" }],
});
const ask = (b) => addAsk(b, { key: txKey("t1"), from: "me", fromName: "Mick", to: "sam", toName: "Sam", note: " party? ", title: "Target, $64.18" });

test("an ask shows for the person asked and stops counting for the one who asked", () => {
  const b = ask(budget());
  assert.ok(liveTargets(b).has("tx:t1"));
  assert.equal(asksForMe(b, "sam")[0].note, "party?");
  assert.equal(alertsFor(b, todayKey().slice(0, 7), "sam")[0].kind, "ask");
  assert.ok(alertsFor(b, todayKey().slice(0, 7), "me").every((n) => n.kind !== "ask"));
});

test("overspending I handed off moves out of the fix-now count", () => {
  const b = { ...budget(), transactions: [{ id: "t2", type: "expense", amount: 5, accountId: "chk", payee: "X", date: todayKey(), categoryId: "c1", categoryConfirmed: true }] };
  const month = todayKey().slice(0, 7);
  const key = `over:${month}:c1`;
  const asked = addAsk(b, { key, from: "me", fromName: "Mick", to: "sam", toName: "Sam", title: "Party" });
  const n = alertsFor(asked, month, "me").find((x) => x.kind === "overspend");
  assert.ok(n.asked && canWait(n));
});

test("doing the thing answers the ask; sending it back is remembered", () => {
  const b = ask(budget());
  const done = autoClose(b, setTxCategory(b, "t1", "c1"), "sam");
  assert.equal(done.asks[0].status, "done");
  assert.equal(done.asks[0].closedBy, "sam");
  assert.equal(autoClose(b, b, "sam").asks[0].status, "open");
  const back = closeAsk(b, b.asks[0].id, "back", "sam");
  assert.equal(sentBack(back, "tx:t1", "me").toName, "Sam");
});

test("a Spender may categorize what they were asked about", () => {
  const account = { token: "x", me: { householdRole: "member", user: { id: "sam" }, access: { b: "spender" } } };
  const prev = { budgets: [ask(budget())] };
  const answer = (b) => ({ budgets: [setTxCategory(b, "t1", "c1")] });
  assert.ok(!checkCommit(account, prev, answer(prev.budgets[0])).refused);
  const unasked = { budgets: [budget()] };
  assert.ok(checkCommit(account, unasked, answer(unasked.budgets[0])).refused);
});

test("asks survive loading a budget", () => {
  const b = ask(budget());
  assert.equal(normalizeBudget(b).asks.length, 1);
  const state = { setupComplete: true, activeBudgetId: "b", users: [], budgets: [b] };
  assert.equal(assemble(explode(state, new Map())).budgets[0].asks[0].toName, "Sam");
});

test("all overspending is one ask, and asks about one category still work", () => {
  const month = todayKey().slice(0, 7);
  const spend = (id, categoryId, amount) => ({ id, type: "expense", amount, accountId: "chk", payee: "X", date: todayKey(), categoryId, categoryConfirmed: true });
  const base = budget();
  const b = { ...base, categories: [...base.categories, { id: "c2", name: "Gas", groupId: "g" }], transactions: [spend("t2", "c1", 5), spend("t3", "c2", 7)] };
  assert.equal(liveTargets(b).get(OVER).title, "2 categories are $12.00 over");
  const who = { from: "me", fromName: "Mick", to: "sam", toName: "Sam", title: "Over" };
  const asked = addAsk(addAsk(b, { ...who, key: OVER }), { ...who, key: `over:${month}:c1` });
  assert.equal(asksForMe(asked, "sam").length, 2);
  const cover = (x, ids) => ({ ...x, monthlyBudgets: { [month]: Object.fromEntries(ids.map((id) => [id, 10])) } });
  assert.deepEqual(autoClose(asked, cover(asked, ["c1"]), "sam").asks.map((a) => a.status), ["open", "done"]);
  assert.deepEqual(autoClose(asked, cover(asked, ["c1", "c2"]), "sam").asks.map((a) => a.status), ["done", "done"]);
  // Sent back once doesn't show again for the next time something is over.
  const back = closeAsk(asked, asked.asks[0].id, "back", "sam");
  assert.ok(sentBack(back, OVER, "me"));
  assert.equal(sentBack(autoClose(back, cover(back, ["c1", "c2"]), "me"), OVER, "me"), null);
});
