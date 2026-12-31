import { test } from "node:test";
import assert from "node:assert/strict";
import { checkCommit, spotLocked } from "../js/spender.js";
import { placeRecords, placesFrom } from "../js/placerecords.js";
import { renamedPlaces, spotsByPayee } from "../js/places.js";

const sam = { token: "t", me: { householdRole: "member", user: { id: "sam" }, access: { b: "spender" } } };

test("a Spender can change only the store locations they added, and the mark syncs", () => {
  const budget = { id: "b", transactions: [], payees: [], places: { Kroger: [[33.1, -96.6, "Hwy 380"]] } };
  const added = { ...budget, places: { ...budget.places, Shell: [[33.2, -96.7]] } };
  const next = checkCommit(sam, { budgets: [budget] }, { budgets: [added] }).next.budgets[0];
  const [kroger, shell] = spotsByPayee(next, next.places).map(([, s]) => s[0]);
  assert.equal(spotLocked(sam, "b", kroger), true);
  assert.equal(spotLocked(sam, "b", shell), false);
  assert.deepEqual(placesFrom(placeRecords(next)), next.places);
  const renamed = renamedPlaces(next, next.places, shell, "Main St");
  assert.deepEqual(renamed.Shell, [[33.2, -96.7, "Main St", "sam"]]);
});
