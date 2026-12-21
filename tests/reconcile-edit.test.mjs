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

const { gapAmount, nextTicks, startsTicked } = await import("../js/views/accounts/reconcile.js");
const { txBalanceEffect } = await import("../js/calc.js");

test("the Add amount closes the gap on a bank account", () => {
  // The bank shows $12.34 more than the app: money came in, so the new line is a refund (negative expense).
  const amt = gapAmount(12.34, false);
  assert.equal(amt, -12.34);
  assert.equal(txBalanceEffect({ type: "expense", amount: amt }, false), 12.34);
  // The bank shows less: a charge.
  assert.equal(gapAmount(-5, false), 5);
  assert.equal(txBalanceEffect({ type: "expense", amount: 5 }, false), -5);
});

test("the Add amount closes the gap on a credit card", () => {
  // The statement owes $20 more than the app: a charge.
  assert.equal(gapAmount(20, true), 20);
  assert.equal(txBalanceEffect({ type: "expense", amount: 20 }, true), 20);
  assert.equal(gapAmount(-3.5, true), -3.5);
});

test("no gap leaves the amount empty and rounds to the cent", () => {
  assert.equal(gapAmount(0.001, false), 0);
  assert.equal(gapAmount(0.1 + 0.2, true), 0.3);
});

test("ticks survive an edit; new rows start ticked; deleted rows drop out", () => {
  const ticks = nextTicks(new Set(["a", "c"]), ["a", "b", "c"], ["a", "b", "d"]);
  assert.deepEqual([...ticks].sort(), ["a", "d"]);
});

test("pending and uncleared transactions start unticked", () => {
  assert.equal(startsTicked({ cleared: true }), true);
  assert.equal(startsTicked({ cleared: false }), false);
  assert.equal(startsTicked({ cleared: true, bankPending: true }), false);
  assert.deepEqual([...nextTicks(new Set(), ["a"], ["a", "p", "c"], (id) => id === "c")], ["c"]);
});
