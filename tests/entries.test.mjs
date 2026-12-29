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

test("a split that can't be saved says why, and which line", async () => {
  const { splitProblem } = await import("../js/guided/split.js");
  const name = (id) => budget.categories.find((c) => c.id === id)?.name;
  const why = (lines, amount = 10) => splitProblem({ form: { amount }, lines }, name);
  assert.equal(why([]).text, "Add a category first.");
  const zero = { categoryId: "home", amount: 0 };
  const p = why([{ categoryId: "food", amount: 10 }, zero]);
  assert.equal(p.text, "Home needs an amount.");
  assert.equal(p.line, zero);
  assert.equal(why([{ categoryId: "", amount: 4 }, { categoryId: "food", amount: 6 }]).text, "Choose a category for $4.00.");
  assert.equal(why([{ categoryId: "food", amount: 4 }]).text, "$6.00 is left to assign.");
  assert.equal(why([{ categoryId: "food", amount: 14 }]).text, "The lines add up to $4.00 too much.");
  assert.equal(why([{ categoryId: "food", amount: 4 }, { categoryId: "home", amount: 6 }]), null);
});

test("a saved transfer or card payment is edited from either side without turning round", async () => {
  const { editTransfer, transferForm } = await import("../js/guided/split.js");
  const { addTransaction, replaceTransaction } = await import("../js/mutate.js");
  const { makePayFrom } = await import("../js/util.js");
  const base = {
    id: "m", accounts: [{ id: "chk", name: "Checking", type: "checking" }, { id: "sav", name: "Savings", type: "savings" }],
    creditCards: [{ id: "visa", name: "Visa" }], categoryGroups: [{ id: "g", name: "G" }],
    categories: [{ id: "pv", name: "Visa Payment", groupId: "g", creditCardId: "visa" }], payees: [], transactions: [], monthlyBudgets: {},
  };
  const amounts = (b) => Object.fromEntries(b.transactions.map((t) => [t.accountId, t.amount]));
  const forms = [
    { accountId: "chk", transferAccountId: "sav", type: "transfer", amount: 40, date: "2026-12-02" },
    { accountId: "chk", categoryId: "pv", type: "expense", amount: 40, date: "2026-12-02" },
    { accountId: "visa", categoryId: makePayFrom("chk"), type: "expense", amount: 40, date: "2026-12-02" },
  ];
  for (const form of forms) {
    const { budget: b } = addTransaction(base, form);
    assert.equal(b.transactions.length, 2);
    const was = amounts(b);
    for (const t of b.transactions) {
      const d = editTransfer(b, t);
      assert.equal(d.form.accountId, "chk");
      assert.equal(d.to, form.transferAccountId || "visa");
      d.form.amount = 55;
      const { budget: after, error } = replaceTransaction(b, t.id, transferForm(b, d));
      assert.equal(error, undefined);
      assert.deepEqual(after.transactions.map((x) => x.id).sort(), b.transactions.map((x) => x.id).sort());
      assert.deepEqual(amounts(after), Object.fromEntries(Object.entries(was).map(([k, n]) => [k, Math.sign(n) * 55])));
    }
  }
  assert.equal(editTransfer(base, { id: "e", type: "expense", accountId: "chk", amount: 5 }), null);
});
