import { test } from "node:test";
import assert from "node:assert/strict";
import { closeAccountBalance, archiveCategory, archiveFrees, addAccount, addTransaction } from "../js/mutate.js";
import { accountBalances, available, getGoalMetrics, globalFree, moneyGap, trailingAvg } from "../js/calc.js";
import { signedAmount } from "../js/txInfo.js";
import { monthKey, nextMonth, prevMonth, todayKey } from "../js/util.js";

if (!globalThis.window || !globalThis.window.addEventListener) {
  globalThis.window = new Proxy(globalThis, {
    get(target, prop) {
      if (prop === "addEventListener" || prop === "removeEventListener") return () => {};
      return target[prop];
    },
  });
}
if (!globalThis.document) {
  globalThis.document = { documentElement: { style: { setProperty() {} } }, addEventListener() {}, readyState: "complete", body: {}, createElement: () => ({ style: {}, append() {}, addEventListener() {} }) };
}
const mem = new Map();
if (!globalThis.localStorage) {
  globalThis.localStorage = {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v)),
    removeItem: (k) => mem.delete(k),
  };
}
if (!globalThis.indexedDB) {
  globalThis.indexedDB = { open: () => ({ result: null, addEventListener() {}, set onerror(fn) {}, set onsuccess(fn) {}, set onupgradeneeded(fn) {} }) };
}

const { filterTxRows, netOfRows, searchSuggestions } = await import("../js/views/transactions.js").then(() => import("../js/views/transactions/filters.js"));
const { splitQuestion } = await import("../js/views/transactions/bulk.js");
const { accountSources } = await import("../js/views/accounts/balance.js");
const { payingAccount } = await import("../js/views/transactions/import.js");
const { budgetHistoryData } = await import("../js/views/budget/history.js");

const mk = monthKey(), next = nextMonth(mk), later = nextMonth(next);
const start = (accountId, amount, card) => ({ id: `s-${accountId}`, date: `${mk}-01`, payee: "Starting Balance", subtype: "starting_balance", type: card ? "expense" : "income", accountId, categoryId: null, amount, reconciled: true });
const budget = (more = {}) => ({
  id: "b", accounts: [{ id: "chk", name: "Checking" }], creditCards: [{ id: "visa", name: "Visa" }], incomeFromLedger: true, inflowAdjust: {},
  categoryGroups: [{ id: "g", name: "Bills" }],
  categories: [{ id: "electric", name: "Electric", groupId: "g", rollover: "rollover" }, { id: "gas", name: "Gas", groupId: "g", rollover: "rollover" }, { id: "pay", name: "Visa Payment", groupId: "g", creditCardId: "visa" }],
  monthlyBudgets: {}, categoryNotes: {}, payees: [], moneyMoveLog: [],
  transactions: [start("chk", 3000), start("visa", 0, true)], ...more,
});

test("B5: money moved from a card to the bank is there to assign, and the card owes it", () => {
  const before = budget();
  const after = addTransaction(before, { type: "transfer", accountId: "visa", transferAccountId: "chk", amount: 200, date: todayKey(), payee: "Transfer" }).budget;
  assert.equal(accountBalances(after).chk, 3200);
  assert.equal(accountBalances(after).visa, 200);
  assert.equal(globalFree(after, mk) - globalFree(before, mk), 200);
  assert.equal(moneyGap(after, mk), moneyGap(before, mk));
});

test("B7: archiving brings back what later months hold too", () => {
  const b = budget({ monthlyBudgets: { [mk]: { electric: 160 }, [next]: { electric: 160 }, [later]: { electric: 160, gas: 40 } } });
  assert.equal(archiveFrees(b, "electric"), 480);
  const after = archiveCategory(b, "electric");
  assert.equal(globalFree(after, mk), globalFree(b, mk) + 480);
  for (const m of [mk, next, later]) assert.equal(available(after, "electric", m), 0);
  assert.equal(after.monthlyBudgets[later].gas, 40);
});

test("B9: a bank account added below zero stays below zero", () => {
  const b = addAccount(budget(), { name: "Joint", type: "checking", balance: -40 });
  assert.equal(accountBalances(b)[b.accounts.at(-1).id], -40);
  assert.equal(globalFree(b, mk), 2960);
});

test("B14: a goal due by a month still counts that month", () => {
  const goal = { goal: { type: "date", target: 1200, targetDate: "2027-03" } };
  assert.equal(getGoalMetrics(goal, 0, 0, "2026-12").monthlyNeeded, 300);
  // What is set aside this month doesn't shrink this month's own ask.
  assert.equal(getGoalMetrics(goal, 240, 240, "2026-12").monthlyNeeded, 300);
  assert.equal(getGoalMetrics(goal, 900, 0, "2027-03").monthlyNeeded, 300);
  assert.equal(getGoalMetrics(goal, 1000, 100, "2027-03").monthlyNeeded, 300);
});

test("B21: one account's list counts transfers in its net; a mixed list doesn't", () => {
  const b = addTransaction(budget(), { type: "transfer", accountId: "chk", transferAccountId: "visa", amount: 500, date: todayKey(), payee: "Transfer" }).budget;
  const chk = b.transactions.filter((t) => t.accountId === "chk");
  assert.equal(netOfRows(b, chk, true), 2500);
  assert.equal(netOfRows(b, b.transactions.filter((t) => t.type === "transfer")), 0);
});

