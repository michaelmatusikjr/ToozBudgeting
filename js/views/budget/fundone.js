// Fund one short goal: the Fund goals sheet for a single category, opened with the money already picked.
import { toast } from "../../ui.js";
import { fmt, monthLabel, round2 } from "../../util.js";
import { budgetSnapshot, globalFree } from "../../calc.js";
import { applyClawback } from "../../mutate.js";
import { goalNeedOf, oneGoalSources, startPicks, movesToSteps } from "../../fundone.js";
import { sortKey } from "./shared.js";
import { undoToast } from "./move.js";
import { openAllocate } from "./allocate.js";

export function openFundGoal(ctx, cat) {
  const month = ctx.month;
  const budget = ctx.budget();
  const snap = budgetSnapshot(budget, month);
  const need = goalNeedOf(cat, snap, month);
  if (need < 0.005) { toast(`${cat.name}'s goal is funded this month`); return; }
  const sources = oneGoalSources(budget, snap, month, cat.id, sortKey)
    .map((s) => (s.month ? { ...s, name: `${s.name} · ${monthLabel(s.month)}` } : s));
  openAllocate({
    title: `Fund ${cat.name} · ${monthLabel(month)}`,
    targets: [{ id: cat.id, name: cat.name, need }],
    sources,
    pickSources: startPicks(sources, need),
    keepStart: new Map(sources.map((s) => [s.id, s.keep])),
    targetHead: "Short of goal",
    targetInfo: "What this goal still needs this month. Slide it down to give it less.",
    sourceInfo: "Ready to Assign first, then money already assigned in later months, furthest month first. Within a month: categories with no goal, savings goals, date goals (latest due first), then monthly targets. A category with a date goal or monthly target keeps enough to stay on track in its month; slide to change that.",
    empty: "Ready to Assign is empty and nothing is assigned in later months.",
    applyLabel: "Move",
    onApply: (moves) => {
      const { steps, total } = movesToSteps(moves, sources);
      const old = Number(ctx.budget().monthlyBudgets?.[month]?.[cat.id] || 0);
      const next = applyClawback(ctx.budget(), month, steps, cat.id, round2(old + total));
      // Money freed in a later month must reach this month's Ready to Assign; never leave it below zero.
      if (globalFree(next, month) < -0.005) { toast("That would leave Ready to Assign below zero, so nothing moved. Pick less."); return; }
      ctx.updateBudget((b) => applyClawback(b, month, steps, cat.id, round2(Number(b.monthlyBudgets?.[month]?.[cat.id] || 0) + total)),
        { op: { action: "move", label: `Funded ${cat.name} with ${fmt(total)}` } });
      undoToast(ctx, `Moved ${fmt(total)} to ${cat.name}`);
    },
  });
}
