import { test } from "node:test";
import assert from "node:assert/strict";
import { firstSteps, showFirstSteps } from "../js/firststeps.js";

const fresh = () => ({
  firstSteps: true, monthlyBudgets: {},
  transactions: [{ id: "s", subtype: "starting_balance", amount: 500 }],
  categories: [{ id: "c1", name: "Food" }],
});

test("a budget fresh from setup shows all three first steps open", () => {
  assert.deepEqual(firstSteps(fresh()), { assign: false, tx: false, goal: false, done: false });
  assert.equal(showFirstSteps(fresh()), true);
});

test("each step ticks on its own, and the card goes away when all are done or it's hidden", () => {
  const b = fresh();
  b.monthlyBudgets = { "2026-12": { c1: 100 } };
  assert.equal(firstSteps(b).assign, true);
  b.transactions.push({ id: "t1", amount: -5 });
  b.categories[0].goal = { type: "monthly", target: 100 };
  assert.equal(firstSteps(b).done, true);
  assert.equal(showFirstSteps(b), false);
  assert.equal(showFirstSteps({ ...fresh(), firstSteps: false }), false);
  assert.equal(showFirstSteps({ ...fresh(), firstSteps: undefined }), false, "older budgets never show it");
});
