import test from "node:test";
import assert from "node:assert/strict";
import { goalFor, withGoalFrom, goalChangeMonth, goalHistoryLines } from "../js/goalhistory.js";
import { getGoalMetrics, available } from "../js/calc.js";
import { computeMonthAssignments } from "../js/mutate/assign.js";
import { applyOverrun, overrunCategories } from "../js/overrun.js";

const m300 = { type: "monthly", target: 300 };
const m400 = { type: "monthly", target: 400 };

test("a category with no history uses its one target every month", () => {
  const cat = { id: "g", goal: m300 };
  assert.deepEqual(goalFor(cat, "2020-01"), m300);
  assert.deepEqual(goalFor(cat, "2030-01"), m300);
});

test("a change counts from its month on; earlier months keep the old target", () => {
  const cat = withGoalFrom({ id: "g", goal: m300 }, "2026-12", m400);
  assert.deepEqual(goalFor(cat, "2026-11"), m300);
  assert.deepEqual(goalFor(cat, "2026-12"), m400);
  assert.deepEqual(goalFor(cat, "2027-05"), m400);
  assert.deepEqual(cat.goal, m400);
  assert.deepEqual(goalHistoryLines(cat), ["Monthly: $400.00 from Dec 2026", "Monthly: $300.00 before that"]);
});

test("changing twice in one month keeps one entry, and changing back removes it", () => {
  let cat = withGoalFrom({ id: "g", goal: m300 }, "2026-12", m400);
  cat = withGoalFrom(cat, "2026-12", { type: "monthly", target: 450 });
  assert.equal(cat.goalHistory.length, 2);
  cat = withGoalFrom(cat, "2026-12", m300);
  assert.equal(cat.goalHistory.length, 1);
  assert.deepEqual(goalFor(cat, "2027-01"), m300);
  assert.deepEqual(goalHistoryLines(cat), []);
});

test("an unchanged target leaves the category as it was; removing one is history too", () => {
  const cat = { id: "g", goal: m300 };
  assert.equal(withGoalFrom(cat, "2026-12", { ...m300 }), cat);
  const off = withGoalFrom(cat, "2026-12", null);
  assert.equal(off.goal, null);
  assert.deepEqual(goalFor(off, "2026-11"), m300);
  assert.equal(goalFor(off, "2026-12"), null);
});

test("a change set for a later month stays when this month changes", () => {
  let cat = withGoalFrom({ id: "g", goal: m300 }, "2027-03", { type: "monthly", target: 500 });
  cat = withGoalFrom(cat, "2026-12", m400);
  assert.deepEqual(goalFor(cat, "2026-11"), m300);
  assert.deepEqual(goalFor(cat, "2027-01"), m400);
  assert.equal(goalFor(cat, "2027-03").target, 500);
});

test("a change made while a past month is in view counts from this month", () => {
  assert.equal(goalChangeMonth("2026-09", "2026-12"), "2026-12");
  assert.equal(goalChangeMonth("2027-02", "2026-12"), "2027-02");
});

test("goal math and Auto-Assign use each month's own target", () => {
  const cat = withGoalFrom({ id: "g", name: "Groceries", groupId: "x", goal: m300 }, "2026-12", m400);
  assert.equal(getGoalMetrics(cat, 0, 300, "2026-11").underfunded, false);
  assert.equal(getGoalMetrics(cat, 0, 300, "2026-12").needed, 100);
  const budget = {
    accounts: [{ id: "chk", name: "Checking", balance: 0 }], creditCards: [], categoryGroups: [{ id: "x", name: "Bills" }],
    categories: [cat], monthlyBudgets: {},
    transactions: [{ id: "inc", type: "income", accountId: "chk", amount: 2000, date: "2026-11-01", payee: "Job", categoryId: "rta" }],
  };
  const nov = computeMonthAssignments(budget, "2026-11", {}, undefined);
  assert.equal(nov.assignments.find((a) => a.categoryId === "g")?.amount, 300);
  const dec = computeMonthAssignments(budget, "2026-12", {}, undefined);
  assert.equal(dec.assignments.find((a) => a.categoryId === "g")?.amount, 400);
  assert.ok(available(budget, "g", "2026-12") >= 0);
});

test("raising a target from the ran-over alert keeps earlier months as they were", () => {
  const cat = { id: "g", name: "Groceries", goal: m300 };
  const raised = applyOverrun(cat, "2026-11", 450, "2026-12");
  assert.deepEqual(goalFor(raised, "2026-11"), m300);
  assert.equal(goalFor(raised, "2026-12").target, 450);
  assert.deepEqual(overrunCategories({ categories: [raised] }, "2026-12"), []);
});
