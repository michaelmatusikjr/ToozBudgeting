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

const { selectionTools } = await import("../js/views/transactions/selbar.js");

const tx = (over) => ({ id: "t", type: "expense", accountId: "chk", categoryId: "food", amount: 10, date: "2026-12-13", ...over });

test("one picked transaction gets Edit, and the toolbar ends with Delete", () => {
  const budget = { transactions: [tx({ id: "a" }), tx({ id: "b" })] };
  assert.deepEqual(selectionTools(budget, new Set(["a"])), ["edit", "category", "account", "clear", "delete"]);
  assert.deepEqual(selectionTools(budget, new Set(["a", "b"])), ["category", "account", "clear", "delete"]);
});

test("a suggested category adds Confirm, and all-cleared rows offer Unclear", () => {
  const budget = { transactions: [tx({ id: "a", categoryConfirmed: false, cleared: true }), tx({ id: "b", cleared: true })] };
  assert.deepEqual(selectionTools(budget, new Set(["a", "b"])), ["confirm", "category", "account", "unclear", "delete"]);
  assert.ok(selectionTools(budget, new Set(["a"])).length <= 6);
});
