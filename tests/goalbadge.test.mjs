import { test } from "node:test";
import assert from "node:assert/strict";
import { goalBadgeInfo } from "../js/goalbadge.js";
import { getGoalMetrics } from "../js/calc.js";

test("monthly goal: needed this month and progress", () => {
  const m = getGoalMetrics({ goal: { type: "monthly", target: 300 } }, 100, 100, "2026-12");
  assert.deepEqual(goalBadgeInfo(m, 100), { need: 200, progress: 1 / 3, complete: false });
});
test("savings goal: ring only, no amount", () => {
  const m = getGoalMetrics({ goal: { type: "savings", target: 1000 } }, 250, 0, "2026-12");
  const b = goalBadgeInfo(m, 0);
  assert.equal(b.need, 0); assert.equal(b.savings, true); assert.equal(b.progress, 0.25);
});
test("date goal: matches the banner's figure", () => {
  const m = getGoalMetrics({ goal: { type: "date", target: 120, targetDate: "2027-03" } }, 0, 0, "2026-12");
  assert.equal(goalBadgeInfo(m, 0).need, 30);
  assert.equal(goalBadgeInfo(null), null);
});

test("goal changes leave the note alone and move an old note log into their own list", async () => {
  const sh = await import("../js/goalnotes.js");
  const cat = { id: "c", note: "Buy in bulk\n\n--- Goal Changes ---\nNo goal → Monthly: $300.00 on Dec 12", goal: { type: "monthly", target: 300 } };
  assert.equal(sh.userNote(cat), "Buy in bulk");
  const list = sh.nextGoalChanges(cat, cat.goal, { type: "monthly", target: 350 });
  assert.equal(list.length, 2);
  assert.match(list[0].text, /No goal → Monthly: \$300\.00/);
  assert.match(list[1].text, /Monthly: \$300\.00 → Monthly: \$350\.00/);
});

test("category sheet goal line says where the goal stands", async () => {
  const { goalStatusLine } = await import("../js/goalbadge.js");
  assert.equal(goalStatusLine(null, 0), null);
  assert.equal(goalStatusLine({ type: "monthly", target: 100, budgeted: 40, needed: 60, underfunded: true }, 40), "Needs $60.00 more this month.");
  assert.equal(goalStatusLine({ type: "monthly", target: 100, budgeted: 100, needed: 0, underfunded: false }, 100), "Goal met for this month.");
  assert.match(goalStatusLine({ type: "date", target: 100, current: 10, expired: true, complete: false, onTrack: false, monthlyNeeded: 90 }, 0), /passed/);
});

test("a goal's month is named", async () => {
  const { describeGoal } = await import("../js/goalnotes.js");
  assert.equal(describeGoal({ type: "date", targetDate: "2027-09", target: 3000 }), "By September 2027: $3,000.00");
  assert.equal(describeGoal({ type: "date", target: 3000 }), "By ?: $3,000.00");
});
