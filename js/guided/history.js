// Guide past months and activity.
import { h, openPad } from "../ui.js";
import { fmt, fmtSigned, monthKey, monthLabel } from "../util.js";
import { friendlyDate } from "../friendly.js";
import { commitAssigned } from "../views/budget/render.js";
import { budgetHistoryData, spentByCategory } from "../views/budget/history.js";
import { categoryHistoryData } from "../views/budget/cathistory.js";
import { activityCard, filterCard } from "./activity.js";
import { big, row, who } from "./cards.js";
import { signedAmount } from "../txInfo.js";
import { fact, say as none, sub } from "./parts.js";

export { activityOf } from "./activity.js";

const day = (text) => h("h2", { class: "gd-day", text });

/** A month row per entry, newest first, under a heading for each year. */
const byYear = (rows, one, head) => [...rows].reverse().flatMap((r, i, all) => {
  const year = r.month.slice(0, 4);
  return [year === all[i - 1]?.month.slice(0, 4) ? null : day(head(year, rows.filter((x) => x.month.startsWith(year)))), one(r)];
}).filter(Boolean);
const total = (rows, key) => rows.reduce((n, r) => n + r[key], 0);

// ---------- screens ----------

export const HISTORY = {
  past(ctx, s) {
    const today = monthKey();
    const rows = budgetHistoryData(ctx.budget(), today).filter((r) => r.month <= today);
    return {
      tab: "Past months",
      title: "Past months",
      say: "What you spent each month.",
      body: byYear(rows,
        (r) => h("button", { type: "button", class: "gd-row", onclick: () => ctx.guideTo({ id: "pastmonth", month: r.month }) },
          h("span", {}, h("b", { text: monthLabel(r.month) }), r.month === today ? h("small", { text: `This month · ${fmt(s.snap.free)} to assign` }) : null),
          h("span", { class: "gd-amt", text: fmt(r.spent) })),
        (year, mine) => `${year} · ${fmt(total(mine, "spent"))} spent`),
      links: [{ label: "Your whole year, by category", to: { id: "year", y: today.slice(0, 4) } }],
    };
  },

  pastmonth(ctx, s, p) {
    const r = budgetHistoryData(s.budget).find((x) => x.month === p.month);
    if (!r) return null;
    const cats = spentByCategory(s.budget, p.month).map(([id, n]) => ({ c: (s.budget.categories || []).find((c) => c.id === id), n }));
    return {
      tab: monthLabel(p.month),
      kicker: "Month",
      title: monthLabel(p.month),
      body: [big(`${fmt(r.spent)} spent`),
        r.starting ? fact(["Starting money", fmt(r.starting)]) : null,
        fact(["Income", fmt(r.income)]),
        fact(["Assigned", fmt(r.budgeted)]),
        p.month === monthKey() ? fact(["Ready to assign", fmt(s.snap.free)]) : null,
        cats.length ? sub("By category") : null,
        ...cats.map(({ c, n }) => (!c ? fact(["No category", fmt(n)]) : row(ctx, { id: "cathist", cat: c.id }, c.name, c.archived ? "Archived" : null, fmt(n)))),
      ].filter(Boolean),
      links: s.ro ? [] : [{ label: "Change what was assigned", to: { id: "massign", m: p.month } }],
    };
  },

  massign(ctx, s, p) {
    const assigned = s.budget.monthlyBudgets?.[p.m] || {};
    return {
      tab: "Assigned",
      tight: true,
      kicker: monthLabel(p.m),
      title: "What was assigned",
      body: (s.budget.categories || []).filter((c) => !c.archived).map((c) => h("button", { type: "button", class: "gd-row", onclick: () => openPad({
        title: c.name, value: Number(assigned[c.id] || 0), allowNegative: true, onCommit: (n) => { commitAssigned(ctx, c, p.m, n); ctx.render(); } }) },
      h("span", { text: c.name }), h("span", { class: "gd-amt", text: fmt(Number(assigned[c.id] || 0)) }))),
    };
  },

  cathist(ctx, s, p) {
    const all = s.budget.categories || [];
    const of = p.group ? (s.budget.categoryGroups || []).find((g) => g.id === p.group) : all.find((c) => c.id === p.cat);
    if (!of) return null;
    // Archived categories stay in a group's history so past months still add up.
    const ids = p.group ? all.filter((c) => c.groupId === of.id).map((c) => c.id) : [of.id];
    const rows = categoryHistoryData(s.budget, ids).filter((r) => r.month <= monthKey());
    return {
      tab: "History",
      kicker: "History",
      title: of.name,
      say: "Spent each month, with what was assigned and left.",
      body: byYear(rows,
        (r) => h("button", { type: "button", class: "gd-row", onclick: () => ctx.guideTo({ id: "catmonth", cat: p.cat, group: p.group, month: r.month }) },
          h("span", {}, h("b", { text: monthLabel(r.month) }), h("small", { text: `Assigned ${fmt(r.assigned)} · Left ${fmt(r.available)}` })),
          h("span", { class: "gd-amt", text: fmt(r.spent) })),
        (year, mine) => `${year} · ${fmt(total(mine, "spent"))} spent`),
    };
  },

  /** One category's (or group's) month: its figures and only its transactions. */
  catmonth(ctx, s, p) {
    const all = s.budget.categories || [];
    const of = p.group ? (s.budget.categoryGroups || []).find((g) => g.id === p.group) : all.find((c) => c.id === p.cat);
    if (!of) return null;
    const ids = new Set(p.group ? all.filter((c) => c.groupId === of.id).map((c) => c.id) : [of.id]);
    const r = categoryHistoryData(s.budget, [...ids]).find((x) => x.month === p.month);
    if (!r) return null;
    const mine = (s.budget.transactions || []).filter((t) => String(t.date).startsWith(p.month) && t.categoryConfirmed !== false && (t.splits?.length ? t.splits.some((x) => ids.has(x.categoryId)) : ids.has(t.categoryId)))
      .reverse().sort((a, b) => b.date.localeCompare(a.date));
    // A split shows only the part that belongs here.
    const amount = (t) => (t.splits?.length ? fmtSigned(-t.splits.filter((x) => ids.has(x.categoryId)).reduce((n, x) => n + Number(x.amount), 0)) : signedAmount(s.budget, t));
    return {
      tab: monthLabel(p.month),
      kicker: of.name,
      title: monthLabel(p.month),
      body: [big(`${fmt(r.spent)} spent`),
        fact(["Assigned", fmt(r.assigned)]),
        fact(["Left", fmt(r.available)]),
        mine.length ? sub("Transactions") : none("No transactions this month."),
        ...mine.map((t) => row(ctx, { id: "tx", tx: t.id }, who(s.budget, t), friendlyDate(t.date), amount(t))),
      ],
    };
  },

  activity: activityCard,
  actfilter: filterCard,
};
