import { test } from "node:test";
import assert from "node:assert/strict";
import { payeesNear, payeeCategories, recentPayees } from "../js/guided/data.js";

const budget = {
  categories: [{ id: "g" }, { id: "h" }, { id: "old", archived: true }],
  payees: [],
  transactions: [
    { type: "expense", payee: "Walmart", categoryId: "h", date: "2026-12-01" },
    { type: "expense", payee: "Walmart", categoryId: "g", date: "2026-12-02" },
    { type: "expense", payee: "Walmart", splits: [{ categoryId: "g" }, { categoryId: "old" }], date: "2026-12-03" },
    { type: "expense", payee: "Cafe", categoryId: "old", date: "2026-12-04" },
    { type: "income", payee: "Job", date: "2026-12-05" },
  ],
};
const here = { lat: 33.2, lng: -96.6, accuracy: 10 };

test("a store lists its live categories, most used first", () => {
  assert.deepEqual(payeeCategories(budget, "Walmart"), ["g", "h"]);
  assert.deepEqual(payeeCategories(budget, "Cafe"), []);
});

test("every payee saved near the spot is offered, and far or vague fixes offer none", () => {
  const places = { Walmart: [[33.2, -96.6]], Cafe: [[33.2001, -96.6]], Far: [[34, -96.6]] };
  assert.deepEqual(payeesNear(budget, places, here), ["Cafe", "Walmart"]);
  assert.deepEqual(payeesNear(budget, places, { ...here, accuracy: 900 }), []);
});

test("recent payees skip income and lead with the most frequent", () => {
  assert.deepEqual(recentPayees(budget), ["Walmart", "Cafe"]);
});
