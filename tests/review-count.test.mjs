import test from "node:test";
import assert from "node:assert/strict";
import { howMany, owes } from "../js/guided/data.js";

test("Start and the review count alike, now and later", () => {
  const now = { tx: {} }, later = { alert: { kind: "merge" } }, over = { cat: {} }, alert = { alert: { kind: "cc" } };
  assert.equal(howMany([now, later, over, alert]), "3 now, 1 later");
  assert.equal(howMany([later]), "1 later");
  assert.equal(howMany([now]), "1 now");
});

test("a card's balance says which way it goes", () => {
  assert.equal(owes(126.87), "$126.87 owed");
  assert.equal(owes(-23.13), "$23.13 credit");
  assert.equal(owes(0), "$0.00 owed");
});
