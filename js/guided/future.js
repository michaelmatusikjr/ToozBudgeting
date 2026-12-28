// Guided funding of later months.
import { fmt, monthKey, monthLabel, nextMonth, round2 } from "../util.js";
import { budgetSnapshot, monthAccessible } from "../calc.js";
import { goalNeedOf } from "../fundone.js";
import { startMove } from "./pour.js";

/** Later months that are open, nearest first. */
export function laterMonths(budget, today = monthKey(), max = 6) {
  const out = [];
  for (let m = nextMonth(today); out.length < max && monthAccessible(budget, m, today); m = nextMonth(m)) out.push(m);
  return out;
}

function monthInfo(budget, month) {
  const snap = budgetSnapshot(budget, month, monthKey());
  const need = round2((budget.categories || []).filter((c) => !c.archived).reduce((n, c) => n + Math.max(0, goalNeedOf(c, snap, month)), 0));
  return { snap, need };
}

const catNote = (snap, c, month) => {
  const need = goalNeedOf(c, snap, month);
  return need > 0.005 ? `needs ${fmt(need)}` : `${fmt(Number(snap.budgeted[c.id] || 0))} assigned`;
};

export const FUTURE = {
  months(ctx, s) {
    const months = laterMonths(s.budget, s.month);
    return {
      tab: "Later months",
      title: "Which month?",
      say: "A month opens once the one before it has money in it.",
      picks: months.map((m) => {
        const { need } = monthInfo(s.budget, m);
        return { label: monthLabel(m), small: need > 0.005 ? `goals need ${fmt(need)}` : "goals funded", to: { id: "month", m } };
      }),
    };
  },

  month(ctx, s, p) {
    const { snap, need } = monthInfo(s.budget, p.m);
    return {
      tab: monthLabel(p.m),
      kicker: `${monthLabel(p.m)} · Ready to Assign`,
      title: fmt(snap.free),
      warn: snap.free < -0.005,
      say: need > 0.005 ? `Its goals still need ${fmt(need)}.` : "Its goals are funded.",
      picks: s.ro ? [] : [
        need > 0.005 && { label: "Fund its goals", run: () => startMove(ctx, { mode: "fund", month: p.m }) },
        { label: "Add to one category", to: { id: "mgroups", m: p.m } },
      ],
    };
  },

  mgroups: (ctx, s, p) => ({
    tab: "Category",
    title: "What's it for?",
    picks: s.groups.filter((g) => s.cats.some((c) => c.groupId === g.id && !c.creditCardId))
      .map((g) => ({ label: g.name, to: { id: "mgroup", m: p.m, group: g.id } })),
  }),

  mgroup(ctx, s, p) {
    const { snap } = monthInfo(s.budget, p.m);
    const g = s.groups.find((x) => x.id === p.group);
    if (!g) return null;
    return {
      tab: g.name,
      kicker: `${monthLabel(p.m)} · ${fmt(snap.free)} to assign`,
      title: g.name,
      picks: s.cats.filter((c) => c.groupId === g.id && !c.creditCardId).map((c) => ({ label: c.name, small: catNote(snap, c, p.m), run: () => startMove(ctx, { mode: "fund", month: p.m, to: c.id }) })),
    };
  },

};