test("B26: a search without accents finds names with them", () => {
  const b = budget({ payees: [{ id: "p", name: "Café Río" }], transactions: [{ id: "t", type: "expense", amount: 9, accountId: "chk", payee: "Café Río", date: todayKey(), categoryId: "gas" }] });
  assert.equal(filterTxRows(b, { query: "cafe rio", showReconciled: true }).length, 1);
  assert.equal(filterTxRows(b, { query: "CAFÉ", showReconciled: true }).length, 1);
  assert.equal(searchSuggestions(b, "cafe").find((g) => g.group === "Payees").items[0].label, "Café Río");
});

test("B29: transfers can be filtered on their own", () => {
  const b = addTransaction(budget(), { type: "transfer", accountId: "chk", transferAccountId: "visa", amount: 500, date: todayKey(), payee: "Transfer" }).budget;
  assert.equal(filterTxRows(b, { filters: { type: "transfer" }, showReconciled: true }).length, 2);
});

test("B33: zero has no sign", () => {
  const b = budget();
  assert.equal(signedAmount(b, b.transactions[1]), "$0.00");
});

test("B16: only this month says what is left, after money assigned to later months", () => {
  const b = budget({ monthlyBudgets: { [mk]: { gas: 100 }, [next]: { gas: 500 } } });
  const rows = budgetHistoryData(b);
  assert.deepEqual(rows.map((r) => r.free), [2400, null]);
});

test("B23: average spend is over the last 3 months, but none from before the budget began", () => {
  const ago = [prevMonth(mk)]; while (ago.length < 4) ago.push(prevMonth(ago.at(-1)));
  const gas = (id, m, amount) => ({ id, type: "expense", amount, accountId: "chk", payee: "Shell", date: `${m}-05`, categoryId: "gas", categoryConfirmed: true });
  const old = budget({ transactions: [gas("a", ago[2], 40), gas("b", ago[3], 90)] });
  assert.deepEqual(trailingAvg(old, "gas", mk), { avg: 40 / 3, monthsUsed: 3 });
  assert.deepEqual(trailingAvg(budget({ transactions: [gas("a", ago[1], 40)] }), "gas", mk), { avg: 20, monthsUsed: 2 });
  assert.equal(trailingAvg(old, "electric", mk), null);
});

test("B12: replacing a split is asked about first, and only then", () => {
  const tx = (id, more) => ({ id, type: "expense", amount: 90, accountId: "chk", payee: id, date: todayKey(), categoryId: "gas", ...more });
  const split = { categoryId: null, splits: [{ categoryId: "electric", amount: 50 }, { categoryId: "gas", amount: 40 }] };
  const b = budget({ transactions: [tx("Walmart", split), tx("Chipotle")] });
  const q = splitQuestion(b, ["Walmart", "Chipotle"]);
  assert.equal(q.title, "1 of the 2 is split");
  assert.deepEqual(q.lines, ["Walmart is split between Electric and Gas."]);
  assert.deepEqual([q.rest, q.only, q.replace], [["Chipotle"], "Change only the other one", "Replace the split too"]);
  assert.equal(splitQuestion(b, ["Walmart"]).title, "It's split");
  assert.equal(splitQuestion(b, ["Chipotle"]), null);
});

test("B18: closing an account can use every category with money, and leaves Ready to Assign alone", () => {
  const ago = prevMonth(mk);
  const b = budget({ accounts: [{ id: "chk", name: "Checking" }, { id: "sav", name: "Savings" }], transactions: [{ ...start("chk", 3000), date: `${ago}-01` }, { ...start("sav", 2000), date: `${ago}-01` }],
    monthlyBudgets: { [ago]: { gas: 1500 }, [mk]: { electric: 200 }, [next]: { electric: 50 } } });
  const list = accountSources(b);
  assert.deepEqual(list.map((x) => [x.label, x.month, x.max]), [["Ready to Assign", null, 3250], ["Electric", null, 200], ["Gas", null, 1500], ["Electric", next, 50]]);
  const pick = (label, amount) => ({ key: list.find((x) => x.label === label).key, amount });
  const r = closeAccountBalance(b, { accountId: "sav", action: "archive", selections: [pick("Gas", 1500), pick("Ready to Assign", 500)], absBalance: 2000 });
  assert.ok(r.covered);
  assert.equal(available(r.budget, "gas", mk), 0);
  assert.equal(globalFree(r.budget, mk), 2750);
  // More than a category holds is never taken.
  const over = closeAccountBalance(b, { accountId: "sav", action: "archive", selections: [pick("Gas", 1900)], absBalance: 2000 });
  assert.equal(over.remaining, 500);
  assert.equal(globalFree(over.budget, mk), 3250);
});

test("B28: Pay starts from the account that last paid the card", () => {
  const b = addTransaction(budget({ accounts: [{ id: "chk", name: "Checking" }, { id: "sav", name: "Savings" }] }), { type: "transfer", accountId: "sav", transferAccountId: "visa", amount: 20, date: todayKey(), payee: "Transfer" }).budget;
  assert.equal(payingAccount(b, "visa"), "sav");
});
