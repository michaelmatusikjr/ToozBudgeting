import { test } from "node:test";
import assert from "node:assert/strict";

globalThis.window ||= new Proxy(globalThis, { get: (t, p) => (/EventListener$/.test(String(p)) ? () => {} : t[p]) });
globalThis.document ||= { documentElement: { style: { setProperty() {} } }, addEventListener() {}, readyState: "complete", body: {}, createElement: () => ({ style: {}, append() {}, addEventListener() {} }) };
globalThis.localStorage ||= { getItem: () => null, setItem() {}, removeItem() {} };
const { yearView, yearsOf, yearCsv, monthSpan } = await import("../js/year.js");
const { parseCSV } = await import("../js/csv.js");

let n = 0;
const tx = (date, amount, categoryId = "food", more = {}) => ({ id: `t${++n}`, type: "expense", accountId: "chk", payee: "P", amount, date, categoryId, ...more });
const pay = (date, amount) => tx(date, amount, null, { type: "income" });
const budget = (transactions) => ({ id: "b", accounts: [{ id: "chk", balance: 0 }], creditCards: [{ id: "visa", balance: 0 }], incomeFromLedger: true, monthlyBudgets: {}, transactions,
  categories: [{ id: "food", name: "Food" }, { id: "car", name: "Car, fuel" }, { id: "old", name: "=Old", archived: true }, { id: "pay", name: "Visa Payment", creditCardId: "visa" }] });

test("totals by month and category; card purchases count when made, payments, transfers and starting money don't", () => {
  const v = yearView(budget([
    pay("2026-08-01", 1000), tx("2026-08-01", 500, null, { type: "income", subtype: "starting_balance" }),
    tx("2026-08-05", 100), tx("2026-09-05", 60, "food", { accountId: "visa" }), tx("2026-09-06", -10),
    tx("2026-09-07", 60, "pay", { type: "payment" }), tx("2026-09-08", -200, null, { type: "transfer" }),
    tx("2026-10-02", 90, null, { splits: [{ categoryId: "food", amount: 30 }, { categoryId: "car", amount: 60 }] }),
    tx("2026-10-03", 5, "gone"), tx("2026-08-09", 12, "old"),
  ]), "2026", "2026-10-15");
  assert.deepEqual([v.income, v.spent, v.kept], [1000, 257, 743]);
  assert.deepEqual(v.cats.map((c) => [c.name, c.total]), [["Food", 180], ["Car, fuel", 60], ["=Old", 12], ["No category", 5]]);
  assert.equal(v.cats.reduce((s, c) => s + c.total, 0), v.spent);
  // August and September are over; October isn't.
  assert.deepEqual(v.avgMonths, ["2026-08", "2026-09"]);
  assert.equal(monthSpan(v.avgMonths), "August to September");
  assert.equal(v.cats[0].avg, 75);
  assert.equal(v.cats[1].avg, 0);
  assert.equal(v.cats[2].archived, true);
});

test("no average until a month is over, and spending more than came in shows", () => {
  const v = yearView(budget([pay("2027-01-01", 10), tx("2027-01-02", 30)]), "2027", "2027-01-05");
  assert.equal(v.cats[0].avg, null);
  assert.equal(v.kept, -20);
});

test("last year is compared up to the same day, and only when it has every month", () => {
  const all = [tx("2025-01-10", 100), tx("2025-03-10", 40), tx("2025-03-20", 500), tx("2026-01-10", 120), tx("2026-03-10", 50), tx("2026-02-01", 9, "car")];
  const v = yearView(budget(all), "2026", "2026-03-15");
  assert.deepEqual(v.cats.map((c) => [c.id, c.more]), [["food", 30], ["car", 9]]);
  assert.equal(yearView(budget(all.slice(1)), "2026", "2026-03-15").compared, false);
  // A year that's over is compared whole.
  assert.equal(yearView(budget([...all, tx("2024-01-01", 1)]), "2025", "2026-03-15").cats[0].more, 639);
  assert.deepEqual(yearsOf(budget(all), "2026-03-15"), ["2025", "2026"]);
  assert.deepEqual(yearsOf(budget([]), "2026-03-15"), []);
});

test("the spreadsheet has every category by month, and a name can't become a formula", () => {
  const rows = parseCSV(yearCsv(yearView(budget([pay("2026-01-01", 500), tx("2026-01-02", 1234.5, "car"), tx("2026-02-02", 3, "old")]), "2026", "2026-02-10")));
  assert.deepEqual(rows[0], ["Category", "January 2026", "February 2026", "2026 total", "Average a month (Jan)"]);
  assert.deepEqual(rows[3], ["Car, fuel", "1234.5", "0", "1234.5", "1234.5"]);
  assert.equal(rows[4][0], "'=Old");
  assert.equal(new Set(rows.map((r) => r.length)).size, 1);
});
