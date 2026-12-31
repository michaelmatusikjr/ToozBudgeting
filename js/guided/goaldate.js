// Old goal dates.
import { monthKey } from "../util.js";
import { goalFor } from "../goalhistory.js";
import { applyExpiredGoalResolutions } from "../mutate.js";
import { withUndo } from "../views/budget/move.js";

export function newGoalDate(ctx, c) {
  const { target } = goalFor(c, monthKey());
  ctx.guideTo({ id: "cgoalcheck", cat: c.id, d: { type: "date", target, date: "" }, one: true });
}

export const dropGoal = (ctx, c) => withUndo(ctx, "Goal removed", () => ctx.updateBudget((b) => applyExpiredGoalResolutions(b, { [c.id]: "remove" })));
