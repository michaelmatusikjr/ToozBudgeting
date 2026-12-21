import { test } from "node:test";
import assert from "node:assert/strict";
import { bankCheck } from "../js/bankcheck.js";

const now = 1_000_000_000;
const state = (balance, extra = {}) => ({ lastPull: now, items: { items: [{ status: "ok", lastSyncAt: now - 1000, accounts: [{ id: "p1", balance }] }] }, ...extra });
const budget = (txs) => ({ accounts: [{ id: "a", name: "Checking", balance: 100 }], bankLinks: { accounts: { p1: { target: "a" } } }, transactions: txs });
const spend = (amount, more = {}) => ({ accountId: "a", type: "expense", amount, date: "2026-12-01", cleared: true, ...more });

test("a matching balance raises nothing, with or without pending charges", () => {
  const b = budget([spend(10), spend(5, { cleared: false, bankPending: true })]);
  for (const bank of [90, 85]) assert.deepEqual(bankCheck(b, state(bank), now).off, []);
  assert.ok(bankCheck(b, state(90), now).linked.has("a"));
});

test("a mismatch is reported", () => {
  const [m] = bankCheck(budget([spend(10)]), state(70), now).off;
  assert.deepEqual([m.id, m.bank, m.app], ["a", 70, 90]);
});

test("nothing is said while this device is behind, or rows are waiting", () => {
  const b = budget([spend(10)]);
  assert.deepEqual(bankCheck(b, state(70, { lastPull: now - 120000 }), now).off, []);
  assert.deepEqual(bankCheck(b, state(70, { waitingAccounts: { p1: 1 } }), now).off, []);
  assert.deepEqual(bankCheck(b, state(70), now + 4 * 86400000).off, []);
});

test("an account no connected bank reports on is not linked", () => {
  assert.equal(bankCheck(budget([]), {}, now).linked.size, 0);
});
