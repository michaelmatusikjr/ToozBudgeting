import test from "node:test";
import assert from "node:assert/strict";
import { eventsSince, newestId, byOthers, othersMessage } from "../js/others.js";

const ev = (id, userId, person, source = "app") => ({ id, userId, person, source });

test("eventsSince pages until it reaches what was seen", async () => {
  const pages = [{ events: [ev(9), ev(8)], more: true, next: "8" }, { events: [ev(7), ev(6)], more: true, next: "6" }];
  let n = 0;
  const out = await eventsSince(async () => pages[n++], 6);
  assert.deepEqual(out.map((e) => e.id), [9, 8, 7]);
  assert.equal(n, 2);
  assert.equal(newestId(out, 6), 9);
});

test("own changes and bank syncs don't count", () => {
  const list = [ev(1, "me"), ev(2, "b", "Bo"), ev(3, null, "Bank sync", "bank")];
  assert.deepEqual(byOthers(list, "me").map((e) => e.id), [2]);
});

test("the message names one person, counts several", () => {
  assert.equal(othersMessage([ev(1, "b", "Bo")]), "Bo made 1 change");
  assert.equal(othersMessage([ev(1, "b", "Bo"), ev(2, "b", "Bo")]), "Bo made 2 changes");
  assert.equal(othersMessage([ev(1, "b", "Bo"), ev(2, "c", "Cy"), ev(3, "c", "Cy")]), "2 users made 3 changes to the budget");
});
