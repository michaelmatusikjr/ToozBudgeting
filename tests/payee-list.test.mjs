import { test } from "node:test";
import assert from "node:assert/strict";
import { payeeCategoryState } from "../js/payees.js";
import { RTA } from "../js/util.js";
import { payeeStatus, countByMode, setPayeeMode, payeeCategoryOptions } from "../js/views/payees/status.js";

function budget(def = "", sug = "") {
  return {
    payees: [{ id: "p1", name: "Amazon", canonicalName: "Amazon", defaultCategoryId: def, suggestedCategoryId: sug }],
    transactions: [],
    categoryGroups: [{ id: "g", name: "Spending" }],
    categories: [
      { id: "gift", name: "Gifts", groupId: "g" },
      { id: "groc", name: "Groceries", groupId: "g" },
      { id: "old", name: "Old", groupId: "g", archived: true },
      { id: "card", name: "Visa", groupId: "g", creditCardId: "v" },
    ],
  };
}

test("each row says its mode and category", () => {
  assert.deepEqual(payeeStatus(budget("gift"), "Amazon"), { mode: "default", catId: "gift", text: "Default · Gifts" });
  assert.equal(payeeStatus(budget("", "gift"), "Amazon").text, "Suggested · Gifts");
  assert.equal(payeeStatus(budget(), "Amazon").text, "No category");
  assert.equal(payeeStatus(budget("gone"), "Amazon").text, "Default · Deleted category");
});

test("filter counts add up to All", () => {
  const n = countByMode([{ mode: "none" }, { mode: "default" }, { mode: "suggested" }, { mode: "none" }]);
  assert.deepEqual(n, { all: 4, none: 2, suggested: 1, default: 1 });
});

test("Default to Suggested really switches, keeping the category", () => {
  const b = setPayeeMode(budget("gift"), "Amazon", "suggested", "gift");
  assert.deepEqual(payeeCategoryState(b, "Amazon"), { mode: "suggested", catId: "gift" });
  const back = setPayeeMode(b, "Amazon", "default", "gift");
  assert.deepEqual(payeeCategoryState(back, "Amazon"), { mode: "default", catId: "gift" });
});

test("None clears both kinds", () => {
  const b = setPayeeMode(budget("gift", "groc"), "Amazon", "none");
  assert.deepEqual(payeeCategoryState(b, "Amazon"), { mode: "none", catId: "" });
});

test("the picker leaves out archived and card payment categories, but keeps the payee's own", () => {
  assert.deepEqual(payeeCategoryOptions(budget(), "").map((o) => o.value), [RTA, "gift", "groc"]);
  assert.deepEqual(payeeCategoryOptions(budget("old"), "old").map((o) => o.value), ["old", RTA, "gift", "groc"]);
  assert.equal(payeeStatus({ categories: [], payees: [{ name: "Pay", canonicalName: "Pay", defaultCategoryId: RTA }] }, "Pay").text, "Default · Ready to Assign");
});
