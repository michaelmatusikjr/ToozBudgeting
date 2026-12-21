import { test } from "node:test";
import assert from "node:assert/strict";
import { learnPlace, nearbyPayee } from "../js/places.js";

const budget = { payees: [{ name: "KROGER #12", canonicalName: "Kroger" }] };
const at = (lat, lng = -96.7, accuracy = 20) => ({ lat, lng, accuracy });

test("one purchase teaches a spot, and only nearby", () => {
  const p = learnPlace({}, "Kroger", at(33.2));
  assert.equal(nearbyPayee(budget, p, at(33.2005)), "Kroger"); // ~55 m
  assert.equal(nearbyPayee(budget, p, at(33.202)), ""); // ~220 m
});

test("two stores close together fill nothing", () => {
  let p = learnPlace({}, "Kroger", at(33.2));
  p = learnPlace(p, "Starbucks", at(33.2003));
  assert.equal(nearbyPayee(budget, p, at(33.2001)), "");
});

test("merged names count as one store", () => {
  let p = learnPlace({}, "KROGER #12", at(33.2));
  p = learnPlace(p, "Kroger", at(33.2003));
  assert.equal(nearbyPayee(budget, p, at(33.2001)), "Kroger");
});

test("a vague fix is ignored, and a known spot isn't saved twice", () => {
  const p = learnPlace({}, "Kroger", at(33.2));
  assert.equal(learnPlace(p, "Kroger", at(33.2001)), p);
  assert.deepEqual(learnPlace({}, "Kroger", at(33.2, -96.7, 900)), {});
  assert.equal(nearbyPayee(budget, p, at(33.2, -96.7, 900)), "");
});
