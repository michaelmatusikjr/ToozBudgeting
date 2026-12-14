// Categories that spent more than was assigned in each of the last three full months, and the target to offer.
import { monthKey, prevMonth, round2 } from "./util.js";
import { spentByMonthCat, budgetStart } from "./calc.js";
import { goalFor, withGoalFrom } from "./goalhistory.js";

export const OVERRUN_MONTHS = 3;

/** The last full months, oldest first. The month in progress never counts: it isn't over yet. */
export function overrunWindow(today = monthKey()) {
  const out = [];
  let mk = prevMonth(today);
  for (let i = 0; i < OVERRUN_MONTHS; i++) { out.unshift(mk); mk = prevMonth(mk); }
  return out;
}

/**
 * Only "Same amount each month" targets and categories with no target: a savings or date target is
 * meant to be spent down, so spending more than one month's assignment is normal there.
 * A target already at or above the average means the gap was assigning, not the target, so no alert.
 */
export function overrunCategories(budget, today = monthKey()) {
  const start = budget && budgetStart(budget);
  if (!start) return [];
  const months = overrunWindow(today);
  if (months[0] < start) return [];
  const last = months[months.length - 1];
  const spent = spentByMonthCat(budget);
  const mb = budget.monthlyBudgets || {};
  const out = [];
  for (const cat of budget.categories || []) {
    if (cat.archived || cat.creditCardId) continue;
    const goal = goalFor(cat, today);
    const type = goal?.type || "";
    if (type && type !== "monthly") continue;
    if (cat.overrunSnooze && cat.overrunSnooze >= last) continue;
    // "Keep target": quiet until three new full months, all after that choice, run over again.
    if (cat.overrunKeep && cat.overrunKeep >= months[0]) continue;
    const rows = months.map((m) => ({
      month: m,
      assigned: round2(Number(mb[m]?.[cat.id] || 0)),
      spent: round2(Number(spent[m]?.[cat.id] || 0)),
    }));
    if (!rows.every((r) => r.spent > 0 && r.spent > r.assigned + 0.005)) continue;
    const avg = round2(rows.reduce((s, r) => s + r.spent, 0) / rows.length);
    const current = type === "monthly" ? round2(Number(goal.target || 0)) : 0;
    const suggested = Math.ceil(avg - 0.005);
    if (suggested <= current) continue;
    out.push({ cat, months: rows, avg, current, suggested, last });
  }
  return out;
}

/**
 * The category after a choice on the alert: a number raises the target, "keep" keeps it (quiet for three new months),
 * null is "Not now" (back when another month closes over). A raise counts from `today`'s month on.
 */
export function applyOverrun(cat, last, target = null, today = monthKey()) {
  const next = { ...cat, overrunSnooze: last };
  if (target === null) return next;
  if (target === "keep") return { ...next, overrunKeep: last };
  const now = goalFor(cat, today);
  return withGoalFrom(next, today, { ...(now?.type === "monthly" ? now : {}), type: "monthly", target: round2(target) });
}
