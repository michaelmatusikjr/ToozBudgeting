import { test } from "node:test";
import assert from "node:assert/strict";
import { goalNeedOf, spareOf, fundSources, autoPicks, goalOrder } from "../js/fundone.js";
import { applyFunding, planGoalFunding, undoMove } from "../js/mutate.js";

const M = "2027-04";
const sortKey = (a, b) => (a.sort || 0) - (b.sort || 0);
const cat = (id, sort, goal) => ({ id, name: id, groupId: "g", sort, ...(goal ? { goal } : {}) });
const snapOf = (free, available, budgeted) => ({ free, available, budgeted });

test("need is what the monthly target still lacks", () => {
  const c = cat("rent", 0, { type: "monthly", target: 100 });
  assert.equal(goalNeedOf(c, snapOf(0, { rent: 40 }, { rent: 40 }), M), 60);
  assert.equal(goalNeedOf(c, snapOf(0, { rent: 100 }, { rent: 100 }), M), 0);
});

test("a monthly target only gives what is above its target; no goal gives everything", () => {
  assert.equal(spareOf(cat("a", 0, { type: "monthly", target: 50 }), 80, 80, M), 30);
  assert.equal(spareOf(cat("a", 0, { type: "monthly", target: 50 }), 80, 40, M), 0);
  assert.equal(spareOf(cat("b", 0), 80, 0, M), 80);
  assert.equal(spareOf(cat("s", 0, { type: "savings", target: 500 }), 80, 0, M), 80);
});

test("a date goal keeps enough to stay on track", () => {
  // $600 by 2027-07 (3 months left); 300 saved, 100 assigned this month: needs 100/month, so on track.
  const c = cat("trip", 0, { type: "date", target: 600, targetDate: "2027-07" });
  const x = spareOf(c, 300, 100, M);
  assert.equal(x, 0); // exactly on track: nothing spare
  const y = spareOf(c, 300, 200, M); // assigned 200: (3*200 - 600 + 300)/4 = 75
  assert.equal(y, 75);
});


const later = {
  categoryGroups: [{ id: "g", sort: 0 }],
  categories: [
    cat("target", 0, { type: "monthly", target: 100 }),
    cat("small", 1),
    cat("big", 2),
    cat("savings", 3, { type: "savings", target: 1000 }),
    cat("dateSoon", 4, { type: "date", target: 20, targetDate: "2027-06" }),
    cat("dateLate", 5, { type: "date", target: 20, targetDate: "2027-09" }),
    { ...cat("card", 6), creditCardId: "c1" },
  ],
  transactions: [],
  monthlyBudgets: {
    [M]: { small: 5, big: 50 },
    "2027-05": { small: 10, big: 40, savings: 90, dateSoon: 20, dateLate: 20, card: 99, target: 50 },
    "2027-06": { small: 5 },
  },
};

test("sources: later months by step then largest, this month's categories last, largest first and never auto", () => {
  const snap = snapOf(15, { small: 5, big: 50, target: 70 }, {});
  const src = fundSources(later, snap, M, new Set(["target"]));
  assert.deepEqual(src.map((s) => s.id), [null, "small@2027-06", "big@2027-05", "small@2027-05", "savings@2027-05", "dateLate@2027-05", "dateSoon@2027-05", "target@2027-05", "big", "small"]);
  assert.deepEqual(src.filter((s) => !s.auto).map((s) => s.id), ["big", "small"]);
});

test("auto picks only what adds money, and never a goal's own later money", () => {
  const src = fundSources(later, snapOf(15, { big: 50 }, {}), M, new Set(["target"]));
  assert.deepEqual(autoPicks([{ id: "target", need: 10 }], src), [null]);
  assert.deepEqual(autoPicks([{ id: "target", need: 30 }], src), [null, "small@2027-06", "big@2027-05"]);
  assert.ok(!autoPicks([{ id: "target", need: 9999 }], src).includes("target@2027-05"));
  assert.equal(planGoalFunding([{ id: "target", need: 30 }], [src.find((s) => s.id === "target@2027-05")]).moves.length, 0);
});

test("goals fill in the dragged order, else monthly in screen order, then date goals soonest first", () => {
  const cats = [later.categories[5], later.categories[4], later.categories[0]];
  const ids = (saved) => goalOrder(cats, M, saved, sortKey, later.categoryGroups).map((c) => c.id);
  assert.deepEqual(ids([]), ["target", "dateSoon", "dateLate"]);
  assert.deepEqual(ids(["dateLate"]), ["dateLate", "target", "dateSoon"]);
});

test("funding from a later month and this one is one step that undoes whole", () => {
  const next = applyFunding(later, M, [{ from: null, to: "target", amount: 15 }, { from: "big", fromMonth: "2027-05", to: "target", amount: 40 }, { from: "big", to: "target", amount: 5 }]);
  assert.equal(next.monthlyBudgets[M].target, 60);
  assert.equal(next.monthlyBudgets["2027-05"].big, 0);
  assert.equal(next.monthlyBudgets[M].big, 45);
  assert.equal(next.moneyMoveLog.length, 1);
  const back = undoMove(next, next.moneyMoveLog[0].id || next.moneyMoveLog[0].ts);
  assert.equal(back.monthlyBudgets[M].target, 0);
  assert.equal(back.monthlyBudgets["2027-05"].big, 40);
  assert.equal(back.monthlyBudgets[M].big, 50);
});
