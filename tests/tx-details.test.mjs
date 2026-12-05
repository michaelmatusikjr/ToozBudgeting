/** 1.11.0: View details (Transactions, swipe right): fields, payee names before a merge, and edit lines. */
import { test } from "node:test";
import assert from "node:assert/strict";

const mem = new Map();
if (!globalThis.localStorage) globalThis.localStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
const { payeeNames, detailRows, changeLines, signedAmount } = await import("../js/txInfo.js?v=1111");

const budget = {
  accounts: [{ id: "chk", name: "Checking" }], creditCards: [{ id: "visa", name: "Visa" }],
  categories: [{ id: "food", name: "Groceries" }, { id: "fun", name: "Fun" }],
  payees: [
    { id: "1", name: "KROGER #123", canonicalName: "Kroger" },
    { id: "2", name: "KROGER FUEL 88", canonicalName: "Kroger" },
    { id: "3", name: "Kroger", canonicalName: "Kroger" },
  ],
  transactions: [],
};
const tx = { id: "t1", type: "expense", date: "2026-12-04", amount: 12.5, accountId: "chk", categoryId: "food", originalPayee: "KROGER #123", payee: "Kroger", bankId: "p1", bankName: "KROGER #123", bankPfc: "FOOD_AND_DRINK", cleared: true, note: "milk" };
budget.transactions = [tx, { id: "t2", originalPayee: "KROGER FUEL 88" }];

test("payee names: shown and the original name before the merge (not the other merged names)", () => {
  const n = payeeNames(budget, tx);
  assert.equal(n.shown, "Kroger");
  assert.equal(n.original, "KROGER #123");
  assert.equal(n.bank, "", "the bank's name equals the saved one: listed once");
  assert.equal(n.merged, undefined);
  assert.deepEqual(payeeNames(budget, { originalPayee: "Kroger" }), { shown: "Kroger", original: "", bank: "" }, "never merged: nothing extra");
});

test("detail rows", () => {
  const rows = Object.fromEntries(detailRows(budget, tx));
  assert.equal(rows.Amount, "−$12.50");
  assert.equal(rows.Account, "Checking");
  assert.equal(rows.Category, "Groceries");
  assert.equal(rows.Note, "milk");
  assert.equal(rows.Status, "Cleared");
  assert.equal(rows.Source, "Bank sync");
  assert.equal(rows["Bank’s category"], "Food And Drink");
  assert.equal(signedAmount(budget, { ...tx, amount: -3 }), "+$3.00", "a refund is money in");
});

test("change lines name categories and accounts; additions list no changes", () => {
  const ev = { action: "transaction-edited", before: JSON.stringify({ categoryId: "food", amount: 12.5 }), after: JSON.stringify({ categoryId: "fun", amount: 13 }) };
  assert.deepEqual(changeLines(budget, ev), ["Amount: $12.50 → $13.00", "Category: Groceries → Fun"]);
  assert.deepEqual(changeLines(budget, { action: "transaction-added", before: null, after: "{}" }), []);
});
