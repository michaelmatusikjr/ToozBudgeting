import test from "node:test";
import assert from "node:assert/strict";
import { neutralIndex, slotOf, wheelPos, selectedAt, slotPlace, DRAG_STEP, SPACING } from "../js/arc.js";

test("the menu opens with nothing selected", () => {
  for (const n of [1, 4, 5, 6]) assert.equal(selectedAt(n, wheelPos(n, 0)), -1);
});

test("moving the thumb turns the wheel one item per step, both ways, and stops at the ends", () => {
  const n = 5; // Group, Category, Transaction | (empty) | Goals, Assign
  assert.equal(neutralIndex(n), 3);
  assert.equal(selectedAt(n, wheelPos(n, -DRAG_STEP)), 3, "thumb up: the item below (Goals)");
  assert.equal(selectedAt(n, wheelPos(n, -2 * DRAG_STEP)), 4, "Assign");
  assert.equal(selectedAt(n, wheelPos(n, -20 * DRAG_STEP)), 4, "clamped at the bottom item");
  assert.equal(selectedAt(n, wheelPos(n, DRAG_STEP)), 2, "thumb down: the item above (Transaction)");
  assert.equal(selectedAt(n, wheelPos(n, 20 * DRAG_STEP)), 0, "clamped at the top item");
  assert.equal(selectedAt(n, wheelPos(n, DRAG_STEP * 0.4)), -1, "a small wobble keeps it empty");
});

test("items are evenly spaced around the empty middle slot", () => {
  const n = 5, s = neutralIndex(n);
  const ys = [0, 1, 2, 3, 4].map((i) => slotPlace(slotOf(i, n), s).y);
  assert.deepEqual(ys, [-3, -2, -1, 1, 2].map((k) => k * SPACING));
  assert.ok(slotPlace(s, s).inset > slotPlace(0, s).inset, "the middle bulges in from the edge");
});
