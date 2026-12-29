import { test } from "node:test";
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

const { prepareImportRows } = await import("../js/views/transactions.js");
const { guessColumnMapping } = await import("../js/csv.js");

const headers = ["Date", "Description", "Amount"];
const mapping = { dateCol: "Date", payeeCol: "Description", amountCol: "Amount", amountMode: "single", signConvention: "neg-expense", debitCol: "", creditCol: "" };
const rows = [
  headers,
  ["2026-11-01", "Kroger", "-12.34"],
  ["2026-11-02", "Payroll", "1000"],
  ["2026-11-03", "Target", "-20"],
  ["2026-11-04", "Costco", "-40"],
  ["2026-11-05", "Walmart", "-8"],
  ["2026-11-06", "Shell", "-30"],
  ["2026-11-07", "Netflix", "-15"],
  ["2026-11-08", "Spotify", "-10"],
  ["2026-11-09", "Amazon", "-22"],
  ["2026-11-10", "Uber", "-9"],
  ["2026-11-11", "Lyft", "-7"],
  ["2026-11-12", "Starbucks", "-6"],
  ["2026-11-13", "Chipotle", "-14"],
];

test("every CSV row is reviewable, not just the first 12", () => {
  const parsed = prepareImportRows(rows, headers, mapping, [], "a1");
  assert.equal(parsed.length, 13);
  assert.equal(parsed[12].payee, "Chipotle");
});

test("an existing transaction is flagged as a duplicate and pre-skipped", () => {
  const existing = [{ id: "k", type: "expense", accountId: "a1", date: "2026-11-01", amount: 12.34, originalPayee: "Kroger", payee: "Kroger" }];
  const parsed = prepareImportRows(rows, headers, mapping, existing, "a1");
  const kroger = parsed.find((p) => p.payee === "Kroger");
  assert.equal(kroger.duplicate, true);
  assert.equal(kroger.skip, true);
  const target = parsed.find((p) => p.payee === "Target");
  assert.equal(target.duplicate, false);
  assert.equal(target.skip, false);
});

test("a saved column mapping still matches the file headers next time", () => {
  const guessed = guessColumnMapping(headers);
  const saved = { dateCol: "Date", payeeCol: "Description", amountCol: "Amount", amountMode: "single", signConvention: "neg-expense" };
  const needed = [saved.dateCol, saved.payeeCol, saved.amountCol];
  assert.ok(needed.every((col) => headers.includes(col)));
  assert.equal(guessed.dateCol, "Date");
  assert.equal(guessed.payeeCol, "Description");
  assert.equal(guessed.amountCol, "Amount");
});

const { reviewRows, importRows, rowAmount } = await import("../js/views/transactions/import.js");
const { addAccount, addCategory, addCreditCard, addTransaction, freshBudgetShell, normalizeBudget } = await import("../js/mutate.js");
const { accountBalances, inflowsOf, readyToAssign } = await import("../js/calc.js");
const { duplicatePairs } = await import("../js/payees.js");
const { monthKey, makePayFrom, RTA, toTitleCase, plain } = await import("../js/util.js");

const mk = monthKey();
const day = (d) => `${mk}-${String(d).padStart(2, "0")}`;
function fixture() {
  let b = normalizeBudget(freshBudgetShell("Test", "u1"));
  b = addAccount(b, { name: "Checking", type: "checking", balance: 1000 });
  b = addAccount(b, { name: "Savings", type: "savings", balance: 500 });
  b = addCreditCard(b, { name: "Visa", balance: 600 });
  b = { ...b, categoryGroups: [...b.categoryGroups, { id: "g1", name: "Everyday" }] };
  b = addCategory(b, { name: "Clothing", groupId: "g1" }).budget;
  b = { ...b, transactions: b.transactions.map((t) => ({ ...t, date: day(1) })) };
  return { b, chk: b.accounts[0].id, sav: b.accounts[1].id, visa: b.creditCards[0].id, clothing: b.categories.find((c) => c.name === "Clothing").id };
}
const review = (b, accountId, list) => {
  const st = { accountId, headers, rows: [headers, ...list], ...mapping };
  return Object.assign(st, { parsedTxs: reviewRows(b, st) });
};
const run = (b, st) => { let out = b; const said = importRows({ updateBudget: (fn) => { out = fn(out); } }, b, st); return { out, said }; };
const rta = (b) => readyToAssign(b, mk, b.monthlyBudgets, inflowsOf(b));

