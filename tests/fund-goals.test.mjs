import { test } from "node:test";
import assert from "node:assert/strict";
import { planGoalFunding, fundGoals } from "../js/mutate.js?v=1111";

test("fills goals in order from sources in order, and reports what is still short", () => {
  const plan = planGoalFunding(
    [{ id: "rent", need: 100 }, { id: "food", need: 50 }],
    [{ id: null, amount: 80 }, { id: "fun", amount: 40 }],
  );
  assert.deepEqual(plan.moves, [
    { from: null, to: "rent", amount: 80 },
    { from: "fun", to: "rent", amount: 20 },
    { from: "fun", to: "food", amount: 20 },
  ]);
  assert.deepEqual(plan.funded, { rent: 100, food: 20 });
  assert.equal(plan.short, 30);
});

test("a category is never its own source", () => {
  const plan = planGoalFunding([{ id: "a", need: 10 }], [{ id: "a", amount: 50 }]);
  assert.equal(plan.moves.length, 0);
  assert.equal(plan.short, 10);
});

test("fundGoals moves the money as one step and logs it", () => {
  const b = { categories: [], monthlyBudgets: { "2027-04": { fun: 40 } }, moneyMoveLog: [] };
  const next = fundGoals(b, "2027-04", [{ from: null, to: "rent", amount: 80 }, { from: "fun", to: "rent", amount: 20 }]);
  assert.deepEqual(next.monthlyBudgets["2027-04"], { fun: 20, rent: 100 });
  assert.equal(next.moneyMoveLog.length, 1);
  assert.deepEqual(next.moneyMoveLog[0].entries.map((e) => e.from), ["rta", "fun"]);
  assert.equal(fundGoals(b, "2027-04", []), b);
});
