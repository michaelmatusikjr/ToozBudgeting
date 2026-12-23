// Guide "simple list" card pieces.
import { h, btn } from "../ui.js";

export const row = (label, value, run) => h("button", { type: "button", class: "gd-row", onclick: run }, h("span", { text: label }), h("span", { class: "gd-amt", text: value ? `${value} ›` : "›" }));
export const primary = (text, onClick) => h("div", { class: "gd-edit" }, btn(text, { block: true, kind: "primary", onClick }));
export const link = (text, run) => h("div", { class: "gd-mores" }, h("button", { type: "button", class: "gd-more", text, onclick: run }));
