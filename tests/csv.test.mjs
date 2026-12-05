import { test } from "node:test";
import assert from "node:assert/strict";
import { parseCSVDate, parseCSVAmount, applyMapping } from "../js/csv.js?v=1101";
import { prepareImportRows } from "../js/csv.js?v=1101";

test("CSV dates: real dates only; day-first only when the first number can't be a month", () => {
  assert.equal(parseCSVDate("2026-02-03"), "2026-02-03");
  assert.equal(parseCSVDate("2026-02-03T10:00:00Z"), "2026-02-03");
  assert.equal(parseCSVDate("2/3/2026"), "2026-02-03");
  assert.equal(parseCSVDate("13/02/2026"), "2026-02-13");
  assert.equal(parseCSVDate("02/03/26"), "2026-02-03");
  assert.equal(parseCSVDate("Feb 3, 2026"), "2026-02-03");
  for (const bad of ["2/30/2026", "2026-13-45", "Feb 3", "", "13/13/2026", "garbage"]) assert.equal(parseCSVDate(bad), null, bad);
});

test("CSV amounts: common bank formats; unreadable ones are NaN, not zero", () => {
  const cases = { "1,234.56-": -1234.56, "1.234,56": 1234.56, "$-12.00": -12, "-$12.00": -12, "(1,000.00)": -1000, "5.00 CR": 5, "5.00 DR": -5, "USD 5.00": 5, "+3": 3, "": 0 };
  for (const [s, v] of Object.entries(cases)) assert.equal(parseCSVAmount(s), v, s);
  for (const bad of ["1e3", "abc", "12.00.00"]) assert.ok(Number.isNaN(parseCSVAmount(bad)), bad);
});

test("rows with unreadable dates or amounts are counted, not imported", () => {
  const headers = ["Date", "Description", "Amount"];
  const mapping = { dateCol: "Date", payeeCol: "Description", amountMode: "single", amountCol: "Amount", signConvention: "neg-expense" };
  assert.ok(Number.isNaN(applyMapping(["1/2/2026", "X", "abc"], headers, mapping).amount));
  const rows = [headers, ["1/2/2026", "Shop", "-5.00"], ["2/30/2026", "Bad date", "-1"], ["1/3/2026", "Bad amt", "1e3"]];
  const out = prepareImportRows(rows, headers, mapping, [], "chk");
  assert.equal(out.length, 1);
  assert.equal(out.rejected, 2);
});

test("a backup whose items share ids is refused instead of losing data on save", async () => {
  const { importData } = await import("../js/store.js?v=1101");
  const b = { id: "b1", name: "A", accounts: [{ id: "a1", name: "Chk" }], creditCards: [], categoryGroups: [], categories: [], transactions: [{ id: "t1", date: "2026-01-01", type: "expense", amount: 1, accountId: "a1" }], payees: [], monthlyBudgets: {} };
  assert.throws(() => importData({ budgets: [b, { ...b, id: "b2", name: "Twin" }] }), /share an id/);
  assert.throws(() => importData({ budgets: [{ ...b, transactions: [...b.transactions, { ...b.transactions[0], amount: 2 }] }] }), /shares its id/);
  assert.equal(importData({ budgets: [{ ...b, transactions: [...b.transactions, { ...b.transactions[0] }] }] }).budgets[0].transactions.length, 1, "an exact copy is dropped");
  assert.equal(importData({ budgets: [b] }).budgets.length, 1);
});

test("a day-first file is read day-first throughout; decimal commas and '$ -' amounts", () => {
  const headers = ["Date", "Description", "Amount"];
  const mapping = { dateCol: "Date", payeeCol: "Description", amountMode: "single", amountCol: "Amount", signConvention: "neg-expense" };
  const rows = [headers, ["11/11/2026", "A", "-1"], ["12/11/2026", "B", "-1"], ["13/11/2026", "C", "-1"]];
  assert.deepEqual(prepareImportRows(rows, headers, mapping, [], "chk").map((r) => r.date), ["2026-11-11", "2026-11-12", "2026-11-13"]);
  assert.equal(parseCSVAmount("1234,56"), 1234.56);
  assert.equal(parseCSVAmount("1 234,56"), 1234.56);
  assert.equal(parseCSVAmount("$ -12.00"), -12);
  assert.equal(parseCSVAmount("1,234"), 1234);
  assert.equal(parseCSVDate("12-31-99"), "1999-12-31");
});
