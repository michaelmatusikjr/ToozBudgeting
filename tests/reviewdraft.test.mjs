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

const { applyDraft, pruneDraft } = await import("../js/views/transactions/reviewdraft.js");

const tx = (id, over) => ({ id, type: "expense", accountId: "chk", categoryId: "food", categoryConfirmed: false, amount: 10, date: "2026-12-13", payee: "A", ...over });
const budget = { accounts: [{ id: "chk" }], creditCards: [], categories: [{ id: "food" }, { id: "gas" }], transactions: [tx("a"), tx("b"), tx("c", { categoryId: null, accountId: "" })] };
const get = (b, id) => b.transactions.find((t) => t.id === id);

test("saving keeps approved guesses, applies changes and leaves the rest alone", () => {
  const next = applyDraft(budget, { a: { categoryId: "food" }, c: { accountId: "chk", categoryId: "gas" } });
  assert.equal(get(next, "a").categoryConfirmed, true);
  assert.equal(get(next, "b").categoryConfirmed, false);
  assert.equal(get(next, "c").accountId, "chk");
  assert.equal(get(next, "c").categoryId, "gas");
  assert.equal(get(budget, "a").categoryConfirmed, false);
});

test("picks for settled or deleted transactions are dropped", () => {
  const draft = { a: { categoryId: "gas" }, gone: { categoryId: "gas" } };
  pruneDraft({ ...budget, transactions: [tx("a")] }, draft);
  assert.deepEqual(Object.keys(draft), ["a"]);
});
