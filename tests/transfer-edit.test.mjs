// Editing either entry of a transfer keeps the direction the money went.
import { test } from "node:test";
import assert from "node:assert/strict";
import { freshBudgetShell, addAccount, addCreditCard, addTransaction, replaceTransaction, normalizeBudget } from "../js/mutate.js";
import { accountBalances } from "../js/calc.js";
import { detailRows } from "../js/txInfo.js";

function fixture() {
  let b = normalizeBudget(freshBudgetShell("Test", "u1"));
  b = addAccount(b, { name: "Checking", type: "checking", balance: 1000 });
  b = addAccount(b, { name: "Savings", type: "savings", balance: 500 });
  b = addCreditCard(b, { name: "Visa", balance: 200 });
  return { b, chk: b.accounts[0].id, sav: b.accounts[1].id, visa: b.creditCards[0].id };
}

// What the edit sheet sends back for an entry: its own account first, the other one second.
const formOf = (tx, extra) => ({
  type: "transfer", date: tx.date, payee: tx.payee, amount: Math.abs(tx.amount),
  accountId: tx.accountId, transferAccountId: tx.transferAccountId, ...extra,
});

for (const [from, to] of [["chk", "sav"], ["chk", "visa"], ["visa", "chk"]]) {
  test(`editing either entry of a ${from} to ${to} transfer keeps its direction`, () => {
    const f = fixture();
    const start = addTransaction(f.b, { date: "2026-12-01", amount: 10, accountId: f[from], transferAccountId: f[to] }).budget;
    const want = accountBalances(start);
    for (const side of [f[from], f[to]]) {
      const tx = start.transactions.find((t) => t.type === "transfer" && t.accountId === side);
      const res = replaceTransaction(start, tx.id, formOf(tx, { note: "hi" }));
      assert.equal(res.error, undefined);
      assert.deepEqual(accountBalances(res.budget), want);
      const after = res.budget.transactions.find((t) => t.id === tx.id);
      assert.equal(after.accountId, side);
      assert.equal(after.amount, tx.amount);
      assert.equal(res.budget.transactions.filter((t) => t.type === "transfer").length, 2);
      const label = side === f[from] ? "To" : "From";
      assert.ok(detailRows(res.budget, after).some(([k]) => k === label));

      const more = replaceTransaction(start, tx.id, formOf(tx, { amount: 25 })).budget;
      assert.equal(more.transactions.find((t) => t.id === tx.id).amount, Math.sign(tx.amount) * 25);
    }
  });
}

test("editing one entry leaves the other's bank link and cleared mark alone", () => {
  const f = fixture();
  const made = addTransaction(f.b, { date: "2026-12-01", amount: 10, accountId: f.chk, transferAccountId: f.sav }).budget;
  const start = { ...made, transactions: made.transactions.map((t) => ({ ...t, bankId: `bank-${t.accountId}`, cleared: t.accountId === f.chk })) };
  for (const tx of start.transactions) {
    const after = replaceTransaction(start, tx.id, formOf(tx, { note: "hi" })).budget.transactions;
    for (const was of start.transactions) {
      const now = after.find((t) => t.id === was.id);
      assert.equal(now.bankId, was.bankId);
      assert.equal(now.cleared, was.cleared);
    }
  }
});
