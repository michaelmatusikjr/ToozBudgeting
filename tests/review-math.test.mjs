/** Regressions for the adversarial review's money findings (income from the ledger, cards, edits, deletes). */
import { test } from "node:test";
import assert from "node:assert/strict";
import * as M from "../js/mutate.js?v=1101";
import * as C from "../js/calc.js?v=1101";
import * as S from "../js/store.js?v=1101";
import { newer } from "../js/syncmerge.js?v=1101";
import { RTA } from "../js/util.js?v=1101";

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

test("income on a credit card lowers what's owed; like YNAB, it doesn't add to Ready to Assign while the card owes money", () => {
  let b = base({ card: 200 });
  b = add(b, { date: "2026-10-05", accountId: "visa", amount: 50, categoryId: RTA, payee: "Cashback" });
  assert.equal(C.accountBalances(b).visa, 150);
  assert.equal(C.readyToAssign(b, "2026-10"), 1000);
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

/* ---------- second review ---------- */

test("an older device that rewrites the budget header can't drop the ledger-income marker or its fixed amounts", () => {
  const b = { ...base(), incomeFromLedger: true, inflowAdjust: { "2026-10": -50 } };
  const recs = S.explode(state(b), new Map());
  assert.ok(recs.has(`li:${b.id}`));
  // What an older version pushes: the header without the new fields, and its own monthly totals.
  const hdr = recs.get(`budget:${b.id}`);
  const { incomeFromLedger: _a, inflowAdjust: _b, ...oldBody } = hdr.body;
  recs.set(hdr.id, { ...hdr, body: oldBody, t: hdr.t + 10 });
  recs.set(`in:${b.id}:2026-10`, { id: `in:${b.id}:2026-10`, kind: "inflow", budgetId: b.id, body: { month: "2026-10", amount: 1 }, t: 1, dev: "old", deleted: false });
  const back = S.assemble(recs).budgets[0];
  assert.equal(back.incomeFromLedger, true);
  assert.deepEqual(back.inflowAdjust, { "2026-10": -50 });
  // And a newer device never deletes the older devices' monthly totals.
  const next = S.explode(state(back), recs);
  assert.equal(S.changedRecords(next, recs).filter((r) => r.kind === "inflow").length, 0);
});

test("closing and deleting an account takes its balance out of Ready to Assign", () => {
  let b = base();
  b = M.addAccount(b, { name: "Old Savings", balance: 300 });
  const sav = b.accounts.find((a) => a.name === "Old Savings").id;
  const before = C.readyToAssign(b, U_MONTH());
  const r = M.closeAccountBalance(b, { accountId: sav, action: "delete", selections: [{ key: "rta", amount: 300 }], absBalance: 300 });
  assert.ok(r.covered);
  assert.ok(!r.budget.accounts.some((a) => a.id === sav));
  assert.equal(C.readyToAssign(r.budget, U_MONTH()), before - 300);
});
function U_MONTH() { return new Date().toISOString().slice(0, 7); }

test("cash back on a card works like YNAB: Ready to Assign doesn't change, the payment category keeps the extra", () => {
  let b = base({ card: 0 });
  b = add(b, { date: "2026-10-02", accountId: "visa", amount: 100, categoryId: "c0", payee: "Shop" });
  b = M.setAssigned(b, "2026-10", "c0", 100);
  assert.equal(C.available(b, payCat(b), "2026-10"), 100);
  const rta = C.readyToAssign(b, "2026-10");
  b = add(b, { date: "2026-10-05", accountId: "visa", amount: 30, categoryId: RTA, payee: "Cashback" });
  assert.equal(C.accountBalances(b).visa, 70);
  assert.equal(C.available(b, payCat(b), "2026-10"), 100, "YNAB leaves the payment category alone");
  assert.equal(C.readyToAssign(b, "2026-10"), rta, "and Ready to Assign");
  // Paying the card off leaves the $30 in the payment category, so nothing is lost or made up.
  b = add(b, { date: "2026-10-20", accountId: "chk", amount: 70, categoryId: payCat(b), payee: "Visa Payment" });
  assert.equal(C.accountBalances(b).visa, 0);
  assert.equal(C.available(b, payCat(b), "2026-10"), 30);
  // Cash back beyond what the card owes leaves it in credit; that part comes back to Ready to Assign.
  const before = C.readyToAssign(b, "2026-10");
  b = add(b, { date: "2026-10-25", accountId: "visa", amount: 5, categoryId: RTA, payee: "Cashback" });
  assert.equal(C.readyToAssign(b, "2026-10"), before + 5);
});

test("matched payments: editing one side keeps the other; the bank dropping one side keeps the other", async () => {
  let b = base({ card: 100 });
  b = add(b, { date: "2026-10-05", accountId: "chk", amount: 100, categoryId: payCat(b), payee: "Visa Payment" });
  const bank = b.transactions.find((t) => t.type === "payment" && t.accountId === "chk");
  const card = b.transactions.find((t) => t.type === "payment" && t.accountId === "visa");
  b = { ...b, transactions: b.transactions.map((t) => (t.id === card.id ? { ...t, bankId: "abc", note: "theirs" } : t)) };
  const r = M.replaceTransaction(b, bank.id, { date: "2026-10-05", accountId: "chk", amount: 100, categoryId: payCat(b), payee: "Visa Payment", note: "mine" });
  const kept = r.budget.transactions.find((t) => t.id === card.id);
  assert.ok(kept, "the card side keeps its id");
  assert.equal(kept.bankId, "abc");
  assert.equal(kept.note, "theirs");
  // Turning the payment into a purchase removes the other side, so nothing is left one-sided.
  const p = M.replaceTransaction(b, bank.id, { date: "2026-10-05", accountId: "chk", amount: 100, categoryId: "c0", payee: "Shop", type: "expense" });
  assert.equal(p.budget.transactions.filter((t) => t.type === "payment").length, 0);
  // A bank removing one side only deletes that side.
  assert.equal(M.deleteTransactions(b, [card.id], { withPaymentPartner: false }).transactions.filter((t) => t.type === "payment").length, 1);
});

test("transfers and matched payments keep their category; a recategorize is refused", () => {
  let b = base({ card: 100 });
  b = add(b, { date: "2026-10-05", accountId: "chk", amount: 100, categoryId: payCat(b), payee: "Visa Payment" });
  const card = b.transactions.find((t) => t.type === "payment" && t.accountId === "visa");
  assert.equal(M.setTxCategory(b, card.id, RTA), b);
  assert.equal(M.setTxCategory(b, card.id, "c0"), b);
  b = M.addAccount(b, { name: "Savings", balance: 0 });
  const sav = b.accounts.find((a) => a.name === "Savings").id;
  b = add(b, { date: "2026-10-06", accountId: "chk", transferAccountId: sav, amount: 200, type: "transfer" });
  const inn = b.transactions.find((t) => t.type === "transfer" && t.accountId === sav);
  assert.equal(M.setTxCategory(b, inn.id, RTA), b);
  assert.equal(M.categoryCanChange(inn), false);
});

test("a card can't be deleted while a bank payment or transfer still points at it", () => {
  let b = base();
  b = M.addCreditCard(b, { name: "Store Card", balance: 0 });
  const card = b.creditCards.find((c) => c.name === "Store Card").id;
  const pc = b.categories.find((c) => c.creditCardId === card).id;
  b = add(b, { date: "2026-10-05", accountId: "chk", amount: 50, categoryId: pc, payee: "Store Card Payment" });
  b = M.deleteTransactions(b, b.transactions.filter((t) => t.accountId === card && t.type === "payment").map((t) => t.id), { withPaymentPartner: false });
  assert.equal(M.deleteAccount(b, card, true), b);
});

test("reconciled expense: category can change (also to Ready to Assign), not to a card payment; opening balances never need one", async () => {
  const { needsApproval } = await import("../js/notify.js?v=1101");
  let b = base();
  const acct = "chk";
  const cat = "c0";
  const visaPay = payCat(b);
  const tx = { id: "r1", date: "2026-01-13", payee: "Shein", originalPayee: "Shein", type: "expense", amount: 12.67, accountId: acct, categoryId: null, reconciled: true, cleared: true };
  const refund = { ...tx, id: "r2", amount: -12.67 };
  const opening = { id: "sb", date: "2026-01-01", payee: "Starting Balance", originalPayee: "Starting Balance", type: "expense", subtype: "starting_balance", amount: 0, accountId: acct, categoryId: null };
  b = M.normalizeBudget({ ...b, transactions: [...b.transactions, tx, refund, opening] });
  assert.ok(M.isLocked(b, tx));
  assert.equal(needsApproval(opening), false);
  assert.equal(M.setTxCategory(b, "r1", visaPay), b, "a reconciled bank line can't become a card payment");
  let next = M.setTxCategory(b, "r1", cat);
  const r1 = next.transactions.find((t) => t.id === "r1");
  assert.equal(r1.categoryId, cat);
  assert.equal(r1.amount, 12.67);
  assert.equal(r1.reconciled, true);
  assert.equal(needsApproval(r1), false);
  next = M.setTxCategory(next, "r2", cat);
  assert.equal(next.transactions.find((t) => t.id === "r2").amount, -12.67, "refund keeps its direction");
  const before = C.accountBalances(b).chk;
  const asIncome = M.setTxCategory(b, "r2", RTA);
  const r2 = asIncome.transactions.find((t) => t.id === "r2");
  assert.equal(r2.type, "income");
  assert.equal(r2.reconciled, true);
  assert.equal(C.accountBalances(asIncome).chk, before, "the reconciled balance doesn't move");
});

test("Ready to Assign lines on a card that owes money only change the debt: a charge and its refund cancel out, as in YNAB", () => {
  let b = base({ card: 500 });
  const rta = C.readyToAssign(b, "2026-10");
  const pay = C.available(b, payCat(b), "2026-10");
  b = add(b, { date: "2026-10-03", accountId: "visa", amount: 12.67, categoryId: RTA, type: "expense", payee: "Shein" });
  assert.equal(C.readyToAssign(b, "2026-10"), rta, "a charge sent to Ready to Assign on an owing card leaves it alone");
  b = add(b, { date: "2026-10-04", accountId: "visa", amount: 12.67, categoryId: RTA, type: "expense", payee: "Shein", isRefund: true });
  const r2 = (n) => Math.round(n * 100) / 100;
  assert.equal(r2(C.accountBalances(b).visa), 500);
  assert.equal(r2(C.readyToAssign(b, "2026-10")), r2(rta));
  assert.equal(r2(C.available(b, payCat(b), "2026-10")), r2(pay));
});

test("on a card with a credit balance, a Ready to Assign outflow spends that credit and comes out of Ready to Assign (YNAB's Target RedCard case)", () => {
  let b = base({ card: 0 });
  // Overpay the card by 64.11: that credit is back in Ready to Assign.
  b = add(b, { date: "2026-10-02", accountId: "chk", amount: 64.11, categoryId: payCat(b), payee: "Target Payment" });
  const rta = C.readyToAssign(b, "2026-10");
  b = add(b, { date: "2026-10-10", accountId: "visa", amount: 64.11, categoryId: RTA, type: "expense", payee: "Reconciliation Balance Adjustment" });
  assert.equal(C.accountBalances(b).visa, 0);
  assert.equal(Math.round(C.readyToAssign(b, "2026-10") * 100) / 100, Math.round((rta - 64.11) * 100) / 100);
});
