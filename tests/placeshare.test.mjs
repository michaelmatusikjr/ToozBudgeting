import { test } from "node:test";
import assert from "node:assert/strict";
import { assemble, explode } from "../js/store.js";
import { keepPlaces, withPlaces } from "../js/places.js";
import { mergeSpots } from "../js/placesmigrate.js";
import { canWriteRecord } from "../worker-bank/src/roles.js";
import { buildEvents } from "../worker-bank/src/activity.js";

const state = (places) => ({ setupComplete: true, users: [], activeBudgetId: "b", budgets: [{ id: "b", name: "Home", ...(places ? { places } : {}) }] });
const spots = { Kroger: [[33.2, -96.7, "Hwy 380"], [33.3, -96.7]] };

test("saved spots travel as one record each and come back the same", () => {
  const records = explode(state(spots), new Map());
  assert.equal([...records.values()].filter((r) => r.kind === "place" && r.budgetId === "b").length, 2);
  assert.deepEqual(assemble(records).budgets[0].places, spots);
});

test("Undo and an old backup keep the current spots", () => {
  assert.deepEqual(keepPlaces(state(spots), state()).budgets[0].places, spots);
  assert.equal("places" in keepPlaces(state(), state(spots)).budgets[0], false);
  const backup = { Aldi: [[1, 2]] };
  assert.deepEqual(keepPlaces(state(spots), state(backup), true).budgets[0].places, backup);
  assert.equal("places" in withPlaces(state(spots).budgets[0], {}), false);
});

test("old device-only spots join the budget without doubles", () => {
  const merged = mergeSpots({ Kroger: [[33.2, -96.7]] }, { Kroger: [[33.2001, -96.7]], Aldi: [[33.4, -96.7]] });
  assert.deepEqual(merged, { Kroger: [[33.2, -96.7]], Aldi: [[33.4, -96.7]] });
});

test("a spender adds spots but can't change someone else's", () => {
  const who = { member: { role: "member" }, access: { b: "spender" }, user: { id: "me" } };
  const rec = { id: "place:b:1,2:Aldi", kind: "place", budgetId: "b", body: "{}" };
  assert.equal(canWriteRecord(who, rec), true);
  assert.equal(canWriteRecord(who, rec, { created_by: "me" }), true);
  assert.equal(canWriteRecord(who, rec, { created_by: "other" }), false);
});

test("coordinates stay out of the activity log", () => {
  const landed = [{ id: "place:b:1,2:Aldi", kind: "place", budgetId: "b", body: JSON.stringify({ payee: "Aldi", lat: 1, lng: 2 }) }];
  assert.deepEqual(buildEvents({ session: { user: { id: "me" } }, landed, previousById: new Map() }), []);
});
