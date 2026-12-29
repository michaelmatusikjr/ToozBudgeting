import { test } from "node:test";
import assert from "node:assert/strict";
import { pourSources, pourTake, pourMoves, RTA } from "../js/guided/pourplan.js";

const cat = (id, goal) => ({ id, name: id, groupId: "g", ...(goal ? { goal } : {}) });
const budget = {
  accounts: [{ id: "a", type: "checking", openingBalance: 0 }],
  categories: [cat("plain"), cat("save", { type: "savings", target: 900 }), cat("rent", { type: "monthly", target: 500 }), cat("food", { type: "monthly", target: 900 }), cat("now")],
  categoryGroups: [{ id: "g", name: "G" }],
  transactions: [{ id: "t", type: "income", accountId: "a", categoryId: "rta", amount: 5000, date: "2026-12-01" }],
  monthlyBudgets: {
    "2026-12": { now: 70 },
    "2027-01": { plain: 10, rent: 500 },
    "2027-02": { rent: 100, food: 300, save: 40, plain: 20 },
  },
};

test("money comes from Ready to Assign, then the furthest month: no goal, savings, the rest largest first", () => {
  const list = pourSources(budget, "2026-12", "2026-12");
  assert.deepEqual(list.map((s) => s.key), [RTA, "plain@2027-02", "save@2027-02", "food@2027-02", "rent@2027-02", "plain@2027-01", "rent@2027-01", "now"]);
  assert.equal(list.at(-1).auto, false);
});

test("funding a later month takes this month's money as coming from this month", () => {
  const list = pourSources(budget, "2027-01", "2026-12");
  assert.equal(list.find((s) => s.key === "now").fromMonth, "2026-12");
  assert.ok(!list.some((s) => s.fromMonth === "2027-01"));
});

test("hand-slid sources give first; this month's are never picked unasked; no source gives more than it has", () => {
  const sources = [{ key: "a", amount: 100, auto: true }, { key: "b", amount: 50, auto: true }, { key: "c", amount: 80, auto: false }];
  assert.deepEqual(pourTake(200, sources), { take: { a: 100, b: 50 }, short: 50 });
  assert.deepEqual(pourTake(120, sources, { c: 500 }), { take: { c: 80, a: 40 }, short: 0 });
  assert.deepEqual(pourTake(120, sources, { a: 0 }), { take: { b: 50 }, short: 70 });
});

test("moves add up to what each destination gets", () => {
  const sources = [{ key: RTA, catId: null }, { key: "x@m", catId: "x", fromMonth: "2027-01" }];
  const moves = pourMoves([{ id: "rent", amount: 60 }, { id: "food", amount: 50 }], sources, { [RTA]: 80, "x@m": 30 });
  assert.deepEqual(moves, [
    { from: null, to: "rent", amount: 60 },
    { from: null, to: "food", amount: 20 },
    { from: "x", fromMonth: "2027-01", to: "food", amount: 30 },
  ]);
});

test("covering an earlier month: this month's money is listed once and never picked unasked", () => {
  const list = pourSources(budget, "2026-11", "2026-12");
  assert.deepEqual(list.filter((s) => s.catId === "now").map((s) => [s.key, s.fromMonth, s.auto]), [["now", "2026-12", false]]);
  assert.equal(list[0].amount, pourSources(budget, "2026-12", "2026-12")[0].amount);
});
