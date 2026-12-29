import test from "node:test";
import assert from "node:assert/strict";
import { countedCategory, available } from "../js/calc.js";
import { suggestionFor } from "../js/payees.js";

const budget = {
  accounts: [{ id: "a", balance: 100 }], categories: [{ id: "g", name: "Gifts", rollover: "rollover" }],
  monthlyBudgets: { "2026-12": { g: 50 } }, payees: [{ name: "Shop", canonicalName: "Shop", suggestedCategoryId: "g" }],
  transactions: [{ id: "t", type: "expense", accountId: "a", date: "2026-12-02", amount: 8, payee: "Shop", categoryId: "g", categoryConfirmed: false }],
};

test("a suggestion counts only once it is picked", () => {
  assert.equal(countedCategory(budget.transactions[0]), null);
  assert.equal(available(budget, "g", "2026-12"), 50);
  const picked = { ...budget, transactions: [{ ...budget.transactions[0], categoryConfirmed: true }] };
  assert.equal(available(picked, "g", "2026-12"), 42);
});

test("purchases with and without a saved suggestion get the same offer", () => {
  assert.equal(suggestionFor(budget, budget.transactions[0]), "g");
  assert.equal(suggestionFor(budget, { type: "expense", payee: "Shop" }), "g");
});
