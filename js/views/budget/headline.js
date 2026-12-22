// The one header line under the Budget month: goals short this month and money assigned ahead.
import { h, art } from "../../ui.js";
import { fmt, monthKey } from "../../util.js";
import { budgetSnapshot } from "../../calc.js";
import { openFundGoals } from "./sheets.js";
import { totalGoalNeeded, underfundedGoalCats } from "./shared.js";

/** Always returns a line of the same height, so the list below never moves between months. */
export function budgetHeadline(ctx, ahead) {
  const budget = ctx.budget();
  const snap = budgetSnapshot(budget, ctx.month, monthKey());
  const short = underfundedGoalCats(budget, snap, ctx.month);
  const parts = [];
  if (short.length) {
    const text = `${short.length} goal${short.length === 1 ? " needs" : "s need"} ${fmt(totalGoalNeeded(short, snap, ctx.month))}`;
    // With no money anywhere to fund from, say what to do first instead of opening an empty sheet.
    const shortIds = new Set(short.map((c) => c.id));
    const canFund = snap.free > 0.005 || (budget.categories || []).some((c) => !c.archived && !c.creditCardId && !shortIds.has(c.id) && (snap.available[c.id] || 0) > 0.005);
    parts.push(canFund && !ctx.readOnly()
      ? h("button", { type: "button", class: "hdr-goals", text: `${text} · Fund ›`, onclick: () => openFundGoals(ctx) })
      : h("span", { class: "hdr-goals", text: canFund ? text : `${text}. Assign money first.` }));
  }
  if (ahead > 0.001) {
    parts.push(h("span", { class: "hdr-future" }, art("calendar"), ` ${fmt(ahead)} ${short.length ? "ahead" : "assigned in future months"}`));
  }
  if (!parts.length && (budget.categories || []).some((c) => c.goal && !c.archived)) parts.push(h("span", { text: "All goals funded" }));
  return h("div", { class: "hdr-ahead" }, ...parts);
}
