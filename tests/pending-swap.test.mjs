// A posted bank charge replaces its pending version, also when the bank didn't link them and the amount changed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { freshBudgetShell, addAccount, addCategory, addTransaction, normalizeBudget, updateTransaction } from "../js/mutate.js";
import { applyBankBatch, setBankLink, setBankSettings, findBankTx, statsLine, sumStats } from "../js/bankmap.js";

function fixture() {
  let b = normalizeBudget(freshBudgetShell("Test", "u1"));
  b = addAccount(b, { name: "USAA Checking", type: "checking", balance: 1000 });
  b = { ...b, categoryGroups: [{ id: "g1", name: "Everyday" }] };
  b = addCategory(b, { name: "Groceries", groupId: "g1" }).budget;
  b = addCategory(b, { name: "Dining Out", groupId: "g1" }).budget;
  b = { ...b, transactions: b.transactions.map((t) => ({ ...t, date: "2026-11-01" })) };
  b = setBankLink(b, "p-chk", b.accounts[0].id, { itemId: "i1", institution: "USAA" });
  b = setBankSettings(b, { includePending: true });
  return { b, cat: (n) => b.categories.find((c) => c.name === n).id };
}

const T = (id, amount, extra = {}) => ({
  transaction_id: id, account_id: "p-chk", amount, date: "2026-12-08", name: "NEWKS EATERY", merchant_name: "Newk's Eatery",
  pending: false, pending_transaction_id: null, pfc: { primary: "FOOD_AND_DRINK", detailed: "FOOD_AND_DRINK_RESTAURANT" }, ...extra,
});
const batch = (parts) => ({ v: 1, itemId: "i1", institution: "USAA", accounts: [], added: [], modified: [], removed: [], ...parts });
const bankCount = (b) => b.transactions.filter((t) => t.bankId).length;

function withPending(amount, extra = {}) {
  const { b, cat } = fixture();
  let out = applyBankBatch(b, batch({ added: [T("pend1", amount, { pending: true, date: "2026-12-06", ...extra })] })).budget;
  const p = findBankTx(out, "pend1");
  out = updateTransaction(out, p.id, { categoryId: cat("Dining Out"), categoryConfirmed: true, note: "Lunch with Sam" });
  return { b: out, cat, id: p.id };
}

