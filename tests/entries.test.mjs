import test from "node:test";
import assert from "node:assert/strict";
import "./txsheet.test.mjs"; // sets up the browser stand-ins

const { packEntry, unpackEntry, keepEntry, dropEntry, waitingEntry } = await import("../js/guided/entries.js");
const { newDraft } = await import("../js/guided/purchase.js");

const budget = {
  id: "b", payees: [], accounts: [{ id: "chk", name: "Checking" }, { id: "sav", name: "Savings" }], creditCards: [{ id: "visa", name: "Visa" }],
  categoryGroups: [{ id: "g", name: "Everyday" }], categories: [{ id: "food", name: "Food", groupId: "g" }, { id: "home", name: "Home", groupId: "g" }],
  transactions: [{ id: "1", type: "expense", accountId: "chk", payee: "Cafe", date: "2026-12-01", amount: 5 }, { id: "2", type: "expense", accountId: "visa", payee: "Target", date: "2026-12-02", amount: 5 }, { id: "3", type: "expense", accountId: "chk", payee: "Cafe", date: "2026-12-03", amount: 5 }],
};
const ctxFor = (b = budget, user = "u") => ({ budget: () => b, state: { activeUserId: user } });
const draft = (amount = 42.5) => { const d = newDraft(budget); d.form.amount = amount; return d; };
const round = (stack, b = budget) => unpackEntry(b, JSON.parse(JSON.stringify(packEntry(stack))));

test("a purchase, a split and a transfer come back as they were left", () => {
  const d = draft();
  d.form.payee = "Target";
  d.lines = [{ categoryId: "food", amount: 40 }, { categoryId: "home", amount: 2.5, typed: true }];
  d.split = true;
  d.spot = Promise.resolve(null);
  const back = round([{ id: "home" }, { id: "buyamt", d }, { id: "buypayee", d }, { id: "buycheck", d }, { id: "split", d }, { id: "splitline", d, line: d.lines[1] }]);
  assert.deepEqual(back.map((s) => s.id), ["buyamt", "buypayee", "buycheck", "split", "splitline"]);
  const got = back[0].d;
  assert.ok(back.every((s) => s.d === got), "one draft, shared by its cards");
  assert.deepEqual(got.form, d.form);
  assert.deepEqual(got.lines, d.lines);
  assert.equal(back[4].line, got.lines[1]);
  assert.equal(got.spot, undefined, "a location is never kept");

  const x = draft(100);
  Object.assign(x, { transfer: true, to: "sav" });
  assert.equal(round([{ id: "home" }, { id: "buyamt", d: x }, { id: "xfer", d: x }])[1].d.to, "sav");
});

test("edits, saved entries and ones with no amount are not kept", () => {
  const at = (d) => packEntry([{ id: "home" }, { id: "buycheck", d }]);
  assert.equal(at(draft(0)), null);
  assert.equal(at({ ...draft(), saved: true }), null);
  assert.equal(at({ ...draft(), existing: { id: "1" } }), null);
  assert.equal(packEntry([{ id: "home" }]), null);
  assert.equal(packEntry([{ id: "home" }, { id: "anew", d: { kind: "checking" } }]), null);
});

test("accounts and categories that are gone drop out", () => {
  const d = draft();
  Object.assign(d.form, { accountId: "visa", categoryId: "home" });
  d.to = "sav";
  const [s] = round([{ id: "buycheck", d }], { ...budget, accounts: [budget.accounts[0]], creditCards: [], categories: [budget.categories[0]] });
  assert.equal(s.d.form.accountId, "chk");
  assert.equal(s.d.form.categoryId, "");
  assert.equal(s.d.to, "");
});

test("each budget and person has their own, the newest is offered, and saving one leaves the other", () => {
  const ctx = ctxFor();
  const a = draft(10), b = draft(20);
  a.form.payee = "Cafe";
  b.kind = "income";
  b.typed = "Job";
  keepEntry(ctx, [{ id: "home" }, { id: "buycheck", d: a }]);
  keepEntry(ctx, [{ id: "home" }, { id: "buypayee", d: b }]);
  assert.equal(waitingEntry(ctx).text, "$20.00 came in from Job");
  assert.equal(waitingEntry(ctxFor(budget, "other")), null);
  assert.equal(waitingEntry(ctxFor({ ...budget, id: "b2" })), null);
  dropEntry(ctx, b);
  assert.equal(waitingEntry(ctx).text, "$10.00 at Cafe");
  dropEntry(ctx, a);
  assert.equal(waitingEntry(ctx), null);
});

test("the store decides the account until one is picked by hand", () => {
  const d = newDraft(budget, { payee: "Target" });
  assert.equal(d.form.accountId, "visa");
  assert.equal(newDraft(budget, { payee: "Somewhere New" }).form.accountId, "chk");
});
