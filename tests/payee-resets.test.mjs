import { test } from "node:test";
import assert from "node:assert/strict";
import { notCombinedList, combinedList, categoryList, wordList, allowCombine, undoCombined, clearPayeeCategory, removeWord } from "../js/views/payees/resets.js";

const budget = () => ({
  categories: [{ id: "groc", name: "Groceries" }],
  transactions: ["WAL-MART #12", "WALMART.COM", "Walmart", "KROGER 44", "Shell"].map((n, i) => ({ id: `t${i}`, originalPayee: n, payee: n })),
  rejectedMerges: ["Shell|||Shell Oil", "Target|||Tarjay"],
  mergeExcludeWords: ["TST*", "SQ*"],
  payees: [
    { name: "WAL-MART #12", canonicalName: "Walmart", defaultCategoryId: "groc", suggestedCategoryId: "" },
    { name: "WALMART.COM", canonicalName: "Walmart", defaultCategoryId: "", suggestedCategoryId: "" },
    { name: "Walmart", canonicalName: "Walmart", defaultCategoryId: "", suggestedCategoryId: "" },
    { name: "KROGER 44", canonicalName: "Kroger", defaultCategoryId: "", suggestedCategoryId: "groc" },
    { name: "Shell", canonicalName: "Shell", defaultCategoryId: "", suggestedCategoryId: "" },
  ],
});

test("each list counts what its Reset all would change", () => {
  const b = budget();
  assert.deepEqual(notCombinedList(b).map((x) => x.names), [["Shell", "Shell Oil"], ["Target", "Tarjay"]]);
  assert.deepEqual(combinedList(b), [
    { name: "Kroger", originals: ["KROGER 44"] },
    { name: "Walmart", originals: ["WAL-MART #12", "WALMART.COM"] },
  ]);
  assert.deepEqual(categoryList(b).map((x) => [x.name, x.text]), [["Kroger", "Suggested · Groceries"], ["Walmart", "Default · Groceries"]]);
  assert.deepEqual(wordList(b), ["TST*", "SQ*"]);
  assert.deepEqual(wordList({}), ["TST*"]);
});

test("resetting one item leaves the others alone", () => {
  const b = budget();
  assert.deepEqual(allowCombine(b, "Shell|||Shell Oil").rejectedMerges, ["Target|||Tarjay"]);
  const un = undoCombined(b, "Walmart");
  assert.deepEqual(combinedList(un).map((x) => x.name), ["Kroger"]);
  assert.equal(un.payees.find((p) => p.name === "WAL-MART #12").defaultCategoryId, "groc");
  const cleared = clearPayeeCategory(b, "Walmart");
  assert.deepEqual(categoryList(cleared).map((x) => x.name), ["Kroger"]);
  assert.deepEqual(removeWord(b, "TST*").mergeExcludeWords, ["SQ*"]);
});
