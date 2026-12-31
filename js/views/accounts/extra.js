// Account pieces the Guide and full app share: reconcile marks, a card's extra.
import { h } from "../../ui.js";
import { fmt } from "../../util.js";
import { makePayment } from "../../cardextra.js";
import { withUndo } from "../budget/move.js";

const AGES = { today: ["Today", "Reconciled today"], week: ["Past week", "Reconciled in the past week"], old: ["Over a week", "Not reconciled in over a week"] };

/** The check or "!" for when an account was last reconciled. CSS draws the glyph, so names read as plain text. */
export const recMark = (age) => h("i", { class: `rec-mark ${age}`, role: "img", "aria-label": AGES[age][1], title: AGES[age][1] });

export const recKey = () => h("div", { class: "rec-key" }, ...Object.entries(AGES).map(([age, [label]]) =>
  h("span", {}, h("i", { class: `rec-mark ${age}`, "aria-hidden": "true" }), label)));

export function extraLine(extra, move) {
  const say = h("span", { text: `${fmt(extra)} more than you owe` });
  return move ? h("button", { type: "button", class: "acc-extra", onclick: move }, say, h("b", { text: "Move it ›" })) : h("p", { class: "acc-extra" }, say);
}

export function fixPayment(ctx, { pays: [card, bank] }) {
  if (!ctx.readOnly()) withUndo(ctx, "Made it a card payment", () => ctx.updateBudget((b) => makePayment(b, card, bank), { op: { action: "transaction-edited", label: "Made cash back a card payment" } }));
}
