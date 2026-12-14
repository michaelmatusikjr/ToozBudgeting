// A category's target month by month: a change counts from its month on, and earlier months keep the target they had.
import { describeGoal } from "./goalnotes.js";
import { monthKey, monthLabelShort } from "./util.js";

// The first entry starts at "" ("from the start"): it holds the target a category had before its first recorded change.
const START = "";

const same = (a, b) => JSON.stringify(a || null) === JSON.stringify(b || null);

/** The target that applies in month `mk`. A category with no history uses its one target for every month. */
export function goalFor(cat, mk) {
  const list = cat?.goalHistory;
  if (!list?.length || !mk) return cat?.goal || null;
  let pick = null;
  for (const e of list) if (e.month <= mk && (!pick || e.month >= pick.month)) pick = e;
  return pick ? pick.goal || null : cat.goal || null;
}

/**
 * The category with a target that counts from `month` on. Earlier months keep theirs, and a change already set
 * for a later month stays. `goal` stays the newest entry's target, for code and older app versions that read only it.
 */
export function withGoalFrom(cat, month, goal) {
  const next = goal?.type ? goal : null;
  if (same(goalFor(cat, month), next)) return cat;
  const list = (cat.goalHistory?.length ? cat.goalHistory : [{ month: START, goal: cat.goal || null }])
    .filter((e) => e.month !== month)
    .concat({ month, goal: next })
    .sort((a, b) => a.month.localeCompare(b.month));
  const kept = list.filter((e, i) => i === 0 || !same(e.goal, list[i - 1].goal));
  return { ...cat, goalHistory: kept, goal: kept[kept.length - 1].goal || null };
}

/** The month a target change made while viewing `viewMonth` counts from: never a past month. */
export const goalChangeMonth = (viewMonth, today = monthKey()) => (viewMonth < today ? today : viewMonth);

/** History lines for the Goal tab, newest first, e.g. "Monthly: $400.00 from Dec 2026". */
export function goalHistoryLines(cat) {
  const list = cat?.goalHistory || [];
  if (list.length < 2) return [];
  return list.map((e) => `${describeGoal(e.goal)} ${e.month === START ? "before that" : `from ${monthLabelShort(e.month)}`}`).reverse();
}
