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

const { isSuggestedCategory } = await import("../js/views/transactions/fix.js");
const { needsAttention } = await import("../js/views/transactions/filters.js");
const { confirmCategories } = await import("../js/mutate.js");

const tx = (over) => ({ id: "t", type: "expense", accountId: "chk", categoryId: "food", categoryConfirmed: false, amount: 10, date: "2026-12-13", ...over });

test("only an unconfirmed guess on a plain expense counts as a suggestion", () => {
  assert.equal(isSuggestedCategory(tx()), true);
  assert.equal(isSuggestedCategory(tx({ categoryConfirmed: true })), false);
  assert.equal(isSuggestedCategory(tx({ categoryId: null })), false);
  assert.equal(isSuggestedCategory(tx({ splits: [{ categoryId: "food", amount: 10 }] })), false);
  assert.equal(isSuggestedCategory(tx({ type: "transfer" })), false);
});

test("keeping suggestions clears them from Fix transactions and leaves the rest", () => {
  const budget = { transactions: [tx({ id: "a" }), tx({ id: "b" }), tx({ id: "c", categoryId: null })] };
  const next = confirmCategories(budget, ["a", "b"]);
  assert.deepEqual(next.transactions.filter(needsAttention).map((t) => t.id), ["c"]);
  assert.equal(next.transactions.find((t) => t.id === "a").categoryId, "food");
});