test("B4: money in on a card's file is a payment or a return, never income", () => {
  const f = fixture();
  const b = addTransaction(f.b, { date: day(1), payee: "Target", amount: 40, accountId: f.visa, categoryId: f.clothing }).budget;
  const st = review(b, f.visa, [[day(5), "PAYMENT THANK YOU", "500"], [day(6), "Target", "15"], [day(6), "Odd Shop", "9"]]);
  assert.deepEqual(st.parsedTxs.map((p) => p.categoryId), [makePayFrom(f.chk), f.clothing, ""]);
  const { out } = run(b, st);
  assert.equal(rta(out), rta(b));
  assert.deepEqual(accountBalances(out), { [f.chk]: 500, [f.sav]: 500, [f.visa]: 640 - 500 - 15 - 9 });
  const back = out.transactions.find((t) => t.payee === "Target" && t.amount < 0);
  assert.deepEqual([back.type, back.categoryId], ["expense", f.clothing]);
  assert.equal(out.transactions.find((t) => t.type === "payment" && t.accountId === f.chk).cleared, false);
});

test("B4: a payment already entered is found under another name, once", () => {
  const f = fixture();
  const b = addTransaction(f.b, { date: day(4), amount: 500, accountId: f.sav, categoryId: f.b.categories.find((c) => c.creditCardId).id, type: "expense" }).budget;
  const st = review(b, f.visa, [[day(5), "PAYMENT THANK YOU", "500"], [day(6), "PAYMENT THANK YOU", "500"]]);
  assert.deepEqual(st.parsedTxs.map((p) => p.skip), [true, false]);
  assert.equal(st.parsedTxs[1].categoryId, makePayFrom(f.sav)); // the account that paid it last time
});

test("B10: two equal purchases in a file are both added, and one already here answers for only one", () => {
  const f = fixture();
  const list = [[day(3), "Car Wash", "-12"], [day(3), "Car Wash", "-12"]];
  const first = run(f.b, review(f.b, f.chk, list));
  assert.equal(accountBalances(first.out)[f.chk], 976);
  assert.equal(first.said, "Imported 2");
  assert.equal(duplicatePairs(first.out).length, 0);
  const b = addTransaction(f.b, { date: day(3), payee: "Car Wash", amount: 12, accountId: f.chk }).budget;
  const st = review(b, f.chk, list);
  assert.deepEqual(st.parsedTxs.map((p) => p.duplicate), [true, false]);
  assert.equal(accountBalances(run(b, st).out)[f.chk], 976);
});

test("B10: a likely repeat under another name is marked, not skipped", () => {
  const f = fixture();
  const b = addTransaction(f.b, { date: day(3), payee: "Kroger", amount: 30, accountId: f.chk }).budget;
  const [p] = review(b, f.chk, [[day(4), "KROGER #512 MCKINNEY", "-30"]]).parsedTxs;
  assert.match(p.maybe, /^Kroger, /);
  assert.equal(p.skip, false);
});

test("B20: money in shows a plus and spending a minus; pay on a bank file is still income", () => {
  const f = fixture();
  const st = review(f.b, f.chk, [[day(1), "Payroll", "1000"], [day(2), "Kroger", "-12.34"]]);
  assert.deepEqual(st.parsedTxs.map(rowAmount), ["+$1,000.00", "−$12.34"]);
  assert.equal(st.parsedTxs[0].categoryId, RTA);
  assert.equal(rta(run(f.b, st).out), rta(f.b) + 1000);
});

test("B15: a return is never a repeat, and typed entries at two stores aren't either", () => {
  const f = fixture();
  const add = (b, payee, extra = {}) => addTransaction(b, { date: day(3), payee, amount: 25, accountId: f.chk, ...extra }).budget;
  const one = add(f.b, "Target");
  assert.equal(add(one, "Target").pendingDuplicates.length, 1);
  assert.equal(add(one, "Target", { isRefund: true }).pendingDuplicates.length, 0);
  assert.equal(add(one, "Kroger").pendingDuplicates.length, 0);
  assert.equal(add(one, "Kroger", { fromFile: true }).pendingDuplicates.length, 1);
  assert.equal(add({ ...one, transactions: one.transactions.map((t) => ({ ...t, bankId: "x" })) }, "Kroger").pendingDuplicates.length, 1);
  // Pairs saved before this rule are asked about only if they still fit it.
  const back = add(one, "Target", { isRefund: true });
  const [a, c] = back.transactions.slice(-2);
  assert.equal(duplicatePairs({ ...back, pendingDuplicates: [{ newTxId: c.id, existingTxId: a.id }] }).length, 0);
});

test("B26: letters after an accent keep their case, and a search ignores accents", () => {
  assert.equal(toTitleCase("Café Río"), "Café Río");
  assert.equal(toTitleCase("éclair o'brien newk's"), "Éclair O'Brien Newk's");
  assert.equal(plain("Café RÍO"), "cafe rio");
});
