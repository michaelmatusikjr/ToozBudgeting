// Small pieces shared by the Guide's list cards.
import { h, btn } from "../ui.js";

export const row = (label, value, run, hint) => h("button", { type: "button", class: "gd-row", onclick: run },
  hint ? h("span", {}, h("b", { text: label }), h("small", { text: hint })) : h("span", { text: label }),
  h("span", { class: "gd-amt", text: value ? `${value} ›` : "›" }));
export const link = (...pairs) => h("div", { class: "gd-mores" }, ...pairs.map(([text, run]) => h("button", { type: "button", class: "gd-short", text, onclick: run })));
export const primary = (text, onClick) => h("div", { class: "gd-edit" }, btn(text, { block: true, kind: "primary", onClick }));
export const say = (text) => h("p", { class: "gd-say", text });
export const sub = (text) => h("p", { class: "gd-sub", text });
export const fact = ([k, v]) => h("div", { class: "gd-fact" }, h("span", { text: k }), h("b", { text: v }));

// Lists every Amazon charge, to find what a bank line paid for. Amazon asks for sign-in itself.
export const AMAZON_TRANSACTIONS = "https://www.amazon.com/cpe/yourpayments/transactions";
/** A payee heading's content; an Amazon payee's name is the link, so the card gets no extra row. */
export const payeeLink = (payee) => (/amazon|amzn/i.test(payee)
  ? h("a", { class: "gd-out", href: AMAZON_TRANSACTIONS, target: "_blank", rel: "noopener", draggable: "false", title: "Open your Amazon transactions", text: `${payee} \u2197` })
  : payee);
