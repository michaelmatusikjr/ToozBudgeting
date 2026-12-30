// A pop-up shown once in the first days of a month: last month's assigned, spent and top categories.
import { h, openSheet } from "../../ui.js";
import { fmt, monthKey, prevMonth, monthLabel } from "../../util.js";
import { budgetSnapshot } from "../../calc.js";
import { deviceGet, deviceSet } from "../../store.js";

// Kept on this device as well: a phone on an older version drops the budget's own mark.
const seenKey = (budget) => `monthCard:${budget.id}`;

export async function maybeOpenMonthReview(ctx) {
  const budget = ctx.budget();
  const now = new Date();
  const month = monthKey(now);
  const last = prevMonth(month);
  if (ctx.readOnly() || ctx.month !== month || now.getDate() > 5 || budget.monthCardSeen === month || ctx.ui.monthReviewOpen) return;
  // The past-date goals sheet goes first; this one waits for a later paint.
  if (ctx.ui.expiredGoalsOpen || document.querySelector(".scrim")) return;
  if (await deviceGet(seenKey(budget)) === month) return;
  if (ctx.nav !== "budget" || ctx.budget() !== budget || ctx.month !== month || ctx.ui.monthReviewOpen || document.querySelector(".scrim")) return;
  const snap = budgetSnapshot(budget, last);
  const cats = (budget.categories || []).filter((c) => !c.archived);
  const spend = cats.filter((c) => !c.creditCardId).map((c) => ({ c, v: Number(snap.activity[c.id] || 0) })).filter((x) => x.v > 0.005).sort((a, b) => b.v - a.v);
  if (!spend.length) return;
  const spent = spend.reduce((s, x) => s + x.v, 0);
  const assigned = cats.reduce((s, c) => s + Number(snap.budgeted[c.id] || 0), 0);
  const line = (k, v) => h("div", { class: "mc-line" }, h("span", { text: k }), h("strong", { text: v }));
  ctx.ui.monthReviewOpen = true;
  queueMicrotask(() => openSheet({
    title: `${monthLabel(last)} in review`,
    onClose: () => {
      ctx.ui.monthReviewOpen = false;
      deviceSet(seenKey(budget), month);
      if (ctx.budget()?.id === budget.id) ctx.updateBudget((b) => ({ ...b, monthCardSeen: month }), { undo: false });
    },
    body: h("div", null,
      line("Assigned", fmt(assigned)),
      line("Spent", fmt(spent)),
      ...spend.slice(0, 3).map((x, i) => line(`${i + 1}. ${x.c.name}`, fmt(x.v)))),
  }));
}
