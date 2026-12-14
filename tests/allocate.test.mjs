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

const { allocationPlan } = await import("../js/views/budget/allocate.js");

const goals = [{ id: "rent", need: 300 }, { id: "net", need: 50 }, { id: "vac", need: 30 }];
const rta = [{ id: null, amount: 199 }];
const all = { pickT: new Set(["rent", "net", "vac"]), pickS: new Set(["__rta__"]) };

test("fills goals from the top", () => {
  const p = allocationPlan(goals, rta, all);
  assert.deepEqual(p.funded, { rent: 199 });
});

test("lowering a goal sends the rest to the next goal that still needs money", () => {
  const p = allocationPlan(goals, rta, { ...all, cap: new Map([["rent", 120]]) });
  assert.deepEqual(p.funded, { rent: 120, net: 50, vac: 29 });
  assert.equal(p.moves.reduce((n, m) => n + m.amount, 0), 199);
});

test("never moves more than the sources give after what they keep", () => {
  const p = allocationPlan(goals, [{ id: null, amount: 600 }], { ...all, keep: new Map([["__rta__", 401]]) });
  assert.equal(p.moves.reduce((n, m) => n + m.amount, 0), 199);
});
