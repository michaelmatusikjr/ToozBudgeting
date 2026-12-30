// The third review's flaws (docs/flaw-review-3.md).
import { test } from "node:test";
import assert from "node:assert/strict";

globalThis.window ||= new Proxy(globalThis, { get: (t, p) => (p === "addEventListener" || p === "removeEventListener" ? () => {} : t[p]) });
globalThis.document ||= { documentElement: { style: { setProperty() {} } }, addEventListener() {}, readyState: "complete", body: {}, createElement: () => ({ style: {}, append() {}, addEventListener() {} }) };
const mem = new Map();
globalThis.localStorage ||= { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
globalThis.indexedDB ||= { open: () => ({ result: null, addEventListener() {}, set onerror(fn) {}, set onsuccess(fn) {}, set onupgradeneeded(fn) {} }) };

const M = await import("../js/mutate.js");
const C = await import("../js/calc.js");
const B = await import("../js/bankmap.js");
const { ccPayCat, monthKey } = await import("../js/util.js");
const { oddDate } = await import("../js/ui/askdate.js");
const { mappingFor, reviewRows, repeatText, importRows } = await import("../js/views/transactions/import.js");
const { readBankFile, columnLabel } = await import("../js/csvtable.js");
const { urgentFirst } = await import("../js/guided/data.js");
const { joinRemote, stackEdit, loneHalves } = await import("../js/syncjoin.js");

const MK = monthKey(), DAY = `${MK}-01`;
const add = (b, form) => { const r = M.addTransaction(b, { date: DAY, payee: "X", ...form }); assert.ok(!r.error, r.error); return r.budget; };
function base() {
  let b = M.normalizeBudget(M.freshBudgetShell("Test", "u1"));
  b = M.addAccount(b, { name: "Checking", balance: 2000 });
  b = M.addAccount(b, { name: "Savings", balance: 500 });
  b = M.addCreditCard(b, { name: "Visa", balance: 0 });
  b = { ...b, categoryGroups: [...b.categoryGroups, { id: "g", name: "G" }], transactions: b.transactions.map((t) => ({ ...t, date: DAY })) };
  for (const name of ["Food", "Gas"]) b = M.addCategory(b, { name, groupId: "g" }).budget;
  return { b, chk: b.accounts[0].id, sav: b.accounts[1].id, visa: b.creditCards[0].id, cat: (n) => b.categories.find((c) => c.name === n).id };
}
const bal = (b, id) => C.accountBalances(b)[id] || 0;

test("C1: the bank's record of a payment made here joins it, pending first and then posted", () => {
  const { b: start, chk, visa, cat } = base();
  let b = B.setBankSettings(B.setBankLink(B.setBankLink(start, "p-chk", chk, { itemId: "i" }), "p-visa", visa, { itemId: "i" }), { cutover: "2020-01-01" });
  b = add(b, { accountId: visa, categoryId: cat("Food"), amount: 80 });
  b = add(b, { type: "transfer", accountId: chk, transferAccountId: visa, amount: 80, payee: "Transfer" });
  const row = (transaction_id, account_id, amount, more) => ({ transaction_id, account_id, amount, date: DAY, name: "VISA PAYMENT THANK YOU", pending: false, pending_transaction_id: null, pfc: { primary: "LOAN_PAYMENTS", detailed: "LOAN_PAYMENTS_CREDIT_CARD_PAYMENT" }, ...more });
  const batch = (parts) => ({ v: 1, itemId: "i", accounts: [], added: [], modified: [], removed: [], ...parts });
  b = B.applyBankBatch(b, batch({ added: [row("a1", "p-chk", 80, { pending: true }), row("a2", "p-visa", -80, { pending: true })] })).budget;
  b = B.applyBankBatch(b, batch({ removed: [{ transaction_id: "a1" }, { transaction_id: "a2" }], added: [row("b1", "p-chk", 80, { pending_transaction_id: "a1" }), row("b2", "p-visa", -80, { pending_transaction_id: "a2" })] })).budget;
  assert.equal(bal(b, chk), 1920);
  assert.equal(bal(b, visa), 0);
  assert.equal(C.moneyCheck(b), null);
});

test("C2: one entry dated 20 years back changes only its own money", () => {
  const { b: start, chk, cat } = base();
  let b = M.setAssigned(M.setAssigned(start, MK, cat("Food"), 300), MK, cat("Gas"), 100);
  const before = C.readyToAssign(b, MK);
  b = add(b, { accountId: chk, categoryId: cat("Food"), amount: 46.2, date: "2006-12-02" });
  assert.equal(C.available(b, cat("Gas"), MK), 100);
  assert.equal(C.available(b, cat("Food"), MK), 253.8, "the category carries it, like overspending from last month");
  assert.equal(C.readyToAssign(b, MK), before);
  assert.equal(C.moneyCheck(b), null);
});

test("C2: a date more than two years back or a year ahead is asked about", () => {
  assert.equal(oddDate("2006-12-02", "2026-12-29"), true);
  assert.equal(oddDate("2024-12-28", "2026-12-29"), true);
  assert.equal(oddDate("2024-12-29", "2026-12-29"), false);
  assert.equal(oddDate("2027-12-29", "2026-12-29"), false);
  assert.equal(oddDate("2036-12-29", "2026-12-29"), true);
});

test("C3: payments from an account that is gone still count", () => {
  const { b: start, chk, visa, cat } = base();
  let b = M.setAssigned(start, MK, cat("Food"), 100);
  b = add(b, { accountId: visa, categoryId: cat("Food"), amount: 100 });
  b = add(b, { type: "transfer", accountId: chk, transferAccountId: visa, amount: 100, payee: "Transfer" });
  const pay = ccPayCat(b, visa).id, had = [C.available(b, pay, MK), C.readyToAssign(b, MK)];
  assert.equal(had[0], 0);
  b = { ...b, accounts: b.accounts.filter((a) => a.id !== chk) };
  assert.deepEqual([C.available(b, pay, MK), C.readyToAssign(b, MK)], had);
});

test("C5: keeping one of two matching payments removes both halves of the other", () => {
  const { b: start, chk, visa } = base();
  let b = start;
  for (const day of ["02", "03"]) b = add(b, { type: "transfer", accountId: chk, transferAccountId: visa, amount: 50, payee: "Transfer", date: `${MK}-${day}` });
  const [first, second] = b.transactions.filter((t) => t.accountId === chk && t.type !== "income");
  b = M.resolveDuplicatePair(b, { newTxId: second.id, existingTxId: first.id }, "left").budget;
  assert.equal(b.transactions.filter((t) => t.amount === 50 || t.amount === -50).length, 2);
  assert.equal(bal(b, chk), 1950);
  assert.equal(bal(b, visa), -50);
});

test("C6: changing the category of a locked entry leaves the rest of it alone", () => {
  const { b: start, chk, cat } = base();
  let b = add(start, { accountId: chk, categoryId: cat("Food"), amount: 20, cleared: true });
  const t = b.transactions.at(-1);
  b = { ...b, transactions: b.transactions.map((x) => (x.id === t.id ? { ...x, reconciled: true } : x)) };
  const next = M.setTxCategory(b, t.id, cat("Gas")).transactions.find((x) => x.id === t.id);
  const was = b.transactions.find((x) => x.id === t.id);
  assert.deepEqual({ ...next, categoryId: "", categoryConfirmed: 0 }, { ...was, categoryId: "", categoryConfirmed: 0 });
  assert.equal(next.categoryId, cat("Gas"));
});

const file = (b, accountId, text) => {
  const { rows } = readBankFile(text);
  const st = { rows, headers: rows[0], accountId, ...mappingFor(b, accountId, rows) };
  st.parsedTxs = reviewRows(b, st);
  return st;
};
const imported = (b, st) => { let out = b; importRows({ updateBudget: (fn) => { out = fn(b); } }, b, st); return out; };

test("C8: the bank's file skips the payment and the transfer that are already here, and says which", () => {
  const { b: start, chk, sav, visa, cat } = base();
  let b = add(start, { accountId: visa, categoryId: cat("Food"), amount: 80 });
  b = imported(b, file(b, visa, "Date,Description,Amount\n01/03/2026,PAYMENT THANK YOU,80.00\n".replaceAll("01/03/2026", `${MK.slice(5)}/03/${MK.slice(0, 4)}`)));
  b = add(b, { type: "transfer", accountId: sav, transferAccountId: chk, amount: 200, payee: "Transfer", date: `${MK}-04` });
  const day = (d) => `${MK.slice(5)}/${d}/${MK.slice(0, 4)}`;
  const st = file(b, chk, `Date,Description,Amount\n${day("05")},VISA EPAY,-80.00\n${day("04")},ONLINE TRANSFER FROM SAVINGS,200.00\n${day("03")},TARGET,-80.00\n`);
  const [pay, move, shop] = st.parsedTxs;
  assert.ok(pay.skip && pay.duplicate && repeatText(pay).startsWith("Already here: "));
  assert.ok(move.skip && move.duplicate);
  assert.ok(!shop.skip, "a purchase of the same amount is still added");
  const after = imported(b, st);
  assert.equal(bal(after, chk), 2000 - 80 + 200 - 80);
  assert.equal(bal(after, visa), 0);
  pay.skip = false;
  assert.equal(imported(b, st).transactions.length, after.transactions.length + 1, "unticked, it is added");
});

test("C8: a second payment of the same amount, days after one the bank already sent, is a new one", () => {
  const { b: start, chk, visa } = base();
  let b = add(start, { accountId: chk, categoryId: ccPayCat(start, visa).id, amount: 25, payee: "Visa Epay", date: `${MK}-01` });
  b = { ...b, transactions: b.transactions.map((t) => (t.accountId === chk && t.type === "payment" ? { ...t, cleared: true, bankId: "x" } : t)) };
  const [p] = file(b, chk, `Date,Description,Amount\n${MK}-05,VISA EPAY,-25.00\n`).parsedTxs;
  assert.ok(!p.skip);
});

test("C9: moves made on two phones at once both count", () => {
  const cell = (n) => ({ id: "mbc:b:2026-12:food", kind: "assignmentCell", budgetId: "b", body: { amount: n }, t: 1000, dev: "aaaa1", dirty: 0 });
  const mine = stackEdit({ ...cell(450), t: 2000, dirty: 1 }, cell(500), cell(500), -50, "aaaa1");
  const theirs = stackEdit({ ...cell(470), t: 2001, dirty: 1 }, cell(500), cell(500), -30, "bbbb2");
  const got = joinRemote(mine, { ...theirs, own: undefined, seen: undefined, dirty: undefined }, "aaaa1");
  assert.equal(got.body.amount, 420);
  assert.equal(got.dirty, 1);
});

test("C10: the half left over after a sync goes too", () => {
  const half = { id: "y", type: "transfer", transferLinkId: "L", accountId: "sav", transferAccountId: "chk", amount: 200, cleared: true };
  const { remove, restore } = loneHalves([{ id: "x", was: { ...half, id: "x" }, wasDeleted: false, now: null, deleted: true }], new Map([["y", half]]));
  assert.deepEqual([remove, restore], [["y"], []]);
});

test("C12: a purchase that has no category yet doesn't raise the money alert", () => {
  const { b: start, visa, cat } = base();
  let b = add(start, { accountId: visa, categoryId: cat("Food"), amount: 60, isRefund: true });
  assert.ok(bal(b, visa) < 0);
  b = { ...b, transactions: [...b.transactions, { id: "new", type: "expense", accountId: visa, date: DAY, payee: "Shop", amount: 25, categoryId: "", categoryConfirmed: false }] };
  assert.equal(C.moneyCheck(b), null);
});

test("C14: an account with history can't be deleted, a new one can", () => {
  const { b, chk, sav } = base();
  assert.equal(M.hasHistory(b, sav), false);
  assert.ok(!M.deleteAccount(b, sav, false).accounts.some((a) => a.id === sav));
  const used = add(b, { type: "transfer", accountId: sav, transferAccountId: chk, amount: 500, payee: "Transfer" });
  assert.equal(M.hasHistory(used, sav), true);
  assert.equal(M.deleteAccount(used, sav, false), used);
  assert.ok(M.archiveAccount(used, sav, false).accounts.find((a) => a.id === sav).archived);
});

const cols = (text) => { const { b, chk } = base(); const { rows, named } = readBankFile(text); return { rows, named, m: mappingFor(b, chk, rows) }; };
test("C15: a file with a summary on top starts at its headings", () => {
  const { rows, m } = cols('Description,,Summary Amt.\nBeginning balance as of 12/01/2026,,"1,234.56"\nTotal credits,,"500.00"\n\nDate,Description,Amount,Running Bal.\n12/01/2026,Beginning balance,,"1,234.56"\n12/02/2026,KROGER,"-46.20","1,188.36"\n');
  assert.deepEqual(rows[0], ["Date", "Description", "Amount", "Running Bal."]);
  assert.equal(rows.length, 3);
  assert.deepEqual([m.dateCol, m.payeeCol, m.amountCol], ["Date", "Description", "Amount"]);
});
test("C15: a file without headings is read by what's in its columns", () => {
  const one = cols('"12/02/2026","-46.20","*","","KROGER #123"\n"12/05/2026","500.00","*","","PAYROLL"\n');
  assert.equal(one.named, false);
  assert.equal(one.rows.length, 3);
  assert.deepEqual([one.m.dateCol, one.m.payeeCol, one.m.amountCol], ["Column 1", "Column 5", "Column 2"]);
  assert.equal(columnLabel(one.rows, "Column 5"), "Column 5: KROGER #123");
  const two = cols("12/02/2026,KROGER,46.20,,1188.36\n12/05/2026,PAYROLL,,500.00,1688.36\n");
  assert.deepEqual([two.m.amountMode, two.m.debitCol, two.m.creditCol], ["split", "Column 3", "Column 4"]);
});
test("C15: semicolons, tabs and headings in another language", () => {
  assert.equal(cols("Date;Description;Amount\n2026-12-02;Shop;-12,50\n").m.amountCol, "Amount");
  assert.equal(cols("Date\tDescription\tAmount\n2026-12-02\tShop\t-12.50\n").m.amountCol, "Amount");
  const { m } = cols("Fecha,Concepto,Importe\n2026-12-02,Mercado,-12.50\n");
  assert.deepEqual([m.dateCol, m.payeeCol, m.amountCol], ["Fecha", "Concepto", "Importe"]);
});

test("C17: what needs you now comes first, money alerts before the rest, and overspending last of all (2.61.0)", () => {
  const items = [{ key: "tx:1", tx: {} }, { key: "merge", alert: { kind: "merge" } }, { key: "cc:1", alert: { kind: "cc" } }, { key: "over", over: [] }, { key: "rec", alert: { kind: "reconcile" } }, { key: "gap", alert: { kind: "moneycheck" } }, { key: "asked", alert: { kind: "fuzzy" } }];
  assert.deepEqual(urgentFirst(items, ["asked"]).map((i) => i.key), ["asked", "gap", "tx:1", "cc:1", "merge", "rec", "over"]);
});
