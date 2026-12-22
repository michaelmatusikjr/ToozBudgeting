// Funding goals: what a goal needs, where the money can come from, the starting picks and the fill order.
import { round2 } from "./util.js";
import { getGoalMetrics, available } from "./calc.js";
import { goalFor } from "./goalhistory.js";
import { planGoalFunding } from "./mutate/assign.js";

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
const room = (s) => s.amount - (s.keep || 0);

// Sources in the order money is taken. `auto` may be picked unasked: never this month's money.
export function fundSources(budget, snap, month, shortIds) {
  const usable = (budget.categories || []).filter((c) => !c.archived && !c.creditCardId);
  const out = [{ id: null, name: "Ready to Assign", amount: round2(Math.max(0, snap.free)), keep: 0, auto: true }];
  const mb = budget.monthlyBudgets || {};
  for (const mk of Object.keys(mb).filter((k) => k > month).sort().reverse()) {
    const later = usable.filter((c) => Number(mb[mk][c.id] || 0) > 0.005).map((c) => {
      const amount = round2(Number(mb[mk][c.id]));
      const spare = Math.min(amount, spareOf(c, available(budget, c.id, mk), amount, mk));
      const r = rank(c, mk);
      return { id: `${c.id}@${mk}`, catId: c.id, month: mk, name: c.name, amount, keep: round2(amount - spare), auto: true, r, due: r === 2 ? String(goalFor(c, mk).targetDate || "") : "" };
    });
    later.sort((a, b) => a.r - b.r || b.due.localeCompare(a.due) || room(b) - room(a));
    out.push(...later.map(({ r, due, ...s }) => s));
  }
  const now = usable.filter((c) => !shortIds.has(c.id) && Number(snap.available[c.id] || 0) > 0.005)
    .map((c) => ({ id: c.id, name: c.name, amount: round2(Number(snap.available[c.id])), keep: 0, auto: false }));
  return out.concat(now.sort((a, b) => b.amount - a.amount));
}

export function autoPicks(targets, sources) {
  const picked = [];
  let got = 0;
  for (const s of sources.filter((x) => x.auto)) {
    const plan = planGoalFunding(targets, [...picked, s]);
    const total = plan.moves.reduce((n, m) => n + m.amount, 0);
    if (total > got + 0.004) { picked.push(s); got = total; }
  }
  return picked.map((s) => s.id);
}

export function goalOrder(cats, month, saved, sortKey, groups) {
  const gpos = new Map([...groups].sort(sortKey).map((g, i) => [g.id, i]));
  const screen = (a, b) => (gpos.get(a.groupId) ?? 1e6) - (gpos.get(b.groupId) ?? 1e6) || sortKey(a, b);
  const at = (c) => saved.indexOf(c.id) + 1 || 1e6;
  const due = (c) => (goalFor(c, month)?.type === "date" ? String(goalFor(c, month).targetDate || "9999") : "");
  return [...cats].sort((a, b) => at(a) - at(b) || due(a).localeCompare(due(b)) || screen(a, b));
}
