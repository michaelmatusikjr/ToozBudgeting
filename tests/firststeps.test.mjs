import { test } from "node:test";
import assert from "node:assert/strict";
import { firstSteps, showFirstSteps } from "../js/firststeps.js";
import { finishWizard } from "../js/mutate.js";
import { explode, assemble } from "../js/store.js";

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

// The flag once got lost on save (store header and normalizeBudget both dropped it), so setup never showed the card.
function setupState() {
  const b = finishWizard({ name: "T", accounts: [{ id: "chk", name: "Checking", balance: 1000 }], creditCards: [], groups: [{ id: "g1", name: "Everyday" }], categories: [{ id: "c1", groupId: "g1", name: "Groceries" }] });
  return { sv: 1, setupComplete: true, activeBudgetId: b.id, activeUserId: null, users: [], budgets: [b] };
}

test("a budget made with setup still shows First steps after it is saved and loaded", () => {
  assert.equal(showFirstSteps(assemble(explode(setupState())).budgets[0]), true);
});

test("hidden First steps stay hidden, and older budgets don't gain them, after a reload", () => {
  const state = setupState();
  state.budgets[0] = { ...state.budgets[0], firstSteps: false };
  assert.equal(assemble(explode(state)).budgets[0].firstSteps, undefined);
  delete state.budgets[0].firstSteps;
  assert.equal(assemble(explode(state)).budgets[0].firstSteps, undefined);
});
