// The one header line under the Budget month: money assigned ahead, or that every goal is funded.
import { h, art } from "../../ui.js";
import { fmt, monthKey } from "../../util.js";
import { budgetSnapshot } from "../../calc.js";
import { underfundedGoalCats } from "./shared.js";

/** Always returns a line of the same height, so the list below never moves between months. */
export function budgetHeadline(ctx, ahead) {
  const budget = ctx.budget();
  const parts = [];
  if (ahead > 0.001) {
    parts.push(h("span", { class: "hdr-future" }, art("calendar"), ` ${fmt(ahead)} assigned in future months`));
  } else if ((budget.categories || []).some((c) => c.goal && !c.archived)
    && !underfundedGoalCats(budget, budgetSnapshot(budget, ctx.month, monthKey()), ctx.month).length) {
    parts.push(h("span", { text: "All goals funded" }));
  }
  return h("div", { class: "hdr-ahead" }, ...parts);
}
