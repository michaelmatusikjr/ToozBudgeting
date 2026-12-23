import { test } from "node:test";
import assert from "node:assert/strict";
import { opReorder } from "../js/op.js";
import { placeCategory, placeGroup } from "../js/mutate.js";
import { activityLine, eventLabel } from "../js/activityfmt.js";

const budget = {
  categoryGroups: [{ id: "a", name: "Fun", sort: 0 }, { id: "b", name: "Bills", sort: 1 }],
  categories: [
    { id: "1", name: "Gifts", groupId: "a", sort: 0 },
    { id: "2", name: "Tolls", groupId: "a", sort: 1 },
    { id: "3", name: "Rent", groupId: "b", sort: 2 },
  ],
};
const label = (next, kind, id) => opReorder(budget, next, kind, id).label;

test("a drag says where the thing landed", () => {
  assert.equal(label(placeCategory(budget, "2", "a", "1"), "category", "2"), "Moved Tolls above Gifts");
  assert.equal(label(placeCategory(budget, "1", "a", null), "category", "1"), "Moved Gifts below Tolls");
  assert.equal(label(placeCategory(budget, "1", "b", "3"), "category", "1"), "Moved Gifts to Bills, above Rent");
  assert.equal(label(placeGroup(budget, "b", "a"), "group", "b"), "Moved the group Bills above Fun");
});

test("older reorder entries read as a reorder", () => {
  const before = JSON.stringify({ name: "Gifts", sort: 1 }), after = JSON.stringify({ name: "Gifts", sort: 0 });
  const ev = { label: "Edited the category Gifts; Edited the category Tolls", targetKind: "category", before, after, person: "Mick" };
  assert.match(activityLine(ev), /^Mick reordered categories/);
  assert.equal(eventLabel({ ...ev, targetKind: "category", label: "Edited the category Gifts" }), "Moved the category Gifts in the list");
  assert.match(eventLabel({ ...ev, label: "Edited the category Gifts", after: JSON.stringify({ name: "Presents", sort: 0 }) }), /^Changed the category .*name Gifts → Presents/);
});
