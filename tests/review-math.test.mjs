/** Regressions for the adversarial review's money findings (income from the ledger, cards, edits, deletes). */
import { test } from "node:test";
import assert from "node:assert/strict";
import * as M from "../js/mutate.js?v=154";
import * as C from "../js/calc.js?v=154";
import * as S from "../js/store.js?v=154";
import { newer } from "../js/syncmerge.js?v=154";
import { RTA } from "../js/util.js?v=154";

function base({ cash = 1000, card = 0 } = {}) {
  const groups = [{ id: "g1", name: "Everyday" }];
  const categories = ["Groceries", "Gas"].map((n, i) => ({ id: "c" + i, groupId: "g1", name: n }));
  const b = M.finishWizard({ name: "T", accounts: [{ id: "chk", name: "Checking", balance: cash }], creditCards: [{ id: "visa", name: "Visa", balance: card }], groups, categories });
  b.transactions = b.transactions.map((t) => ({ ...t, date: "2026-09-01" }));
  return M.normalizeBudget(b);
}
const add = (b, form) => { const r = M.addTransaction(b, form); assert.ok(!r.error, r.error); return r.budget; };
const payCat = (b) => b.categories.find((c) => c.creditCardId === "visa").id;
const state = (b) => ({ sv: 1, setupComplete: true, activeBudgetId: b.id, users: [], budgets: [b] });

test("income recorded on two devices in the same month both count (no monthly total to overwrite)", async () => {
  const b0 = base();
  const sA = state(add(b0, { date: "2026-12-02", accountId: "chk", amount: 100, categoryId: RTA, payee: "Paycheck" }));
  await new Promise((r) => setTimeout(r, 3));
  const sB = state(add(b0, { date: "2026-12-03", accountId: "chk", amount: 50, categoryId: RTA, payee: "Gift" }));
  const server = S.explode(state(b0), new Map());
  for (const r of [...S.recordsForPush(state(b0), sA), ...S.recordsForPush(state(b0), sB).map((x) => ({ ...x, dev: "zz", t: x.t + 1 }))]) {
    const cur = server.get(r.id);
    if (!cur || newer(r, cur)) server.set(r.id, r);
  }
  const merged = S.assemble(server).budgets[0];
  assert.equal(C.inflowsOf(merged)["2026-12"], 150);
  assert.equal(C.readyToAssign(merged, "2026-12"), 1150);
});

test("older budgets: stored income totals move into the ledger once, Ready to Assign unchanged", () => {
  let b = base();
  b = add(b, { date: "2026-10-02", accountId: "chk", amount: 500, categoryId: RTA, payee: "Pay" });
  b = add(b, { date: "2026-10-05", accountId: "chk", amount: 80, payee: "Moved to savings in YNAB" });
  b = add(b, { date: "2026-10-06", accountId: "chk", amount: 12, payee: "Truly uncategorized" });
  // What an older version stored: income 500 minus the 80 sent to Ready to Assign in October, and in
  // September a 5.00 difference that no line explains.
  const legacy = { ...b, incomeFromLedger: undefined, inflowAdjust: undefined, inflows: { "2026-09": 1005, "2026-10": 420 } };
  const n = M.normalizeBudget(legacy);
  assert.equal(n.transactions.find((t) => t.amount === 80).categoryId, RTA);
  assert.ok(!n.transactions.find((t) => t.amount === 12).categoryId);
  assert.deepEqual(n.inflowAdjust, { "2026-09": 5 });
  assert.equal(C.inflowsOf(n)["2026-10"], 420);
  assert.equal(C.inflowsOf(n)["2026-09"], 1005);
  assert.equal(n.incomeFromLedger, true);
  // Runs once: a second pass changes nothing, and the flag survives a save and reload.
  assert.deepEqual(M.normalizeBudget({ ...n, inflows: { "2026-10": 1 } }).inflowAdjust, { "2026-09": 5 });
  const back = S.assemble(S.explode(state(n), new Map())).budgets[0];
  assert.equal(back.incomeFromLedger, true);
  assert.equal(C.inflowsOf(back)["2026-10"], 420);
});

test("income on a credit card lowers what's owed and counts toward Ready to Assign", () => {
  let b = base({ card: 200 });
  b = add(b, { date: "2026-10-05", accountId: "visa", amount: 50, categoryId: RTA, payee: "Cashback" });
  assert.equal(C.accountBalances(b).visa, 150);
  assert.equal(C.readyToAssign(b, "2026-10"), 1050);
});

test("an outflow sent to Ready to Assign stays an outflow; a refund sent there becomes income", () => {
  let b = base();
  b = add(b, { date: "2026-10-05", accountId: "chk", amount: 40, categoryId: "c0", payee: "Shop" });
  const out = b.transactions.at(-1).id;
  b = M.setTxCategory(b, out, RTA);
  assert.equal(C.accountBalances(b).chk, 960);
  assert.equal(C.readyToAssign(b, "2026-10"), 960);
  assert.equal(b.transactions.find((t) => t.id === out).categoryId, RTA);
  b = add(b, { date: "2026-10-06", accountId: "chk", amount: 10, categoryId: "c0", payee: "Return", isRefund: true });
  const rf = b.transactions.at(-1).id;
  b = M.setTxCategory(b, rf, RTA);
  assert.equal(b.transactions.find((t) => t.id === rf).type, "income");
  assert.equal(C.accountBalances(b).chk, 970);
  assert.equal(C.readyToAssign(b, "2026-10"), 970);
  // Income given a spending category becomes money into that category, not spending.
  b = M.setTxCategory(b, rf, "c1");
  assert.equal(C.accountBalances(b).chk, 970);
  assert.equal(C.available(b, "c1", "2026-10"), 10);
  // The form's "−" with Ready to Assign records money out of Ready to Assign.
  b = add(b, { date: "2026-10-07", accountId: "chk", amount: 5, categoryId: RTA, type: "expense", payee: "Out" });
  assert.equal(C.readyToAssign(b, "2026-10"), 955);
});

