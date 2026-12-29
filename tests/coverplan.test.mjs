import { test } from "node:test";
import assert from "node:assert/strict";
import { coverMoves, coverSplit, overspent } from "../js/guided/coverplan.js";
import { transferMoney, undoMove } from "../js/mutate.js";
import { available } from "../js/calc.js";

const cat = (id) => ({ id, name: id, groupId: "g", rollover: "rollover" });
const spend = (id, categoryId, amount, date) => ({ id, type: "expense", accountId: "a", categoryId, amount, date });
const budget = {
  accounts: [{ id: "a", type: "checking", openingBalance: 0 }],
  creditCards: [],
  categories: [cat("rent"), cat("gas"), cat("fun")],
  categoryGroups: [{ id: "g", name: "G" }],
  transactions: [
    { id: "i", type: "income", accountId: "a", categoryId: "rta", amount: 5000, date: "2026-11-01" },
    spend("s1", "rent", 1, "2026-11-05"), spend("s2", "rent", 30, "2026-12-05"), spend("s3", "gas", 12.5, "2026-12-06"),
  ],
  monthlyBudgets: { "2026-12": { fun: 100 } },
};
const today = "2026-12";

test("each overspent category is listed once with all it takes to cover it", () => {
  assert.deepEqual(overspent(budget, today).map((o) => [o.id, o.need]).sort(), [["gas", 12.5], ["rent", 31]]);
  assert.deepEqual(coverSplit(budget, "rent", 11, today), [{ month: "2026-11", n: 1 }, { month: "2026-12", n: 10 }]);
});

test("covering from two sources leaves nothing overspent and undoes exactly", () => {
  const moves = coverMoves(budget, [{ id: "rent", n: 31 }, { id: "gas", n: 12.5 }], [{ id: "fun", month: today, n: 40 }, { id: null, month: today, n: 3.5 }], today);
  const after = transferMoney(budget, today, moves, "cover");
  assert.deepEqual(overspent(after, today), []);
  assert.equal(available(after, "fun", today), 60);
  const back = undoMove(after, after.moneyMoveLog.at(-1).id);
  assert.equal(available(back, "rent", today), -31);
  assert.equal(available(back, "fun", today), 100);
});
