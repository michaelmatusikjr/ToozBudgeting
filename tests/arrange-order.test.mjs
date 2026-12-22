import test from "node:test";
import assert from "node:assert/strict";
import { orderSnapshot, restoreOrder, placeCategory, placeGroup } from "../js/mutate.js";

const budget = {
  categoryGroups: [{ id: "g1", sort: 0 }, { id: "g2", sort: 1 }],
  categories: [{ id: "a", groupId: "g1", sort: 0 }, { id: "b", groupId: "g1", sort: 1 }, { id: "c", groupId: "g2", sort: 2 }],
};
const ids = (list) => [...list].sort((x, y) => x.sort - y.sort).map((x) => `${x.id}:${x.groupId || ""}`);

test("Cancel puts moved categories and groups back", () => {
  const snap = orderSnapshot(budget);
  const moved = placeGroup(placeCategory(budget, "a", "g2", null), "g2", "g1");
  const back = restoreOrder(moved, snap);
  assert.deepEqual(ids(back.categories), ids(budget.categories));
  assert.deepEqual(ids(back.categoryGroups), ids(budget.categoryGroups));
});

test("what was added since stays, at the end; nothing moved means no change", () => {
  const snap = orderSnapshot(budget);
  const added = { ...budget, categories: [...budget.categories, { id: "n", groupId: "g1", sort: 3 }] };
  assert.equal(restoreOrder(added, snap), added);
  const back = restoreOrder(placeCategory(added, "n", "g1", "a"), snap);
  assert.deepEqual(ids(back.categories), ids(added.categories));
});
