import test from "node:test";
import assert from "node:assert/strict";
import { availableChanges, bankArrivals, signed } from "../js/changes.js";
import { buildDemoBudget } from "./fixtures/sample-budget.js";
import { normalizeBudget, addTransaction, setAssigned } from "../js/mutate.js";
import { monthKey, todayKey } from "../js/util.js";

const base = () => normalizeBudget(buildDemoBudget());
const cat = (b, name) => b.categories.find((c) => c.name === name);

test("assigning names the one category that moved", () => {
  const b = base(), mk = monthKey(), id = cat(b, "Groceries").id;
  const next = setAssigned(b, mk, id, (b.monthlyBudgets[mk][id] || 0) + 25);
  const got = availableChanges(b, next, mk);
  assert.deepEqual(got.map((c) => c.name), ["Groceries"]);
  assert.equal(Math.round((got[0].to - got[0].from) * 100), 2500);
});

test("a card purchase reports the spending category, not the card's payment category too", () => {
  const b = base(), id = cat(b, "Dining Out").id;
  const res = addTransaction(b, { type: "expense", date: todayKey(), payee: "Pill Test", amount: 5, accountId: b.creditCards[0].id, categoryId: id, categoryConfirmed: true });
  assert.deepEqual(availableChanges(b, res.budget, monthKey()).map((c) => c.name), ["Dining Out"]);
});

test("another budget or no change says nothing", () => {
  const b = base();
  assert.deepEqual(availableChanges(b, b, monthKey()), []);
  assert.deepEqual(availableChanges(b, { ...base(), id: "other" }, monthKey()), []);
});

test("a change is written with its sign", () => {
  assert.equal(signed(132.6), "+$132.60");
  assert.match(signed(-18), /^[-−]\$18\.00$/);
});

test("approving a suggested purchase announces it, and undoing the approval too", () => {
  const b = base(), id = cat(b, "Dining Out").id;
  const res = addTransaction(b, { type: "expense", date: todayKey(), payee: "Pill Test", amount: 5, accountId: b.accounts[0].id, categoryId: id, categoryConfirmed: false });
  const waiting = res.budget;
  const ok = { ...waiting, transactions: waiting.transactions.map((t) => (t.payee === "Pill Test" ? { ...t, categoryConfirmed: true } : t)) };
  for (const [from, to, cents] of [[waiting, ok, -500], [ok, waiting, 500]]) {
    const got = availableChanges(from, to, monthKey());
    assert.deepEqual(got.map((c) => c.name), ["Dining Out"]);
    assert.equal(Math.round((got[0].to - got[0].from) * 100), cents);
  }
});

test("a bank transaction that wasn't there before is an arrival", () => {
  const b = base(), next = { ...b, transactions: [...b.transactions, { id: "plaid-1", bankId: "1" }] };
  assert.equal(bankArrivals(b, next), true);
  assert.equal(bankArrivals(next, next), false);
});

test("money sent to Ready to Assign names it; assigning money doesn't", () => {
  const b = base(), id = cat(b, "Dining Out").id;
  const res = addTransaction(b, { type: "expense", date: todayKey(), payee: "Pill Test", amount: -5, accountId: b.accounts[0].id, categoryId: id, categoryConfirmed: false });
  const waiting = res.budget;
  const income = { ...waiting, transactions: waiting.transactions.map((t) => (t.payee === "Pill Test" ? { ...t, type: "income", categoryId: null, amount: 5, categoryConfirmed: true } : t)) };
  const got = availableChanges(waiting, income, monthKey());
  assert.equal(got[0].name, "Ready to Assign");
  assert.equal(Math.round((got[0].to - got[0].from) * 100), 500);
  const mk = monthKey(), assigned = setAssigned(b, mk, id, (b.monthlyBudgets[mk][id] || 0) + 25);
  assert.ok(!availableChanges(b, assigned, mk).some((c) => c.ready));
});
