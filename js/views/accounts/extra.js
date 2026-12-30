// The line on a card's page, Guide and full app, when more is set aside than the card owes.
import { h } from "../../ui.js";
import { fmt } from "../../util.js";
import { makePayment } from "../../cardextra.js";
import { withUndo } from "../budget/move.js";

export function extraLine(extra, move) {
  const say = h("span", { text: `${fmt(extra)} more than you owe` });
  return move ? h("button", { type: "button", class: "acc-extra", onclick: move }, say, h("b", { text: "Move it ›" })) : h("p", { class: "acc-extra" }, say);
}

export function fixPayment(ctx, { pays: [card, bank] }) {
  if (!ctx.readOnly()) withUndo(ctx, "Made it a card payment", () => ctx.updateBudget((b) => makePayment(b, card, bank), { op: { action: "transaction-edited", label: "Made cash back a card payment" } }));
}
