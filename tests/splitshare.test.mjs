import { test } from "node:test";
import assert from "node:assert/strict";
import { dragSplit, shareSplit } from "../js/splitshare.js";

const amounts = (lines) => lines.map((l) => l.amount);

test("dragging a bar moves the others, in whole dollars, cents on one", () => {
  const lines = [{ amount: 89.13 }, { amount: 0 }];
  dragSplit(89.13, lines, lines[1], 29.4);
  assert.deepEqual(amounts(lines), [60.13, 29]);
  dragSplit(89.13, lines, lines[1], 89);
  assert.deepEqual(amounts(lines), [0, 89.13]);
});

test("a typed amount stays put", () => {
  const lines = [{ amount: 20.5, typed: true }, { amount: 30 }, { amount: 0 }];
  dragSplit(90, lines, lines[2], 40);
  assert.deepEqual(amounts(lines), [20.5, 29.5, 40]);
  dragSplit(90, lines, lines[2], 500);
  assert.deepEqual(amounts(lines), [20.5, 0, 69.5]);
});

test("untyped lines share what is left in their proportions", () => {
  const lines = [{ amount: 40 }, { amount: 20 }, { amount: 30, typed: true }];
  shareSplit(120.01, lines);
  assert.deepEqual(amounts(lines), [60.01, 30, 30]);
  const fresh = [{ amount: 0 }, { amount: 0 }];
  shareSplit(9.99, fresh);
  assert.deepEqual(amounts(fresh), [5.99, 4]);
});
