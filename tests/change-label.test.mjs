import test from "node:test";
import assert from "node:assert/strict";
import { describeChange, describeStateChange } from "../js/changeLabel.js";

const base = {
  id: "b1", name: "Home",
  transactions: [{ id: "t1", payee: "Kroger", amount: -42.18, cleared: false, categoryId: "c1" }],
  categories: [{ id: "c1", name: "Groceries" }, { id: "c2", name: "Gas" }],
  categoryGroups: [{ id: "g1", name: "Bills" }],
  monthlyBudgets: { "2026-12": { c1: 100 } },
};
const edit = (patch) => ({ ...base, ...patch });

test("names the last change in a few words", () => {
  assert.equal(describeChange(base, edit({ transactions: [{ ...base.transactions[0], cleared: true }] })), "Cleared Kroger");
  assert.equal(describeChange(base, edit({ transactions: [] })), "Deleted Kroger");
  assert.equal(describeChange(base, edit({ transactions: [{ ...base.transactions[0], categoryId: "c2" }] })), "Categorized Kroger");
  assert.equal(describeChange(base, edit({ monthlyBudgets: { "2026-12": { c1: 150 } } })), "Assigned $150.00 to Groceries");
  assert.equal(describeChange(base, edit({ categories: [...base.categories, { id: "c3", name: "Coffee" }] })), "Added category Coffee");
  assert.equal(describeChange(base, edit({ categories: [{ id: "c1", name: "Food" }, base.categories[1]] })), "Renamed Groceries to Food");
  assert.equal(describeChange(base, base), "");
  assert.equal(describeStateChange({ budgets: [base] }, { budgets: [edit({ transactions: [] })] }), "Deleted Kroger");
});