test("a negative opening balance stays negative, from the wizard and when adding an account", () => {
  let b = base({ cash: -50 });
  assert.equal(C.accountBalances(b).chk, -50);
  assert.equal(C.readyToAssign(b, "2026-09"), -50);
  b = M.addAccount(b, { name: "Overdrawn", balance: -20 });
  assert.equal(C.accountBalances(b)[b.accounts.find((a) => a.name === "Overdrawn").id], -20);
});

test("deleting a card returns its payment-category assignments to Ready to Assign", () => {
  let b = base();
  b = M.addCreditCard(b, { name: "Store Card", balance: 0 });
  const card = b.creditCards.find((c) => c.name === "Store Card").id;
  const pc = b.categories.find((c) => c.creditCardId === card).id;
  b = M.setAssigned(b, "2026-12", pc, 75);
  assert.equal(C.readyToAssign(b, "2026-12"), 925);
  b = M.deleteAccount(b, card, true);
  assert.equal(C.readyToAssign(b, "2026-12"), 1000);
});

test("deleting either side of a matched card payment deletes both", () => {
  let b = base({ card: 100 });
  b = add(b, { date: "2026-10-05", accountId: "visa", amount: 100, categoryId: "__pay_from__chk", payee: "Payment" });
  for (const side of ["chk", "visa"]) {
    const id = b.transactions.find((t) => t.type === "payment" && t.accountId === side).id;
    const d = M.deleteTransactions(b, [id]);
    assert.equal(d.transactions.filter((t) => t.type === "payment").length, 0, side);
    assert.equal(C.accountBalances(d).visa, 100);
    assert.equal(C.accountBalances(d).chk, 1000);
  }
});

test("when the other side is reconciled, money edits are refused and nothing is duplicated", () => {
  let b = base();
  b = M.addAccount(b, { name: "Savings", balance: 0 });
  const sav = b.accounts.find((a) => a.name === "Savings").id;
  b = add(b, { date: "2026-10-05", accountId: "chk", transferAccountId: sav, amount: 100, type: "transfer" });
  const out = b.transactions.find((t) => t.type === "transfer" && t.accountId === "chk");
  const inn = b.transactions.find((t) => t.type === "transfer" && t.accountId === sav);
  b = M.reconcileAccount(b, sav, "2026-10-31", 0, [inn.id]);
  const r = M.replaceTransaction(b, out.id, { date: "2026-10-05", accountId: "chk", transferAccountId: sav, amount: 150, type: "transfer" });
  assert.match(r.error, /reconciled/);
  const ok = M.replaceTransaction(b, out.id, { date: "2026-10-05", accountId: "chk", transferAccountId: sav, amount: 100, type: "transfer", note: "rent" });
  assert.ok(!ok.error);
  assert.equal(ok.budget.transactions.filter((t) => t.type === "transfer").length, 2);
  assert.equal(ok.budget.transactions.find((t) => t.id === out.id).note, "rent");

  let p = base({ card: 300 });
  p = add(p, { date: "2026-10-05", accountId: "chk", amount: 100, categoryId: payCat(p), payee: "Visa Payment" });
  const bank = p.transactions.find((t) => t.type === "payment" && t.accountId === "chk");
  const card = p.transactions.find((t) => t.type === "payment" && t.accountId === "visa");
  p = M.reconcileAccount(p, "visa", "2026-10-31", 0, [card.id]);
  assert.match(M.replaceTransaction(p, bank.id, { date: "2026-10-05", accountId: "chk", amount: 120, categoryId: payCat(p), payee: "Visa Payment" }).error, /reconciled/);
  assert.equal(M.updateTransaction(p, bank.id, { amount: 120 }), p, "a direct amount change is refused too");
});

test("a split purchase that posts at a new amount keeps its lines adding up", () => {
  let b = base();
  b = add(b, { date: "2026-12-02", accountId: "chk", amount: 50, payee: "Bistro", splits: [{ categoryId: "c0", amount: 30 }, { categoryId: "c1", amount: 20 }] });
  const id = b.transactions.at(-1).id;
  b = M.updateTransaction(b, id, { amount: 60 });
  const t = b.transactions.find((x) => x.id === id);
  assert.deepEqual(t.splits.map((s) => s.amount), [36, 24]);
  assert.equal(Math.round(M.rescaleSplits([{ amount: 10 }, { amount: 10 }, { amount: 10 }], 10).reduce((x, s) => x + s.amount, 0) * 100), 1000);
});

test("a card payment can't be a split line", () => {
  const b = base({ card: 100 });
  const r = M.addTransaction(b, { date: "2026-10-05", accountId: "chk", amount: 100, payee: "Mixed", splits: [{ categoryId: "c0", amount: 30 }, { categoryId: payCat(b), amount: 70 }] });
  assert.match(r.error, /split/);
});
