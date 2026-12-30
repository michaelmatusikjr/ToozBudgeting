// Small pieces shared by Guide list cards.
import { h, btn } from "../ui.js";
import { art } from "../art.js";
import { isLocked } from "../mutate.js";
import { storeOf } from "./storelinks.js";

export const amt = (value) => h("span", { class: /^[−+-]?\$?\d/.test(value || "") ? "gd-amt" : "gd-amt words", text: value ? `${value}\u00a0›` : "›" });
export const row = (label, value, run, hint) => h("button", { type: "button", class: "gd-row", onclick: run },
  hint ? h("span", {}, h("b", { text: label }), h("small", { text: hint })) : h("span", { text: label }),
  amt(value));
export const swRow = (label, hint, on, run, off = false) => h("button", { type: "button", class: "gd-row gd-sw", role: "switch", "aria-checked": String(!!on), "aria-disabled": off ? "true" : null, onclick: run },
  h("span", {}, h("b", { text: label }), h("small", { text: hint })), h("i", { "aria-hidden": "true" }));
export const link = (...pairs) => h("div", { class: "gd-mores" }, ...pairs.map(([text, run]) => h("button", { type: "button", class: "gd-short", text, onclick: run })));
export const primary = (text, onClick) => h("div", { class: "gd-edit" }, btn(text, { block: true, kind: "primary", onClick }));
export const say = (text) => h("p", { class: "gd-say", text });
export const sub = (text) => h("p", { class: "gd-sub", text });
export const fact = ([k, v]) => h("div", { class: "gd-fact" }, h("span", { text: k }), h("b", { text: v }));

// Pending and not cleared, told apart as the full app does.
export const atBank = (budget, t) => !t.cleared && !!t.bankPending && t.subtype !== "starting_balance" && !isLocked(budget, t);
const notCleared = (budget, t) => !t.cleared && !t.bankPending && !t.placeholder && !isLocked(budget, t);
/** The mark after a payee's name; rows inside the pending box need none. */
export function stateMark(budget, t) {
  if (atBank(budget, t)) return null;
  if ((t.bankPending || t.placeholder) && !isLocked(budget, t)) return h("span", { class: "gd-pend", title: "Pending at the bank" }, art("pending", { label: "Pending at the bank" }));
  return notCleared(budget, t) ? h("span", { class: "gd-ring", role: "img", "aria-label": "Not cleared" }) : null;
}
export const ringKey = (budget, rows) => (rows.some((t) => notCleared(budget, t))
  ? h("p", { class: "gd-key" }, h("span", { class: "gd-ring", "aria-hidden": "true" }), "Not cleared") : null);
export const pendingBox = (items, open, toggle, rowFor) => (items.length
  ? h("section", { class: "gd-waitbox" },
    h("button", { type: "button", class: "gd-waithead", "aria-expanded": String(open), onclick: toggle },
      h("span", {}, "Pending at the bank", h("span", { class: "gd-count", text: String(items.length) })), art(open ? "chevU" : "chevD")),
    open ? items.map(rowFor) : null)
  : null);

/** A payee heading's content; a store with a purchase history page has its name as the link, so the card gets no extra row. */
export const payeeLink = (payee) => {
  const store = storeOf(payee);
  return store
    ? h("a", { class: "gd-out", href: store.href, target: "_blank", rel: "noopener", draggable: "false", title: store.title, text: `${payee} \u2197` })
    : payee;
};
