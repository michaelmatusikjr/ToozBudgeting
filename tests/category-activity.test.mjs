import test from "node:test";
import assert from "node:assert/strict";
import { catMoves, catActivity } from "../js/movelog.js";

const budget = { moneyMoveLog: [
  { id: "1", ts: "2026-12-01T15:00:00Z", type: "assign", month: "2026-12", entries: [{ from: "rta", to: "a", amount: 100 }] },
  { id: "2", ts: "2026-12-10T15:00:00Z", type: "move", month: "2026-12", entries: [{ from: "a", to: "b", amount: 30 }] },
  { id: "3", ts: "2026-12-11T15:00:00Z", type: "cover-future", month: "2026-12", entries: [{ from: "a", fromMonth: "2027-01", to: "b", amount: 5 }] },
] };

test("moves count only in the month they changed", () => {
  assert.deepEqual(catMoves(budget, "a", "2026-12").map((m) => m.amount), [100, -30]);
  assert.deepEqual(catMoves(budget, "a", "2027-01").map((m) => m.amount), [-5]);
});

test("running balance ends at what is available and keeps a day's moves first", () => {
  const rows = [{ tx: { date: "2026-12-10" }, amount: -20 }];
  const { lines, start } = catActivity(rows, catMoves(budget, "a", "2026-12"), 65);
  assert.deepEqual(lines.map((l) => [l.amount, l.balance]), [[-20, 65], [-30, 85], [100, 115]]);
  assert.equal(start, 15);
});
