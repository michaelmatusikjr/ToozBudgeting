import { test } from "node:test";
import assert from "node:assert/strict";
import { payeeCategoryState, payeeSuggestedCategory } from "../js/payees.js";
import { normalizeBudget } from "../js/mutate.js";

function budgetWith(payees) {
  return { payees, transactions: [], categories: [{ id: "groc", name: "Groceries" }, { id: "din", name: "Dining Out" }] };
}

test("a payee's suggested category is shown", () => {
  const b = budgetWith([{ name: "Whole Foods", canonicalName: "Whole Foods", suggestedCategoryId: "groc" }]);
  assert.equal(payeeSuggestedCategory(b, "Whole Foods"), "groc");
  assert.deepEqual(payeeCategoryState(b, "Whole Foods"), { mode: "suggested", catId: "groc" });
});

test("an old default category loads as the suggestion, and wins over an older one", () => {
  const b = normalizeBudget({ payees: [
    { name: "Starbucks", defaultCategoryId: "din", suggestedCategoryId: "groc" },
    { name: "Kroger", suggestedCategoryId: "groc" },
  ] });
  assert.deepEqual(b.payees.map((p) => p.suggestedCategoryId), ["din", "groc"]);
  assert.ok(b.payees.every((p) => !("defaultCategoryId" in p)));
  assert.deepEqual(normalizeBudget(b).payees, b.payees);
});

test("a payee with no suggestion is none", () => {
  const b = budgetWith([
    { name: "Unknown Co", canonicalName: "Unknown Co", suggestedCategoryId: "" },
  ]);
  const state = payeeCategoryState(b, "Unknown Co");
  assert.equal(state.mode, "none");
  assert.equal(state.catId, "");
});

test("mostUsedCategory ignores one-offs and unconfirmed guesses", async () => {
  const { mostUsedCategory } = await import("../js/payees.js");
  const b = budgetWith([]);
  const tx = (c, extra = {}) => ({ type: "expense", payee: "Target", originalPayee: "Target", categoryId: c, ...extra });
  const txs = [tx("din"), tx("groc"), tx("groc"), tx("din", { categoryConfirmed: false }), tx("din", { categoryConfirmed: false })];
  assert.equal(mostUsedCategory(b, "Target", txs), "groc");
  assert.equal(mostUsedCategory(b, "Target", []), "");
});
