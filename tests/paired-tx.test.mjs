// Transfers and card payments: neither half is ever left behind alone (second review, B1, B2, B3 and B6).
import { test } from "node:test";
import assert from "node:assert/strict";
import { freshBudgetShell, addAccount, addCreditCard, addTransaction, replaceTransaction, deleteTransactions, unreconcileTransaction, resolveDuplicatePair, normalizeBudget } from "../js/mutate.js";
import { accountBalances, budgetSnapshot, inflowsOf, readyToAssign } from "../js/calc.js";
import { makePayFrom, monthKey } from "../js/util.js";

const day = `${monthKey()}-02`;
function fixture() {
  let b = normalizeBudget(freshBudgetShell("Test", "u1"));
  b = addAccount(b, { name: "Checking", type: "checking", balance: 1000 });
  b = addAccount(b, { name: "Savings", type: "savings", balance: 500 });
  b = addCreditCard(b, { name: "Visa", balance: 0 });
  b = addCreditCard(b, { name: "Amex", balance: 0 });
  const pay = (id) => b.categories.find((c) => c.creditCardId === id).id;
  const [chk, sav] = b.accounts.map((a) => a.id), [visa, amex] = b.creditCards.map((c) => c.id);
  return { b, chk, sav, visa, amex, payVisa: pay(visa), payAmex: pay(amex) };
}
const lockHalf = (b, acc) => ({ ...b, transactions: b.transactions.map((t) => t.accountId === acc && t.subtype !== "starting_balance" ? { ...t, reconciled: true } : t) });
const real = (b) => b.transactions.filter((t) => t.subtype !== "starting_balance");
const rta = (b) => readyToAssign(b, monthKey(), b.monthlyBudgets, inflowsOf(b));
const paid = (f, extra) => addTransaction(f.b, { date: day, amount: 200, accountId: f.chk, categoryId: f.payVisa, type: "expense", ...extra }).budget;

test("B1: a transfer with a reconciled other side is not deleted, and is once unlocked", () => {
  const f = fixture();
  const b = lockHalf(addTransaction(f.b, { type: "transfer", date: day, amount: 300, accountId: f.chk, transferAccountId: f.sav }).budget, f.sav);
  const [out, inn] = real(b);
  assert.equal(deleteTransactions(b, [out.id]), b);
  assert.equal(deleteTransactions(b, [out.id, inn.id]), b);
  assert.ok(resolveDuplicatePair(b, { newTxId: "x", existingTxId: out.id }, "left").error);
  const open = unreconcileTransaction(b, inn.id).budget;
  assert.deepEqual(accountBalances(deleteTransactions(open, [out.id])), accountBalances(f.b));
});

test("B1: the same for a card payment, from either side", () => {
  const f = fixture();
  for (const [locked, from] of [[f.visa, f.chk], [f.chk, f.visa]]) {
    const b = lockHalf(paid(f), locked);
    assert.equal(deleteTransactions(b, [real(b).find((t) => t.accountId === from).id]), b);
  }
  const both = paid(f);
  assert.equal(real(deleteTransactions(both, [real(both)[0].id])).length, 0);
});

test("B2: changing the card on a payment moves it, opened from either side", () => {
  const f = fixture();
  const want = accountBalances(paid(f, { categoryId: f.payAmex }));
  const b = paid(f);
  const [bank, card] = [f.chk, f.visa].map((id) => real(b).find((t) => t.accountId === id));
  const viaBank = replaceTransaction(b, bank.id, { date: day, amount: 200, accountId: f.chk, categoryId: f.payAmex, type: "payment" }).budget;
  const viaCard = replaceTransaction(b, card.id, { date: day, amount: 200, accountId: f.amex, categoryId: makePayFrom(f.chk), type: "payment" }).budget;
  for (const out of [viaBank, viaCard]) {
    assert.equal(real(out).length, 2);
    assert.deepEqual(accountBalances(out), want);
    assert.equal(rta(out), rta(b));
    assert.equal(budgetSnapshot(out, monthKey()).available[f.payVisa], 0);
    assert.ok(real(out).every((t) => t.paymentLinkStatus === "linked"));
  }
});

test("B2: a look-alike half already on the old card is not pulled in", () => {
  const f = fixture();
  let b = addTransaction(f.b, { date: day, amount: 200, accountId: f.visa, categoryId: makePayFrom(f.sav), type: "expense" }).budget;
  b = addTransaction(b, { date: day, amount: 200, accountId: f.chk, categoryId: f.payVisa, type: "expense" }).budget;
  const mine = b.transactions.at(-2);
  const out = replaceTransaction(b, mine.id, { date: day, amount: 200, accountId: f.chk, categoryId: f.payAmex, type: "payment" }).budget;
  assert.deepEqual(accountBalances(out), { [f.chk]: 800, [f.sav]: 300, [f.visa]: -200, [f.amex]: -200 });
});

test("B6: changing the paying account moves the money on both sides", () => {
  const f = fixture();
  const b = paid(f);
  const card = real(b).find((t) => t.accountId === f.visa), bank = real(b).find((t) => t.accountId === f.chk);
  const viaCard = replaceTransaction(b, card.id, { date: day, amount: 200, accountId: f.visa, categoryId: makePayFrom(f.sav), type: "payment" }).budget;
  const viaBank = replaceTransaction(b, bank.id, { date: day, amount: 200, accountId: f.sav, categoryId: f.payVisa, type: "payment" }).budget;
  for (const out of [viaCard, viaBank]) {
    assert.equal(real(out).length, 2);
    assert.deepEqual(accountBalances(out), { [f.chk]: 1000, [f.sav]: 300, [f.visa]: -200, [f.amex]: 0 });
    assert.equal(rta(out), rta(b));
    assert.equal(real(out).find((t) => t.accountId === f.visa).paymentFromAccountId, f.sav);
  }
});

test("an amount or date change keeps the other half and its bank link", () => {
  const f = fixture();
  const made = paid(f);
  const b = { ...made, transactions: made.transactions.map((t) => (t.type === "payment" ? { ...t, bankId: `bank-${t.accountId}` } : t)) };
  const bank = real(b).find((t) => t.accountId === f.chk);
  const out = replaceTransaction(b, bank.id, { date: day, amount: 250, accountId: f.chk, categoryId: f.payVisa, type: "payment" }).budget;
  const half = real(out).find((t) => t.accountId === f.visa);
  assert.equal(half.id, real(b).find((t) => t.accountId === f.visa).id);
  assert.deepEqual([half.amount, half.bankId], [250, `bank-${f.visa}`]);
});
