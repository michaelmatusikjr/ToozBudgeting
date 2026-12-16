import test from "node:test";
import assert from "node:assert/strict";
import { detailRows } from "../js/activitydiff.js";
import { activityLine } from "../js/activityfmt.js";

const budget = { categories: [{ id: "g", name: "Groceries" }], accounts: [{ id: "c", name: "Checking" }] };

test("an edit lines up before and after, marking only what changed", () => {
  const rows = detailRows(budget, { payee: "Kroger", amount: 5, categoryId: "g", note: "" }, { payee: "Kroger", amount: 7, categoryId: "g", note: "hi" });
  assert.deepEqual(rows.map((r) => [r.label, r.kind]), [["Payee", "same"], ["Amount", "changed"], ["Category", "same"], ["Memo", "added"]]);
  assert.equal(rows[2].after, "Groceries");
});

test("activity lines read as sentences; bank syncs have no person", () => {
  assert.equal(activityLine({ person: "Mick", label: "Added the payee McDonald's", at: 0 }).startsWith("Mick added the payee McDonald's"), true);
  assert.equal(activityLine({ source: "bank", person: "Bank sync", label: "Bank sync (applied on x)", at: 0 }).startsWith("Bank sync (applied"), true);
});

test("a deleted transaction lists its whole detail, flags included", () => {
  const tx = { payee: "Shell", amount: 9, date: "2026-12-01", type: "expense", accountId: "c", categoryId: "g", note: "gas" };
  const rows = detailRows(budget, tx, null);
  const labels = rows.map((r) => r.label);
  for (const l of ["Payee", "Date", "Amount", "Category", "Account", "Memo", "Cleared", "Reconciled", "Type"]) assert.ok(labels.includes(l), l);
});

test("several payees edited: originals once, old shown name struck, new shown name once", () => {
  const rows = detailRows(budget, { names: ["A1", "B1"], shownAs: ["Old"] }, { shownAs: ["New"] });
  assert.deepEqual(rows.map((r) => r.label), ["Payees", "Shown as"]);
  assert.deepEqual(rows[1].lines, { before: ["Old"], after: ["New"] });
});
