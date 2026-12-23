import { test } from "node:test";
import assert from "node:assert/strict";
import { searchIcons, hasIcon } from "../js/icons/library.js";
import { addCategory, setCategory } from "../js/mutate.js";
import { normalizeBudget } from "../js/mutate/normalize.js";

test("the library finds drawings by name or everyday word", () => {
  assert.ok(searchIcons("car").includes("car"));
  assert.ok(searchIcons("groceries").includes("shopping-cart"));
  assert.ok(!hasIcon("toString"));
});

test("a chosen drawing is kept on the category through editing and reloading", () => {
  let b = normalizeBudget({ categoryGroups: [{ id: "g", name: "G" }] });
  const res = addCategory(b, { name: "Truck", groupId: "g", icon: "truck" });
  b = setCategory(res.budget, { ...res.cat, name: "Truck Payment" });
  assert.equal(normalizeBudget(JSON.parse(JSON.stringify(b))).categories[0].icon, "truck");
});
