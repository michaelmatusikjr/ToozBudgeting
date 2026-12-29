/** 1.11.0: View details (Transactions, swipe right): fields, payee names before a merge, and edit lines. */
import { test } from "node:test";
import assert from "node:assert/strict";

const mem = new Map();
if (!globalThis.localStorage) globalThis.localStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
const { payeeNames, detailRows, signedAmount } = await import("../js/txInfo.js");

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


test("income says Ready to Assign", () => {
  const row = (t) => detailRows(budget, t).find(([k]) => k === "Category")[1];
  assert.equal(row({ id: "i", type: "income", categoryId: null, amount: 5, accountId: "chk", date: "2026-12-04" }), "Ready to Assign");
  assert.equal(row({ id: "e", type: "expense", amount: 5, accountId: "chk", date: "2026-12-04" }), "No category");
});

test("a transfer or payment is a plus where the money arrived and a minus where it left", async () => {
  const { lastWeek } = await import("../js/guided/data.js");
  const at = (accountId, amount, type = "transfer") => signedAmount(budget, { id: "x", type, accountId, amount });
  assert.equal(at("chk", -10), "−$10.00");
  assert.equal(at("chk", 10), "+$10.00");
  assert.equal(at("visa", -10), "+$10.00", "into a card: it owes less");
  assert.equal(at("visa", 10), "−$10.00", "out of a card: it owes more");
  assert.equal(at("chk", 10, "payment"), "−$10.00");
  assert.equal(at("visa", 10, "payment"), "+$10.00");
  const pair = (from, to) => lastWeek({ ...budget, transactions: [{ id: "a", type: "transfer", transferLinkId: "k", date: "2026-12-04", ...from }, { id: "b", type: "transfer", transferLinkId: "k", date: "2026-12-04", ...to }] }, "2026-12-05").map((t) => t.id);
  assert.deepEqual(pair({ accountId: "chk", amount: -10 }, { accountId: "visa", amount: -10 }), ["a"]);
  assert.deepEqual(pair({ accountId: "visa", amount: 10 }, { accountId: "chk", amount: 10 }), ["a"]);
});
