import { test } from "node:test";
import assert from "node:assert/strict";
import { moveMoney, applyClawback, undoMove, canUndoMove } from "../js/mutate/assign.js";
import { moveRows, moveEntryOf, moveLabel } from "../js/movelog.js";

const base = () => ({ categories: [{ id: "a", name: "Rent" }, { id: "b", name: "Food" }], monthlyBudgets: { "2027-01": { a: 100, b: 0 }, "2027-02": { a: 50 } }, moneyMoveLog: [] });

test("a money move can be undone once from History", () => {
  const moved = moveMoney(base(), "2027-01", "a", "b", 30);
  const entry = moved.moneyMoveLog[0];
  assert.ok(entry.id);
  const back = undoMove(moved, entry.id);
  assert.deepEqual(back.monthlyBudgets["2027-01"], { a: 100, b: 0 });
  assert.equal(back.moneyMoveLog[0].undone, true);
  assert.equal(back.moneyMoveLog[1].type, "undo");
  assert.equal(canUndoMove(back, back.moneyMoveLog[0]), false);
  assert.equal(undoMove(back, entry.id), back);
});

test("freeing money from future months logs one line with every source, and undoes as one", () => {
  const plan = [{ month: "2027-02", categoryId: "a", categoryName: "Rent", amount: 50 }];
  const next = applyClawback(base(), "2027-01", plan, "b", 70);
  assert.equal(next.moneyMoveLog.length, 1);
  const entry = next.moneyMoveLog[0];
  assert.equal(entry.type, "cover-future");
  assert.deepEqual(entry.entries, [{ from: "rta", to: "b", amount: 20 }, { from: "a", fromMonth: "2027-02", to: "b", amount: 50 }]);
  assert.deepEqual(moveRows(next, entry).map((r) => `${r.from}>${r.to}`), ["Ready to Assign>Food", "Rent (Feb 2027)>Food"]);
  const back = undoMove(next, entry.id);
  assert.equal(back.monthlyBudgets["2027-01"].b, 0);
  assert.equal(back.monthlyBudgets["2027-02"].a, 50);
});

test("an Activity event's move line is found in its after field", () => {
  assert.equal(moveEntryOf(null), null);
  assert.equal(moveEntryOf('{"amount":5}'), null);
  assert.equal(moveEntryOf('{"type":"cover","month":"2027-01","entries":[{"from":"rta","to":"b","amount":5}]}').entries.length, 1);
  assert.equal(moveLabel("cover"), "Covered overspending");
});
