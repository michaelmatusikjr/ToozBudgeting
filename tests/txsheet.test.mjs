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

test("a new entry moves to the account used most for its payee", async () => {
  const { payeeAccount, accountForPayee } = await import("../js/views/transactions/fields.js");
  const buy = (accountId, payee, date, more) => ({ type: "expense", amount: 5, accountId, payee, date, ...more });
  const b = { ...budget, payees: [{ name: "WM SUPERCENTER", canonicalName: "Walmart" }], categories: [...budget.categories, { id: "pay", name: "Visa", creditCardId: "visa", groupId: "g" }], transactions: [
    buy("visa", "Walmart", "2025-01-01"), buy("visa", "WM SUPERCENTER", "2025-01-03"), buy("chk", "Walmart", "2026-12-20"),
    ...["09", "10", "11"].map((d) => buy("old", "Walmart", `2026-12-${d}`)),
    buy("chk", "Walmart", "2026-12-21", { amount: -5 }), buy("chk", "Walmart", "2026-12-22", { type: "payment" }),
    buy("visa", "Cafe", "2026-12-04"), buy("chk", "Cafe", "2026-12-05"),
  ] };
  assert.equal(payeeAccount(b, "Walmart"), "visa", "all history and merged names count; closed accounts, returns and payments don't");
  assert.equal(payeeAccount(b, "Cafe"), "", "a tie");
  assert.equal(accountForPayee(b, { accountId: "visa" }, "Cafe", "chk"), "chk", "a tie goes to the usual account");
  assert.equal(accountForPayee(b, { accountId: "chk" }, "wm supercenter ", "chk"), "chk", "names are matched as typed");
  assert.equal(accountForPayee(b, { accountId: "chk" }, "Walmart", "chk"), "visa");
  assert.equal(accountForPayee(b, { accountId: "visa" }, "New Store", "chk"), "chk", "a new store goes back to the usual one");
  assert.equal(accountForPayee(b, { accountId: "chk", categoryId: "pay" }, "Walmart", "chk"), "chk", "a card payment stays put");
});

test("a new transaction starts on the account used most in the last 30 days", () => {
  const today = "2026-12-29";
  const tx = (accountId, date, more) => ({ type: "expense", accountId, date, ...more });
  const at = (transactions) => defaultAccountId({ ...budget, transactions }, today);
  const before = ["01", "02", "03"].map((d) => tx("chk", `2026-10-${d}`));
  assert.equal(at([...before, tx("visa", "2026-12-01")]), "visa", "older ones don't count");
  assert.equal(at([...before, tx("visa", "2026-11-30"), tx("chk", "2026-11-29"), tx("chk", "2026-11-28")]), "visa", "30 days, today included");
  assert.equal(at([tx("visa", "2026-12-01"), ...["02", "03"].flatMap((d) => [tx("chk", `2026-12-${d}`, { type: "transfer" }), tx("chk", `2026-12-${d}`, { type: "payment" }), tx("chk", "2027-01-05"), tx("old", `2026-12-${d}`)])]), "visa", "transfers, payments, later dates and closed accounts don't count");
  assert.equal(at([...before, tx("visa", "2026-12-01"), tx("chk", "2026-12-02")]), "chk", "a tie: most in the last 100");
  assert.equal(at([...before, tx("visa", "2026-10-04")]), "chk", "nothing lately: most in the last 100");
});

test("a card payment larger than what the card owes says so", async () => {
  const { overpaidText } = await import("../js/views/transactions/fields.js");
  const b = { accounts: [{ id: "chk", balance: 0 }], creditCards: [{ id: "visa", balance: 450 }, { id: "amex", balance: -20 }], categories: [{ id: "pay", creditCardId: "visa" }, { id: "food" }], transactions: [] };
  const line = (form, existing, budget = b) => overpaidText({ accountId: "chk", ...form }, budget, existing);
  assert.equal(line({ amount: 4500, categoryId: "pay" }), "This is $4,050.00 more than you owe.");
  assert.equal(line({ amount: 450, categoryId: "pay" }), "");
  assert.equal(line({ amount: 500, isTransfer: true, transferAccountId: "visa" }), "This is $50.00 more than you owe.");
  assert.equal(line({ amount: 500, isTransfer: true, incoming: true, accountId: "visa", transferAccountId: "chk" }), "This is $50.00 more than you owe.", "seen from the card");
  assert.equal(line({ amount: 5, isTransfer: true, transferAccountId: "amex" }), "This is $5.00 more than you owe.", "a card with a credit owes nothing");
  assert.equal(line({ amount: 9000, categoryId: "food" }), "");
  assert.equal(line({ amount: 9000, isTransfer: true, accountId: "visa", transferAccountId: "chk" }), "", "money taken from a card");
  const paid = { ...b, transactions: [{ id: "p1", type: "payment", accountId: "chk", amount: 450, paymentLinkId: "p2", date: "2026-12-01" }, { id: "p2", type: "payment", accountId: "visa", amount: 450, paymentLinkId: "p1", date: "2026-12-01" }] };
  assert.equal(line({ amount: 450, categoryId: "pay" }, paid.transactions[0], paid), "", "an edited payment doesn't count against itself");
});

test("payee lists leave out money moved between accounts", async () => {
  const { payeeCounts } = await import("../js/payees.js");
  const tx = (payee, more) => ({ type: "expense", payee, accountId: "chk", ...more });
  const n = payeeCounts({ payees: [], transactions: [tx("Shop"), tx("Shop"), tx("Transfer Station"), tx("Transfer Co"), tx("Transfer"), tx("Transfer to Savings 1234"), tx("TRANSFER FROM CHK"), tx("Transfer : Savings"), tx("Move", { type: "transfer" }), tx("Visa payment", { type: "payment" }), tx("Shop", { transferAccountId: "sav" })] });
  assert.deepEqual([...n], [["Shop", 2], ["Transfer Station", 1], ["Transfer Co", 1]]);
});
