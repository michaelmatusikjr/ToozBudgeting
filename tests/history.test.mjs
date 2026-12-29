import test from "node:test";
import assert from "node:assert/strict";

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

const { historyView } = await import("../js/views/budget.js");

const months = [];
for (let y = 2023; y <= 2026; y++) for (let m = 1; m <= 12; m++) months.push(`${y}-${String(m).padStart(2, "0")}`);
const series = months.map((month, i) => ({ month, label: month, income: 100, budgeted: 80, spent: 50, trulyFree: i }));

test("range tabs keep the last N months up to today, plus planned future months", () => {
  assert.equal(historyView(series, { range: "6", today: "2026-06" }).length, 6 + 6);
  assert.equal(historyView(series, { range: "6", today: "2026-06" })[0].month, "2026-01");
  assert.equal(historyView(series, { range: "12", today: "2026-12" }).length, 12);
  assert.equal(historyView(series, { range: "all", today: "2026-12" }).length, 48);
});

test("by year adds up income and spending, and Truly Free is the year's last month", () => {
  const years = historyView(series, { range: "all", by: "year", today: "2026-12" });
  assert.deepEqual(years.map((y) => y.label), ["2023", "2024", "2025", "2026"]);
  assert.equal(years[0].income, 1200);
  assert.equal(years[0].spent, 600);
  assert.equal(years[0].trulyFree, 11);
  assert.equal(years[3].trulyFree, 47);
});

test("month labels are short, with the year on January and on the first bar", () => {
  const rows = historyView(series, { range: "6", today: "2026-02" });
  assert.equal(rows[0].label, "Sep ’25");
  assert.equal(rows[1].label, "Oct");
  assert.equal(rows[4].label, "Jan ’26");
});

test("history leaves starting balances out of Income and Spent", async () => {
  const { budgetHistoryData } = await import("../js/views/budget.js");
  const budget = {
    accounts: [{ id: "a1", name: "Checking" }], creditCards: [{ id: "v1", name: "Visa" }],
    categoryGroups: [{ id: "g", name: "G" }], categories: [{ id: "c1", groupId: "g", name: "Food" }],
    monthlyBudgets: {},
    transactions: [
      { id: "s1", date: "2026-12-01", type: "income", subtype: "starting_balance", accountId: "a1", amount: 125 },
      { id: "s2", date: "2026-12-01", type: "expense", subtype: "starting_balance", accountId: "v1", amount: 80, categoryId: null },
      { id: "t1", date: "2026-12-05", type: "expense", accountId: "a1", amount: 62.45, categoryId: "c1" },
    ],
  };
  const dec = budgetHistoryData(budget, "2026-12").find((r) => r.month === "2026-12");
  assert.equal(dec.spent, 62.45);
  assert.equal(dec.income, 0);
  assert.equal(dec.starting, 125);
});

test("category history adds up assigned, spent and available for the chosen categories", async () => {
  const { categoryHistoryData } = await import("../js/views/budget/cathistory.js");
  const budget = {
    accounts: [{ id: "a1", name: "Checking" }], creditCards: [],
    categoryGroups: [{ id: "g", name: "G" }],
    categories: [{ id: "c1", groupId: "g", name: "Food" }, { id: "c2", groupId: "g", name: "Gas" }, { id: "c3", groupId: "g", name: "Fun" }],
    monthlyBudgets: { "2026-11": { c1: 100, c2: 50, c3: 999 }, "2026-12": { c1: 100 } },
    transactions: [
      { id: "i1", date: "2026-11-01", type: "income", accountId: "a1", amount: 1000, categoryId: "__rta__" },
      { id: "t1", date: "2026-11-05", type: "expense", accountId: "a1", amount: 60, categoryId: "c1" },
      { id: "t2", date: "2026-12-05", type: "expense", accountId: "a1", amount: 30, categoryId: "c2" },
    ],
  };
  const rows = categoryHistoryData(budget, ["c1", "c2"], "2026-12");
  assert.deepEqual(rows.map((r) => r.month), ["2026-11", "2026-12"]);
  assert.deepEqual(rows[0], { month: "2026-11", label: rows[0].label, assigned: 150, spent: 60, available: 90 });
  assert.equal(rows[1].assigned, 100);
  assert.equal(rows[1].spent, 30);
  assert.equal(rows[1].available, 160);
  const years = historyView(rows, { range: "all", by: "year", today: "2026-12", sum: ["assigned", "spent"], last: "available" });
  assert.equal(years[0].assigned, 250);
  assert.equal(years[0].available, 160);
});

test("a month's categories add up to what it says was spent", async () => {
  const { budgetHistoryData } = await import("../js/views/budget.js");
  const { spentByCategory } = await import("../js/views/budget/history.js");
  const d = "2026-12-05";
  const b = {
    accounts: [{ id: "chk" }], creditCards: [{ id: "visa" }], monthlyBudgets: { "2026-12": { food: 500, pay: 0 } },
    categoryGroups: [{ id: "g" }], categories: [{ id: "food", groupId: "g" }, { id: "home", groupId: "g" }, { id: "old", groupId: "g", archived: true }, { id: "pay", groupId: "g", creditCardId: "visa" }],
    transactions: [
      { id: "i", type: "income", accountId: "chk", amount: 1000, date: "2026-12-01" },
      { id: "1", type: "expense", accountId: "visa", categoryId: "food", amount: 100, date: d },
      { id: "2", type: "expense", accountId: "chk", splits: [{ categoryId: "food", amount: 20 }, { categoryId: "home", amount: 30.5 }], amount: 50.5, date: d },
      { id: "3", type: "expense", accountId: "visa", categoryId: "food", amount: -15, date: d },
      { id: "4", type: "expense", accountId: "chk", amount: 7.25, date: d },
      { id: "5", type: "expense", accountId: "chk", categoryId: "gone", amount: 1, date: d },
      { id: "6", type: "expense", accountId: "chk", categoryId: "old", amount: 9, date: d },
      { id: "7", type: "expense", accountId: "chk", categoryId: "__rta__", amount: 400, date: d },
      { id: "8", type: "payment", accountId: "chk", categoryId: "pay", amount: 60, date: d, paymentLinkId: "9", paymentLinkStatus: "linked" },
      { id: "9", type: "payment", accountId: "visa", paymentFromAccountId: "chk", amount: 60, date: d, paymentLinkId: "8", paymentLinkStatus: "linked" },
      { id: "10", type: "expense", accountId: "chk", categoryId: "food", amount: 3, date: "2026-11-30" },
    ],
  };
  const list = spentByCategory(b, "2026-12");
  assert.deepEqual(list, [["food", 105], ["home", 30.5], ["old", 9], ["", 8.25]]);
  assert.equal(list.reduce((n, [, v]) => n + v, 0), budgetHistoryData(b, "2026-12").find((r) => r.month === "2026-12").spent);
});
