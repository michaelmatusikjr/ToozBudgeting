// The fourth review's flaws (docs/flaw-review-3.md, "Fourth review").
import { test } from "node:test";
import assert from "node:assert/strict";
import * as M from "../js/mutate.js";
import { available } from "../js/calc.js";
import { payeeSuggestedCategory } from "../js/payees.js";
import { monthKey } from "../js/util.js";

const MK = monthKey(), DAY = `${MK}-01`;
function base() {
  let b = M.addAccount(M.normalizeBudget(M.freshBudgetShell("T", "u")), { name: "Checking", balance: 1000 });
  b = { ...b, categoryGroups: [...b.categoryGroups, { id: "g", name: "G" }] };
  for (const name of ["Food", "Trip"]) b = M.addCategory(b, { name, groupId: "g" }).budget;
  const [food, trip] = b.categories.map((c) => c.id);
  return { b, food, trip, chk: b.accounts[0].id };
}
const moved = () => {
  const x = base();
  const b = M.moveMoney(M.setAssigned(x.b, MK, x.food, 300), MK, x.food, x.trip, 100);
  return { ...x, b, entry: b.moneyMoveLog.at(-1) };
};

test("an archived or deleted category is not suggested, and comes back with it", () => {
  const { b: start, trip, chk } = base();
  const b = M.addTransaction(start, { accountId: chk, categoryId: trip, amount: 5, date: DAY, payee: "Kiosk" }).budget;
  const archived = M.archiveCategory(b, trip);
  assert.equal(payeeSuggestedCategory(archived, "Kiosk"), "");
  assert.equal(payeeSuggestedCategory(M.archiveCategory(archived, trip), "Kiosk"), trip);
  assert.equal(payeeSuggestedCategory({ ...b, categories: b.categories.filter((c) => c.id !== trip) }, "Kiosk"), "");
});

test("no History Undo once a category in the move is archived or deleted", () => {
  const { b, trip, entry } = moved();
  for (const after of [M.archiveCategory(b, trip), M.deleteCategory(b, trip)]) {
    assert.equal(M.canUndoMove(after, entry), false);
    assert.equal(M.undoMove(after, entry.id), after);
  }
});

test("History Undo is refused when the money was already used", () => {
  const { b: start, food, trip, chk, entry } = moved();
  assert.equal(M.undoOverspends(start, entry.id), null);
  const b = M.addTransaction(start, { accountId: chk, categoryId: trip, amount: 40, date: DAY, payee: "Hotel" }).budget;
  assert.deepEqual(M.undoOverspends(b, entry.id), { id: trip, month: MK });
  assert.equal(M.undoMove(b, entry.id), b);
  assert.equal(available(b, food, MK), 200);
});
