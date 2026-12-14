// Funding one short goal: what it needs, where the money comes from (in order), and the sheet's starting picks.
import { round2 } from "./util.js";
import { getGoalMetrics } from "./calc.js";
import { goalFor } from "./goalhistory.js";

/** What a short goal still needs this month (same rule as the goals banner's total). */
export function goalNeedOf(cat, snap, month) {
  const m = getGoalMetrics(cat, Number(snap.available[cat.id] || 0), Number(snap.budgeted[cat.id] || 0), month);
  if (!m || m.complete) return 0;
  if (m.type === "monthly") return round2(Math.max(0, m.needed));
  if (m.type === "date" && !m.onTrack) return round2(Math.max(0, m.monthlyNeeded - Number(snap.budgeted[cat.id] || 0)));
  return 0;
}

/**
 * How much a category can give while its own monthly target or date goal stays met (taking money lowers both
 * its assigned and its available). No goal and savings goals can give everything, as in Free up money.
 */
export function spareOf(cat, avail, budgeted, month) {
  const g = goalFor(cat, month);
  const a = Math.max(0, avail);
  if (g?.type === "monthly") return round2(Math.min(a, Math.max(0, budgeted - (g.target || 0))));
  if (g?.type === "date" && g.targetDate) {
    const m = getGoalMetrics(cat, avail, budgeted, month);
    if (!m) return round2(a);
    const n = m.monthsLeft;
    const onTrack = (n * budgeted - (g.target || 0) + avail) / (n + 1);
    const done = m.complete ? avail - (g.target || 0) : 0;
    return round2(Math.min(a, Math.max(0, onTrack, done)));
  }
  return round2(a);
}

// Same order as Free up money: no goal, savings, date goals (latest due first), monthly targets last.
const rank = (cat, month) => ({ savings: 1, date: 2, monthly: 3 }[goalFor(cat, month)?.type] || 0);

/** Ready to Assign, then this month's categories with money, in the order they give it. */
export function oneGoalSources(budget, snap, month, targetId, sortKey) {
  const groups = [...(budget.categoryGroups || [])].sort(sortKey);
  const pos = new Map();
  groups.forEach((g, gi) => (budget.categories || []).filter((c) => c.groupId === g.id).sort(sortKey).forEach((c, ci) => pos.set(c.id, gi * 1e4 + ci)));
  const cats = (budget.categories || []).filter((c) => {
    if (c.archived || c.creditCardId || c.id === targetId) return false;
    if (Number(snap.available[c.id] || 0) <= 0.005) return false;
    return goalNeedOf(c, snap, month) < 0.005; // other short goals keep their money
  });
  cats.sort((a, b) => {
    const r = rank(a, month) - rank(b, month);
    if (r) return r;
    if (rank(a, month) === 2) {
      const d = String(goalFor(b, month).targetDate || "").localeCompare(String(goalFor(a, month).targetDate || ""));
      if (d) return d;
    }
    return (pos.get(a.id) ?? 1e9) - (pos.get(b.id) ?? 1e9);
  });
  const rta = { id: null, name: "Ready to Assign", amount: round2(Math.max(0, snap.free)), keep: 0 };
  return [rta].concat(cats.map((c) => {
    const amount = round2(Number(snap.available[c.id] || 0));
    const spare = spareOf(c, amount, Number(snap.budgeted[c.id] || 0), month);
    return { id: c.id, name: c.name, amount, keep: round2(amount - spare) };
  }));
}

/** The sources ticked at the start: from the top down, just enough to cover `need`. */
export function startPicks(sources, need) {
  const picked = [];
  let left = round2(need);
  for (const s of sources) {
    if (left < 0.005) break;
    const give = round2(Math.max(0, s.amount - (s.keep || 0)));
    if (give < 0.005) continue;
    picked.push(s.id);
    left = round2(left - Math.min(give, left));
  }
  return picked;
}
