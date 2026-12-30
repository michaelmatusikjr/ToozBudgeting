// Fund goals: the one sheet behind Auto-Assign and the goal rings, then what to do with leftovers.
import { h, btn, openSheet, toast } from "../../ui.js";
import { fmt, monthKey, monthLabel, nextMonth, round2 } from "../../util.js";
import { budgetSnapshot, available, globalFree } from "../../calc.js";
import { goalFor } from "../../goalhistory.js";
import { applyFunding } from "../../mutate.js";
import { goalNeedOf, fundSources, autoPicks, goalOrder } from "../../fundone.js";
import { sortKey, underfundedGoalCats } from "./shared.js";
import { undoToast } from "./move.js";
import { openAllocate } from "./allocate.js";

/** The goals still short in a month, in fill order. */
function shortGoals(ctx, month) {
  const budget = ctx.budget();
  const snap = budgetSnapshot(budget, month, monthKey());
  const cats = underfundedGoalCats(budget, snap, month).filter((c) => goalNeedOf(c, snap, month) > 0.005);
  return goalOrder(cats, month, ctx.ui.goalFundOrder || [], sortKey, budget.categoryGroups || [])
    .map((c) => ({ id: c.id, name: c.name, need: goalNeedOf(c, snap, month) }));
}

export function openAuto(ctx) {
  if (shortGoals(ctx, ctx.month).length) openFunding(ctx, { month: ctx.month });
  else if (!openLeftover(ctx, ctx.month)) toast("Goals are funded this month");
}

export function openFundGoal(ctx, cat) {
  if (!shortGoals(ctx, ctx.month).some((t) => t.id === cat.id)) { toast(`${cat.name}'s goal is funded this month`); return; }
  openFunding(ctx, { month: ctx.month, only: cat.id });
}

export function openFunding(ctx, { month, only }) {
  const budget = ctx.budget();
  const targets = shortGoals(ctx, month);
  const snap = budgetSnapshot(budget, month, monthKey());
  const sources = fundSources(budget, snap, month, new Set(targets.map((t) => t.id))).map((s) => ({
    ...s,
    tag: s.month ? monthLabel(s.month) : "",
    group: s.month ? `Already assigned to ${monthLabel(s.month)}` : s.id === null ? "" : "Left in other categories this month",
  }));
  openAllocate({
    title: `Fund goals · ${monthLabel(month)}`,
    targets,
    sources,
    pickTargets: only ? [only] : undefined,
    autoPick: (ticked) => autoPicks(ticked, sources),
    keepStart: new Map(sources.map((s) => [s.id, s.keep])),
    reorder: true,
    onReorder: (ids) => { ctx.ui.goalFundOrder = ids; },
    targetHead: "Short of goal",
    targetInfo: "Tick the goals to fund. Each gets what it still needs this month, filling from the top. Slide a goal down to give it less; the rest goes to the next goal.",
    sourceInfo: "Ready to Assign first, then money already assigned in later months, furthest month first. Within a month: categories with no goal, savings goals, date goals (latest due first), then monthly targets, the largest first. A date goal or monthly target keeps enough to stay on track. This month's categories are used only if you tick them.",
    empty: "Nothing has money to give right now. Assign money first.",
    applyLabel: "Fund",
    onApply: (moves, total) => {
      const byId = new Map(sources.map((s) => [s.id, s]));
      const steps = moves.map((m) => {
        const s = m.from ? byId.get(m.from) : null;
        return { from: s ? s.catId || s.id : null, fromMonth: s?.month, to: m.to, amount: m.amount };
      });
      // Money freed in a later month must reach Ready to Assign; never leave it below zero.
      if (globalFree(applyFunding(ctx.budget(), month, steps), month) < -0.005) { toast("That would leave Ready to Assign below zero, so nothing moved. Pick less."); return; }
      ctx.updateBudget((b) => applyFunding(b, month, steps, true), { op: { action: "move", label: `Funded goals with ${fmt(total)}` } });
      undoToast(ctx, `Moved ${fmt(total)} to your goals`);
      if (!shortGoals(ctx, month).length) openLeftover(ctx, month);
    },
  });
}

function savingsShort(ctx, month) {
  const budget = ctx.budget();
  return (budget.categories || []).filter((c) => !c.archived && goalFor(c, month)?.type === "savings")
    .map((c) => ({ id: c.id, name: c.name, need: round2((goalFor(c, month).target || 0) - available(budget, c.id, month)) }))
    .filter((t) => t.need > 0.005);
}

/** Asked once a month's goals are all funded and money is left. False when there is nothing to offer. */
function openLeftover(ctx, month) {
  const left = globalFree(ctx.budget(), month);
  if (!(left > 0.005)) return false;
  const savings = savingsShort(ctx, month);
  const next = nextMonth(month);
  const ahead = shortGoals(ctx, next).length > 0;
  if (!savings.length && !ahead) return false;
  const sheet = openSheet({
    title: `${fmt(left)} left over`,
    body: (host) => {
      host.append(h("p", { class: "lede" }, `${monthLabel(month)}'s goals are funded. What should the other `, h("strong", { text: fmt(left) }), " do?"));
      const pick = (label, kind, go) => host.append(btn(label, { kind, block: true, onClick: () => { sheet.close(); go?.(); } }));
      if (savings.length) pick("Put it toward savings goals", "primary good", () => openSavings(ctx, month));
      if (ahead) pick(`Start on ${monthLabel(next)}'s goals`, savings.length ? "ghost" : "primary good", () => openFunding(ctx, { month: next }));
      pick("Leave it in Ready to Assign", "ghost");
    },
  });
  return true;
}

function openSavings(ctx, month) {
  openAllocate({
    title: "Fund savings goals",
    targets: savingsShort(ctx, month),
    sources: [{ id: null, name: "Ready to Assign", amount: round2(Math.max(0, globalFree(ctx.budget(), month))) }],
    targetHead: "Savings goals",
    targetInfo: "Tick the savings goals to fund. Each gets what it still needs, filling from the top. Slide a goal down to give it less.",
    sourceInfo: "Only what is left in Ready to Assign. Slide to keep some of it unassigned.",
    empty: "Ready to Assign is empty.",
    applyLabel: "Fund",
    onApply: (moves, total) => {
      ctx.updateBudget((b) => applyFunding(b, month, moves, true), { op: { action: "move", label: `Funded savings goals with ${fmt(total)}` } });
      undoToast(ctx, `Moved ${fmt(total)} to savings goals`);
    },
  });
}