test("a posted charge with a tip replaces the unlinked pending one and keeps category and memo", () => {
  const { b, cat, id } = withPending(13.04);
  const r = applyBankBatch(b, batch({ added: [T("post1", 15.69)], removed: [{ transaction_id: "pend1", account_id: "p-chk" }] }));
  const t = findBankTx(r.budget, "post1");
  assert.equal(t.id, id, "same record, so nothing set on it is lost");
  assert.equal(t.amount, 15.69);
  assert.equal(t.date, "2026-12-08");
  assert.equal(t.bankPending, false);
  assert.equal(t.categoryId, cat("Dining Out"));
  assert.equal(t.note, "Lunch with Sam");
  assert.equal(bankCount(r.budget), 1);
  assert.equal(r.stats.replaced, 1);
  assert.equal(r.stats.added, 0);
  assert.match(statsLine(r.stats), /1 pending replaced by posted, Newk's Eatery changed from \$13\.04 to \$15\.69/);
});

test("a split pending charge keeps its split, resized to the posted amount", () => {
  const { b, cat } = withPending(100, { merchant_name: "Walmart", name: "WALMART GROCERY" });
  const p = findBankTx(b, "pend1");
  const split = updateTransaction(b, p.id, { splits: [{ categoryId: cat("Groceries"), amount: 75 }, { categoryId: cat("Dining Out"), amount: 25 }] });
  const r = applyBankBatch(split, batch({ added: [T("post1", 92, { merchant_name: "Walmart", name: "WALMART.COM" })] }));
  const t = findBankTx(r.budget, "post1");
  assert.equal(t.amount, 92);
  assert.deepEqual(t.splits.map((s) => s.amount), [69, 23]);
});

test("the bank's own link still works and wins over a name match", () => {
  const { b, cat } = withPending(30, { merchant_name: "Shell", name: "SHELL OIL" });
  const r = applyBankBatch(b, batch({ added: [T("post1", 31.25, { merchant_name: "Shell Gas", name: "SHELL", pending_transaction_id: "pend1" })] }));
  assert.equal(findBankTx(r.budget, "post1").categoryId, cat("Dining Out"));
  assert.equal(bankCount(r.budget), 1);
});

test("a different payee, a far-off amount or an old pending charge is not replaced", () => {
  const { b } = withPending(13.04);
  const other = applyBankBatch(b, batch({ added: [T("post1", 13.04, { merchant_name: "Chick-fil-A", name: "CHICK-FIL-A" })] }));
  assert.equal(bankCount(other.budget), 2);
  const far = applyBankBatch(b, batch({ added: [T("post2", 40)] }));
  assert.equal(bankCount(far.budget), 2);
  const late = applyBankBatch(b, batch({ added: [T("post3", 13.04, { date: "2026-12-20" })] }));
  assert.equal(bankCount(late.budget), 2);
});

test("only a pending charge is replaced, and only by a posted one", () => {
  const { b } = fixture();
  const posted = applyBankBatch(b, batch({ added: [T("a1", 13.04)] })).budget;
  const again = applyBankBatch(posted, batch({ added: [T("a2", 14)] }));
  assert.equal(bankCount(again.budget), 2, "an earlier posted charge is never replaced");
  const { b: pb } = withPending(13.04);
  const twoPending = applyBankBatch(pb, batch({ added: [T("pend2", 14, { pending: true })] }));
  assert.equal(bankCount(twoPending.budget), 2, "a pending charge never replaces another pending one");
  const linkedToPosted = applyBankBatch(posted, batch({ added: [T("a3", 13.04, { pending_transaction_id: "a1" })] }));
  assert.equal(bankCount(linkedToPosted.budget), 2, "a bank link to a posted record doesn't replace it");
});

test("when two pending charges could match, the closest amount is replaced", () => {
  const { b } = withPending(13.04);
  const two = applyBankBatch(b, batch({ added: [T("pend2", 15.5, { pending: true, date: "2026-12-07" })] })).budget;
  const r = applyBankBatch(two, batch({ added: [T("post1", 15.69)] }));
  assert.equal(findBankTx(r.budget, "post1").id, findBankTx(two, "pend2").id);
  assert.ok(findBankTx(r.budget, "pend1"));
});

test("sumStats adds up amount changes from every batch", () => {
  const s = sumStats([{ replaced: 1, updated: 1, changes: [{ payee: "A", from: 1, to: 2 }] }, { replaced: 1, updated: 1, changes: [{ payee: "B", from: 3, to: 4 }] }]);
  assert.equal(s.replaced, 2);
  assert.equal(s.changes.length, 2);
  assert.equal(statsLine(s), "2 pending replaced by posted, 2 with a new amount");
});

test("a charge typed in before the tip is replaced by the bank's posted version", () => {
  const { b, cat } = fixture();
  const typed = addTransaction(b, { type: "expense", date: "2026-12-06", payee: "Newk's", amount: 50, accountId: b.accounts[0].id, categoryId: cat("Dining Out"), note: "Team lunch" }).budget;
  const id = typed.transactions.at(-1).id;
  const r = applyBankBatch(typed, batch({ added: [T("post1", 58.4)] }));
  const t = r.budget.transactions.find((x) => x.id === id);
  assert.equal(t.bankId, "post1");
  assert.equal(t.amount, 58.4);
  assert.equal(t.date, "2026-12-08");
  assert.equal(t.categoryId, cat("Dining Out"));
  assert.equal(t.note, "Team lunch");
  assert.equal(r.budget.transactions.filter((x) => x.payee !== "Starting Balance" && x.subtype !== "starting_balance").length, 1);
  assert.match(statsLine(r.stats), /1 matched to ones you entered, Newk's changed from \$50\.00 to \$58\.40/);
});

test("a typed-in charge with another payee or a far-off amount stays apart", () => {
  const { b, cat } = fixture();
  const typed = addTransaction(b, { type: "expense", date: "2026-12-06", payee: "Kroger", amount: 50, accountId: b.accounts[0].id, categoryId: cat("Groceries") }).budget;
  const other = applyBankBatch(typed, batch({ added: [T("post1", 52)] }));
  assert.ok(!other.budget.transactions.find((x) => x.payee === "Kroger").bankId);
  const far = applyBankBatch(typed, batch({ added: [T("post2", 90, { merchant_name: "Kroger", name: "KROGER" })] }));
  assert.ok(!far.budget.transactions.find((x) => x.payee === "Kroger").bankId);
});

test("pending comes in uncleared and clears when the posted one replaces it", () => {
  const { b, id } = withPending(13.04);
  assert.equal(b.transactions.find((t) => t.id === id).cleared, false);
  const r = applyBankBatch(b, batch({ added: [T("post1", 15.69, { pending_transaction_id: "pend1" })], removed: [{ transaction_id: "pend1", account_id: "p-chk" }] }));
  assert.equal(findBankTx(r.budget, "post1").cleared, true);
});

test("pending that turns posted in place (modified) clears; a still-pending update keeps a hand-set cleared", () => {
  const { b, id } = withPending(13.04);
  const hand = updateTransaction(b, id, { cleared: true });
  const still = applyBankBatch(hand, batch({ modified: [T("pend1", 13.5, { pending: true })] })).budget;
  assert.equal(findBankTx(still, "pend1").cleared, true, "hand-cleared stays cleared");
  const posted = applyBankBatch(b, batch({ modified: [T("pend1", 13.5)] })).budget;
  assert.equal(findBankTx(posted, "pend1").cleared, true);
});

test("a posted charge comes in cleared", () => {
  const { b } = fixture();
  const r = applyBankBatch(b, batch({ added: [T("p9", 7)] }));
  assert.equal(findBankTx(r.budget, "p9").cleared, true);
});
