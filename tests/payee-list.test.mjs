import { test } from "node:test";
import assert from "node:assert/strict";
import { payeeCategoryState } from "../js/payees.js";
import { RTA } from "../js/util.js";
import { payeeStatus, countByMode, setPayeeMode, payeeCategoryOptions } from "../js/views/payees/status.js";

function budget(sug = "") {
  return {
    payees: [{ id: "p1", name: "Amazon", canonicalName: "Amazon", suggestedCategoryId: sug }],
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
  assert.deepEqual(payeeStatus(budget("gift"), "Amazon"), { mode: "suggested", catId: "gift", text: "Suggested · Gifts" });
  assert.equal(payeeStatus(budget(), "Amazon").text, "No category");
  assert.equal(payeeStatus(budget("gone"), "Amazon").text, "Suggested · Deleted category");
});

test("filter counts add up to All", () => {
  const n = countByMode([{ mode: "none" }, { mode: "suggested" }, { mode: "none" }]);
  assert.deepEqual(n, { all: 3, none: 2, suggested: 1 });
});

test("turning the suggestion on and off", () => {
  const b = setPayeeMode(budget(), "Amazon", "suggested", "gift");
  assert.deepEqual(payeeCategoryState(b, "Amazon"), { mode: "suggested", catId: "gift" });
  assert.deepEqual(payeeCategoryState(setPayeeMode(b, "Amazon", "none"), "Amazon"), { mode: "none", catId: "" });
});

test("the picker leaves out archived and card payment categories, but keeps the payee's own", () => {
  assert.deepEqual(payeeCategoryOptions(budget(), "").map((o) => o.value), [RTA, "gift", "groc"]);
  assert.deepEqual(payeeCategoryOptions(budget("old"), "old").map((o) => o.value), ["old", RTA, "gift", "groc"]);
  assert.equal(payeeStatus({ categories: [], payees: [{ name: "Pay", canonicalName: "Pay", suggestedCategoryId: RTA }] }, "Pay").text, "Suggested · Ready to Assign");
});
