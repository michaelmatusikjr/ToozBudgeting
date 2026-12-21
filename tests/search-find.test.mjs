import test from "node:test";
import assert from "node:assert/strict";
import { searchAll, readings, score } from "../js/search/find.js";

const today = "2026-12-16";
const budget = {
  accounts: [{ id: "a1", name: "Chase Checking" }, { id: "a2", name: "Old Savings", archived: true }],
  creditCards: [],
  categoryGroups: [{ id: "g1", name: "Food" }, { id: "g2", name: "Bills" }],
  categories: [
    { id: "c1", name: "Groceries", groupId: "g1" },
    { id: "c2", name: "Dining Out", groupId: "g1" },
    { id: "c3", name: "Old Gym", groupId: "g2", archived: true },
    { id: "c4", name: "Visa Payment", groupId: "g2", creditCardId: "x" },
  ],
  payees: [{ name: "KROGER #123", canonicalName: "Kroger" }],
  transactions: [
    { id: "t1", date: "2026-12-15", amount: -86.2, originalPayee: "KROGER #123", payee: "Kroger", accountId: "a1", categoryId: "c1" },
    { id: "t2", date: "2026-12-09", amount: -41.07, payee: "Kroger", accountId: "a1", categoryId: "c1" },
    { id: "t3", date: "2026-11-30", amount: -12.5, payee: "Velvet Taco", note: "lunch", accountId: "a1", categoryId: "c2" },
    { id: "t4", date: "2026-12-15", amount: -12.5, payee: "Velvet Taco", accountId: "a1", categoryId: "c2" },
    { id: "t5", date: "2026-12-01", amount: -3, payee: "Kroger", accountId: "a1", categoryId: "c1" },
    { id: "t6", date: "2026-12-02", amount: -4, payee: "Kroger", accountId: "a1", categoryId: "c1" },
  ],
};
const find = (q, o = {}) => searchAll(budget, q, { today, ...o });
const labels = (r) => r.rows.map((x) => x.label);

test("score ranks exact, prefix, word start, contains", () => {
  assert.equal(score("Groceries", "groceries"), 100);
  assert.equal(score("Groceries", "gro"), 80);
  assert.equal(score("Dining Out", "out"), 60);
  assert.equal(score("Dining Out", "ing"), 40);
  assert.equal(score("Dining Out", "zzz"), 0);
});

test("a payee gets two rows, transactions and names, and a count row with the latest three", () => {
  const r = find("kro");
  const payee = r.rows.filter((x) => x.kind === "payee");
  assert.equal(payee.length, 1);
  assert.deepEqual([payee[0].go.act, payee[0].names.act], ["payeeTx", "payeeNames"]);
  assert.equal(payee[0].detail, "4 transactions");
  assert.equal(r.rows[0].kind, "count");
  const count = r.rows.find((x) => x.kind === "count");
  assert.equal(count.sub, "4 transactions");
  assert.equal(count.children.length, 3);
  assert.equal(count.children[0].label, "Dec 15 · Kroger");
});

test("categories, groups and accounts match; card payment categories do not", () => {
  assert.deepEqual(labels(find("food")).filter((l) => l === "Food"), ["Food"]);
  assert.ok(find("food").rows.some((x) => x.label === "Groceries" && x.sub === "Food"));
  assert.equal(find("visa").rows.length, 0);
  assert.ok(find("chase").rows.some((x) => x.go.act === "account"));
});

test("archived categories and accounts go in their own list", () => {
  const r = find("old");
  assert.deepEqual(r.archived.map((x) => x.label).sort(), ["Old Gym", "Old Savings"]);
  assert.equal(r.rows.some((x) => /^Old/.test(x.label)), false);
});

test("amounts: a decimal point means exactly, digits only means containing", () => {
  const exact = find("12.50").rows.find((x) => x.tag === "Amount");
  assert.equal(exact.sub, "2 transactions");
  assert.equal(find("$12.5").rows.find((x) => x.tag === "Amount").label, "Amount is exactly $12.50");
  const part = find("125").rows.find((x) => x.tag === "Amount");
  assert.equal(part.go.chips[0].type, "amount_digits");
  assert.equal(find("999.99").rows.some((x) => x.tag === "Amount"), false);
});

test("dates: dec 15, 12/15 and 2026-12-15 all read as one day", () => {
  for (const q of ["dec 15", "12/15", "2026-12-15", "15 dec", "December 15th"]) {
    assert.equal(readings(q, today).day, "2026-12-15", q);
  }
  const row = find("dec 15").rows.find((x) => x.tag === "Date");
  assert.equal(row.label, "Dec 15");
  assert.equal(row.sub, "2 transactions");
  assert.deepEqual(row.go.filters, { dateFrom: "2026-12-15", dateTo: "2026-12-15" });
});

test("a day far ahead of today means last year; a month name offers months that have transactions", () => {
  assert.equal(readings("12/20", "2026-01-05").day, "2025-12-20");
  assert.equal(readings("2/30", today).day, null);
  const months = find("nov").rows.filter((x) => x.tag === "Month");
  assert.deepEqual(months.map((x) => x.label), ["Nov 2026"]);
});

test("people only for owners, and settings and screens are always offered", () => {
  const members = [{ userId: "u1", name: "Sam Tooz", email: "sam@example.com" }];
  assert.equal(find("sam").rows.some((x) => x.kind === "person"), false);
  const p = find("sam", { isOwner: true, members }).rows.find((x) => x.kind === "person");
  assert.equal(p.go.user.userId, "u1");
  assert.ok(find("theme").rows.some((x) => x.go.act === "setting" && x.go.section === "Appearance"));
  assert.ok(find("payees").rows.some((x) => x.go.act === "screen" && x.go.nav === "payees"));
});

test("nothing typed finds nothing, and extra payees are summarized", () => {
  assert.deepEqual(find("  "), { rows: [], archived: [] });
  const many = { ...budget, transactions: Array.from({ length: 9 }, (_, i) => ({ id: `m${i}`, date: "2026-12-01", amount: -1, payee: `Shop ${i}` })) };
  const r = searchAll(many, "shop", { today });
  assert.equal(r.rows.filter((x) => x.go?.act === "payeeTx").length, 6);
  assert.ok(r.rows.some((x) => x.kind === "note" && /3 more payees/.test(x.label)));
});

test("an original name finds the payee it was merged into, and its transactions", () => {
  const b = {
    ...budget,
    payees: [{ name: "Reformed Baptist Church of McKinney", canonicalName: "RBCM" }],
    transactions: [{ id: "r1", date: "2026-12-10", amount: -100, originalPayee: "Reformed Baptist Church of McKinney", payee: "RBCM", accountId: "a1" }],
  };
  const r = searchAll(b, "mckinney", { today });
  const p = r.rows.find((x) => x.go.act === "payeeTx");
  assert.equal(p.label, "RBCM");
  assert.equal(p.sub, "Also: Reformed Baptist Church of McKinney");
  assert.equal(r.rows.find((x) => x.kind === "count").sub, "1 transaction");
});

test("transaction results show money out as negative and income as positive", () => {
  const b = { ...budget, transactions: [
    { id: "x1", date: "2026-12-15", type: "expense", amount: 20, payee: "Zed Shop", accountId: "a1" },
    { id: "x2", date: "2026-12-14", type: "income", amount: 5, payee: "Zed Shop", accountId: "a1" },
  ] };
  const rows = searchAll(b, "zed", { today }).rows.flatMap((r) => [r, ...(r.children || [])]).filter((r) => r.kind === "tx");
  assert.deepEqual(rows.map((r) => r.detail).sort(), ["+$5.00", "−$20.00"]);
});
