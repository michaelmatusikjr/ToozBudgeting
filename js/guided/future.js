// Guided funding of later months: pick a month, then fund its goals or put money in one category.
import { toast, openAmountPad } from "../ui.js";
import { fmt, monthKey, monthLabel, nextMonth, round2 } from "../util.js";
import { budgetSnapshot, monthAccessible } from "../calc.js";
import { goalNeedOf } from "../fundone.js";
import { moveMoney } from "../mutate.js";
import { undoToast } from "../views/budget/move.js";
import { openFunding } from "../views/budget/fund.js";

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

function assign(ctx, month, cat) {
  openAmountPad({ title: `Add to ${cat.name}, ${monthLabel(month)}`, value: 0, onCommit: (n) => {
    const amount = round2(n);
    if (!(amount > 0)) return;
    const { free } = budgetSnapshot(ctx.budget(), month, monthKey());
    if (amount > free + 0.005) { toast(`Only ${fmt(Math.max(0, free))} is in Ready to Assign`); return; }
    const label = `Assigned ${fmt(amount)} to ${cat.name} for ${monthLabel(month)}`;
    ctx.updateBudget((b) => moveMoney(b, month, null, cat.id, amount), { op: { action: "move", label } });
    undoToast(ctx, label);
  } });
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
        need > 0.005 && { label: "Fund its goals", run: () => openFunding(ctx, { month: p.m }) },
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
      picks: s.cats.filter((c) => c.groupId === g.id && !c.creditCardId).map((c) => ({ label: c.name, small: catNote(snap, c, p.m), run: () => assign(ctx, p.m, c) })),
    };
  },

  catmonths(ctx, s, p) {
    const c = s.cats.find((x) => x.id === p.cat);
    if (!c) return null;
    return {
      tab: "Later months",
      kicker: c.name,
      title: "Which month?",
      say: `${fmt(s.snap.free)} is ready to assign.`,
      picks: laterMonths(s.budget, s.month).map((m) => ({ label: monthLabel(m), small: catNote(monthInfo(s.budget, m).snap, c, m), run: () => assign(ctx, m, c) })),
    };
  },
};

