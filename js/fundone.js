// Funding one short goal: its need, its sources in order, and the starting picks.
import { round2 } from "./util.js";
import { getGoalMetrics, available } from "./calc.js";
import { goalFor } from "./goalhistory.js";

export function goalNeedOf(cat, snap, month) {
  const m = getGoalMetrics(cat, Number(snap.available[cat.id] || 0), Number(snap.budgeted[cat.id] || 0), month);
  if (!m || m.complete) return 0;
  if (m.type === "monthly") return round2(Math.max(0, m.needed));
  if (m.type === "date" && !m.onTrack) return round2(Math.max(0, m.monthlyNeeded - Number(snap.budgeted[cat.id] || 0)));
  return 0;
}

// A monthly target or date goal keeps enough to stay met in its month.
export function spareOf(cat, avail, budgeted, month) {
  const g = goalFor(cat, month);
  const a = Math.max(0, avail);
  if (g?.type === "monthly") return round2(Math.min(a, Math.max(0, budgeted - (g.target || 0))));
  if (g?.type === "date" && g.targetDate) {
    const m = getGoalMetrics(cat, avail, budgeted, month);
    if (!m) return round2(a);
    // x lowers assigned and available: on track while b - x >= (target - avail + x) / monthsLeft.
    const onTrack = (m.monthsLeft * budgeted - (g.target || 0) + avail) / (m.monthsLeft + 1);
    const done = m.complete ? avail - (g.target || 0) : 0;
    return round2(Math.min(a, Math.max(0, onTrack, done)));
  }
  return round2(a);
}

const rank = (cat, mk) => ({ savings: 1, date: 2, monthly: 3 }[goalFor(cat, mk)?.type] || 0);

// Free up money's order: furthest month first; within it no goal, savings, date (latest due first), monthly.
export function oneGoalSources(budget, snap, month, targetId, sortKey) {
  const pos = new Map();
  [...(budget.categoryGroups || [])].sort(sortKey).forEach((g, gi) =>
    (budget.categories || []).filter((c) => c.groupId === g.id).sort(sortKey).forEach((c, ci) => pos.set(c.id, gi * 1e4 + ci)));
  const mb = budget.monthlyBudgets || {};
  const months = Object.keys(mb).filter((mk) => mk > month).sort().reverse();
  const out = [{ id: null, name: "Ready to Assign", amount: round2(Math.max(0, snap.free)), keep: 0 }];
  for (const mk of months) {
    const cats = (budget.categories || []).filter((c) => !c.archived && !c.creditCardId && c.id !== targetId && Number(mb[mk][c.id] || 0) > 0.005);
    cats.sort((a, b) => {
      const r = rank(a, mk) - rank(b, mk);
      if (r) return r;
      if (rank(a, mk) === 2) {
        const d = String(goalFor(b, mk).targetDate || "").localeCompare(String(goalFor(a, mk).targetDate || ""));
        if (d) return d;
      }
      return (pos.get(a.id) ?? 1e9) - (pos.get(b.id) ?? 1e9);
    });
    for (const c of cats) {
      const amount = round2(Number(mb[mk][c.id]));
      const spare = Math.min(amount, spareOf(c, available(budget, c.id, mk), amount, mk));
      out.push({ id: `${c.id}@${mk}`, catId: c.id, month: mk, name: c.name, amount, keep: round2(amount - spare) });
    }
  }
  return out;
}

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

export function movesToSteps(moves, sources) {
  const byId = new Map(sources.map((s) => [s.id, s]));
  const steps = [];
  let total = 0;
  for (const m of moves) {
    total = round2(total + m.amount);
    const s = m.from ? byId.get(m.from) : null;
    if (s) steps.push({ month: s.month, categoryId: s.catId, categoryName: s.name, amount: round2(m.amount) });
  }
  return { steps, total };
}
