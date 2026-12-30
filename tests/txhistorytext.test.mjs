import { test } from "node:test";
import assert from "node:assert/strict";
import { historyText } from "../js/activitytext.js";

const budget = { categories: [{ id: "c1", name: "Groceries" }, { id: "c2", name: "Fun" }], accounts: [{ id: "a1", name: "Checking" }], transactions: [] };
const tx = { id: "t1", payee: "Kroger", amount: 5, date: "2026-12-03", type: "expense", accountId: "a1", categoryId: "c1" };
const ev = (before, after) => ({ targetKind: "transaction", targetId: "t1", label: "Edited a transaction", before, after });

test("a change lists each field before and after", () => {
  const r = historyText(ev(tx, { ...tx, amount: 6, categoryId: "c2" }), budget, ["t1"]);
  assert.equal(r.head, "changed it");
  assert.ok(r.lines.some((l) => /^Amount: .*5\.00 → .*6\.00$/.test(l)), r.lines.join("|"));
  assert.ok(r.lines.includes("Category: Groceries → Fun"));
});

test("an addition lists what it started with", () => {
  const r = historyText(ev(null, tx), budget, ["t1"]);
  assert.equal(r.head, "added it");
  assert.ok(r.lines.includes("Category: Groceries"));
});

test("an entry with no saved detail falls back to its label", () => {
  assert.deepEqual(historyText(ev(null, null), budget, ["t1"]), { head: "", lines: ["Edited a transaction"] });
});
