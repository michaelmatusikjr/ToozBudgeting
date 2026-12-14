import { test } from "node:test";
import assert from "node:assert/strict";
import { goalNeedOf, spareOf, oneGoalSources, startPicks } from "../js/fundone.js";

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

test("sources: Ready to Assign, then no goal, savings, date (latest due first), monthly; skips cards and short goals", () => {
  const budget = {
    categoryGroups: [{ id: "g", sort: 0 }],
    categories: [
      cat("target", 0, { type: "monthly", target: 100 }),
      cat("monthly", 1, { type: "monthly", target: 10 }),
      cat("dateSoon", 2, { type: "date", target: 10, targetDate: "2027-05" }),
      cat("dateLate", 3, { type: "date", target: 10, targetDate: "2027-12" }),
      cat("savings", 4, { type: "savings", target: 1000 }),
      cat("plain", 5),
      { ...cat("card", 6), creditCardId: "c1" },
      cat("short", 7, { type: "monthly", target: 500 }),
      cat("empty", 8),
    ],
  };
  const av = { monthly: 30, dateSoon: 20, dateLate: 20, savings: 40, plain: 25, card: 99, short: 50, empty: 0 };
  const bud = { monthly: 30, dateSoon: 20, dateLate: 20, short: 50 };
  const src = oneGoalSources(budget, snapOf(15, av, bud), M, "target", sortKey);
  assert.deepEqual(src.map((s) => s.id), [null, "plain", "savings", "dateLate", "dateSoon", "monthly"]);
  assert.equal(src.find((s) => s.id === "monthly").keep, 10);
  assert.equal(src.find((s) => s.id === "plain").keep, 0);
});

test("start picks: Ready to Assign alone when it covers the goal, else just enough from the top down", () => {
  const src = [{ id: null, amount: 100, keep: 0 }, { id: "a", amount: 50, keep: 0 }, { id: "b", amount: 50, keep: 50 }, { id: "c", amount: 50, keep: 0 }];
  assert.deepEqual(startPicks(src, 60), [null]);
  assert.deepEqual(startPicks(src, 120), [null, "a"]);
  assert.deepEqual(startPicks(src, 170), [null, "a", "c"]);
  assert.deepEqual(startPicks([{ id: null, amount: 0, keep: 0 }, { id: "a", amount: 50, keep: 0 }], 20), ["a"]);
});
