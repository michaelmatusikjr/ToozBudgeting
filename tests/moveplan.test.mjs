import { test } from "node:test";
import assert from "node:assert/strict";
import { autoMonths, autoRows, nextAuto, held, monthsFor, moveChoices, moveList, RTA } from "../js/guided/moveplan.js";
import { transferMoney, undoMove } from "../js/mutate.js";

const cat = (id, goal) => ({ id, name: id, groupId: "g", rollover: "rollover", ...(goal ? { goal } : {}) });
const budget = {
  accounts: [{ id: "a", type: "checking", openingBalance: 0 }],
  creditCards: [],
  categories: [cat("over"), cat("rent", { type: "monthly", target: 500 }), cat("fun"), cat("save", { type: "savings", target: 900 })],
  categoryGroups: [{ id: "g", name: "G" }],
  transactions: [
    { id: "i", type: "income", accountId: "a", categoryId: "rta", amount: 5000, date: "2026-11-01" },
    { id: "s", type: "expense", accountId: "a", categoryId: "over", amount: 40, date: "2026-11-05" },
  ],
  monthlyBudgets: { "2026-12": { fun: 100 }, "2027-01": { fun: 30, save: 20 } },
};
const today = "2026-12";

test("moving to: overspent oldest month first, then underfunded, then the rest, each once", () => {
  const g = moveChoices(budget, "to", ["fun"], today);
  assert.deepEqual(g.map((x) => x.rows.map((r) => `${r.id}@${r.month}`)), [["over@2026-11"], ["rent@2026-12"], ["save@2026-12"], [`${RTA}@2026-12`]]);
});

test("taking from: Ready to Assign, this month, then later months", () => {
  const g = moveChoices(budget, "from", [], today);
  assert.deepEqual(g.map((x) => x.rows.map((r) => `${r.id}@${r.month}`)), [[`${RTA}@2026-12`], ["fun@2026-12"], ["save@2027-01"]]);
});

test("a later month gives only what it was assigned", () => {
  assert.equal(held(budget, "fun", "2027-01", today), 30);
  assert.equal(held(budget, "fun", "2026-12", today), 100);
});

test("a move across months lands on both sides and undoes exactly", () => {
  const moves = moveList("from", { id: "over", month: "2026-11" }, [{ id: "fun", month: "2027-01", n: 30 }, { id: RTA, month: today, n: 10 }]);
  const after = transferMoney(budget, today, moves);
  assert.equal(after.monthlyBudgets["2026-11"].over, 40);
  assert.equal(after.monthlyBudgets["2027-01"].fun, 0);
  const back = undoMove(after, after.moneyMoveLog.at(-1).id);
  assert.equal(back.monthlyBudgets["2026-11"].over, 0);
  assert.equal(back.monthlyBudgets["2027-01"].fun, 30);
});

test("a past month never gives, and receives only where it was overspent", () => {
  assert.equal(held(budget, "fun", "2026-11", today), 0);
  assert.deepEqual(monthsFor(budget, "over", true, today).slice(0, 2), ["2026-11", "2026-12"]);
  assert.equal(monthsFor(budget, "over", false, today)[0], "2026-12");
  assert.equal(monthsFor(budget, "fun", true, today)[0], "2026-12");
});

test("money already spent in a later month cannot be taken from this one", () => {
  const spent = { ...budget, transactions: [...budget.transactions, { id: "j", type: "expense", accountId: "a", categoryId: "fun", amount: 120.11, date: "2027-01-03" }] };
  assert.equal(held(spent, "fun", "2026-12", today), 9.89);
});

test("auto-assign fills this month's goals while the money lasts, then finds the next month", () => {
  const by = { saved: [], sortKey: () => 0 };
  const rows = autoRows(budget, today, 200, [], by, today);
  assert.deepEqual(rows.map((r) => [r.id, r.n]), [["rent", 200], ["save", 0]]);
  const full = [{ id: "rent", month: today, n: 500, want: 500 }, { id: "save", month: today, n: 0, want: 0 }];
  const next = nextAuto(budget, full, 800, by, today);
  assert.equal(next.month, "2027-01");
  assert.deepEqual(next.rows.map((r) => r.id), ["rent"]);
  // After a saved month, that month isn't offered again even if a goal there was left short.
  assert.equal(nextAuto(budget, [], 800, by, today, today).month, "2027-01");
});

test("the month menu runs one month past the last with money assigned, with what goals still need", () => {
  assert.deepEqual(autoMonths(budget, today), [{ month: "2026-12", need: 500 }, { month: "2027-01", need: 500 }, { month: "2027-02", need: 500 }]);
});
