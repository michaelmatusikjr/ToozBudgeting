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

const { missingText, defaultAccountId, withAvailable } = await import("../js/views/transactions/fields.js");

const budget = {
  accounts: [{ id: "chk", name: "Checking" }, { id: "old", name: "Old", archived: true }],
  creditCards: [{ id: "visa", name: "Visa" }],
  categories: [{ id: "food", name: "Food", groupId: "g" }],
  categoryGroups: [{ id: "g", name: "Everyday" }],
  transactions: [{ id: "1", accountId: "visa" }, { id: "2", accountId: "old" }],
};

test("new transaction starts on the account used most recently and most often", () => {
  assert.equal(defaultAccountId(budget), "visa");
  const many = { ...budget, transactions: [{ id: "1", accountId: "visa" }, { id: "2", accountId: "chk" }, { id: "3", accountId: "chk" }, { id: "4", accountId: "visa" }, { id: "5", accountId: "chk" }, { id: "6", accountId: "visa" }] };
  assert.equal(defaultAccountId(many), "visa", "a tie goes to the newer transaction's account");
  assert.equal(defaultAccountId({ ...many, transactions: [...many.transactions, { id: "7", accountId: "chk" }] }), "chk");
  assert.equal(defaultAccountId({ accounts: [{ id: "a" }] }), "a");
  assert.equal(defaultAccountId({ accounts: [{ id: "a" }, { id: "b" }] }), "");
});

test("one line says what still stops Save", () => {
  assert.equal(missingText({ amount: 0, accountId: "", payee: "" }, budget), "To save, add an amount, an account and a payee.");
  assert.equal(missingText({ amount: 5, accountId: "chk", payee: "" }, budget), "To save, add a payee.");
  assert.equal(missingText({ amount: 5, accountId: "chk", isTransfer: true }, budget), "To save, add the account it went to.");
  assert.equal(missingText({ amount: 5, accountId: "chk", payee: "Shop" }, budget), "");
});

test("category choices show each category's Available", () => {
  const out = withAvailable([{ value: "", label: "No category" }, { value: "food", label: "Food" }], { food: -4 });
  assert.equal(out[0].note, undefined);
  assert.equal(out[1].note, "−$4.00");
  assert.equal(out[1].noteClass, "neg");
});

test("filters that are on show as chips", async () => {
  const { filterSummary, blankTxFilters, UNCONFIRMED_FILTER } = await import("../js/views/transactions/filters.js");
  assert.deepEqual(filterSummary(budget, blankTxFilters()), []);
  const on = filterSummary(budget, { ...blankTxFilters(), accountId: "chk", payee: "Shop", categoryId: UNCONFIRMED_FILTER, amountVal: "20", amountGT: true });
  assert.deepEqual(on.map((c) => c.label), ["Checking", "Needs a category", "Payee: Shop", "More than $20.00"]);
});
