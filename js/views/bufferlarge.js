// Large purchases, each counted toward days of buffer or left out, for Insights and the Guide.
import { h } from "../ui.js";
import { largeSpends } from "../insights.js";
import { setBufferChoice } from "../mutate.js";
import { displayName } from "../payees.js";
import { fmt } from "../util.js";
import { withUndo } from "./budget/move.js";

const day = (key) => new Date(`${key}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" });

export function largeSummary(list) {
  const asks = list.filter((t) => !t.buffer).length;
  const out = list.filter((t) => t.buffer === "out").length;
  return asks ? `${asks} to check` : out ? `${out} left out` : "All counted";
}

export function largeList(ctx, repaint) {
  const budget = ctx.budget();
  const choose = (t, name, choice) => {
    if (t.buffer === choice) return;
    const label = choice === "out" ? `Left ${name} (${fmt(t.amount)}) out of days of buffer` : `Counted ${name} (${fmt(t.amount)}) in days of buffer`;
    withUndo(ctx, "Saved", () => ctx.updateBudget((b) => setBufferChoice(b, t.id, choice), { op: { action: "transaction-edited", label } }));
    repaint();
  };
  return largeSpends(budget).map((t) => {
    const name = displayName(budget, t.originalPayee || t.payee) || "No payee";
    const state = t.buffer === "out" ? "Left out" : t.buffer === "in" ? "Counted" : "Counted until you choose";
    const option = (choice, text) => h("button", { type: "button", class: t.buffer === choice ? "on" : "", "aria-pressed": String(t.buffer === choice), text, onclick: () => choose(t, name, choice) });
    return h("div", { class: "ins-big", "data-txid": t.id },
      h("div", { class: "ins-big-top" }, h("b", { text: name }), h("span", { text: fmt(t.amount) })),
      h("small", { text: `${day(t.date)} · ${state}` }),
      ctx.readOnly() ? null : h("div", { class: "ins-seg", role: "group", "aria-label": `${name} in days of buffer` }, option("in", "Count it"), option("out", "Leave out")));
  });
}
