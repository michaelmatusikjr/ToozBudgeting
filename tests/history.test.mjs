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

const { historyView } = await import("../js/views/budget.js?v=1120");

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
