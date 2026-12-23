import { test } from "node:test";
import assert from "node:assert/strict";
import { payeesNear, payeeCategories, recentPayees, orderItems, categoriesByUse } from "../js/guided/data.js";
import { pushTarget } from "../js/guided/push.js";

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

test("the card a notification was about is dealt first", () => {
  const items = [{ key: "tx:1" }, { key: "tx:2" }, { key: "over:2026-12:g" }];
  assert.deepEqual(orderItems(items, "tx:2").map((i) => i.key), ["tx:2", "tx:1", "over:2026-12:g"]);
  assert.equal(orderItems(items, "over:2026-12:")[0].key, "over:2026-12:g");
});

test("a notification picks its budget and card, and other links stay in the full app", () => {
  const state = { budgets: [{ id: "a", transactions: [{ id: "t" }] }, { id: "b", transactions: [] }] };
  assert.deepEqual(pushTarget(state, ["tx", "t", "approve"]), { budgetId: "a", focus: "tx:t" });
  assert.deepEqual(pushTarget(state, ["banksync", "b"]), { budgetId: "b", fetch: true });
  assert.equal(pushTarget(state, ["settings"]), null);
});

test("Can I spend lists the categories bought from most lately first", () => {
  const b = { categoryGroups: [{ id: "x" }], categories: [{ id: "a", groupId: "x" }, { id: "b", groupId: "x" }, { id: "c", groupId: "x", creditCardId: "k" }], transactions: [
    { type: "expense", categoryId: "a", date: "2026-01-01" }, { type: "expense", categoryId: "a", date: "2026-01-02" },
    { type: "expense", categoryId: "b", date: "2026-12-01" }, { type: "expense", categoryId: "c", date: "2026-12-01" }] };
  assert.deepEqual(categoriesByUse(b, "2026-09-01").map((c) => c.id), ["b", "a"]);
});
