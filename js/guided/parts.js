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
