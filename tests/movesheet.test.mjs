import test from "node:test";
import assert from "node:assert/strict";
import { fundGoals } from "../js/mutate/assign.js";

globalThis.window ||= { addEventListener() {} };
globalThis.document ||= { documentElement: { style: { setProperty() {} } }, addEventListener() {}, body: {} };
globalThis.localStorage ||= { getItem: () => null, setItem() {}, removeItem() {} };
const { moveAmounts } = await import("../js/views/budget/movesheet.js");

test("destinations fill in tick order and never exceed the source", () => {
  const needs = new Map([["a", 30], ["b", 50]]);
  assert.deepEqual([...moveAmounts(new Map([["a", null], ["b", null]]), needs, 60)], [["a", 30], ["b", 30]]);
  assert.deepEqual([...moveAmounts(new Map([["c", null], ["a", 12.34]]), needs, 60)], [["c", 0], ["a", 12.34]]);
  assert.equal(moveAmounts(new Map([["a", 5]]), needs, -10).get("a"), 0);
});

test("several moves, one back to Ready to Assign, apply as one History entry", () => {
  const b = fundGoals({ monthlyBudgets: { "2026-12": { x: 100 } } }, "2026-12", [{ from: "x", to: null, amount: 10 }, { from: "x", to: "y", amount: 5 }]);
  assert.deepEqual(b.monthlyBudgets["2026-12"], { x: 85, y: 5 });
  assert.equal(b.moneyMoveLog.length, 1);
  assert.equal(b.moneyMoveLog[0].entries[0].to, "rta");
});
