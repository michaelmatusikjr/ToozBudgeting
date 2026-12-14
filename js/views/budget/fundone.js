// Fund one short goal: the Fund goals sheet for a single category, opened with the money already picked.
import { toast } from "../../ui.js";
import { fmt, monthLabel } from "../../util.js";
import { budgetSnapshot } from "../../calc.js";
import { fundGoals } from "../../mutate.js";
import { goalNeedOf, oneGoalSources, startPicks } from "../../fundone.js";
import { sortKey } from "./shared.js";
import { undoToast } from "./move.js";
import { openAllocate } from "./allocate.js";

export function openFundGoal(ctx, cat) {
  const month = ctx.month;
  const budget = ctx.budget();
  const snap = budgetSnapshot(budget, month);
  const need = goalNeedOf(cat, snap, month);
  if (need < 0.005) { toast(`${cat.name}'s goal is funded this month`); return; }
  const sources = oneGoalSources(budget, snap, month, cat.id, sortKey);
  openAllocate({
    title: `Fund ${cat.name} · ${monthLabel(month)}`,
    targets: [{ id: cat.id, name: cat.name, need }],
    sources,
    pickSources: startPicks(sources, need),
    keepStart: new Map(sources.map((s) => [s.id, s.keep])),
    targetHead: "Short of goal",
    targetInfo: "What this goal still needs this month. Slide it down to give it less.",
    sourceInfo: "Ready to Assign first, then categories with no goal, savings goals, date goals (latest due first) and monthly targets last. A category with a date goal or monthly target keeps enough to stay on track; slide to change that. Credit card payments and other short goals aren't listed.",
    empty: "Nothing has money to give right now. Assign money first.",
    applyLabel: "Move",
    onApply: (moves, total) => {
      ctx.updateBudget((b) => fundGoals(b, month, moves), { op: { action: "move", label: `Funded ${cat.name} with ${fmt(total)}` } });
      undoToast(ctx, `Moved ${fmt(total)} to ${cat.name}`);
    },
  });
}
