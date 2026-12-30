// Guide Coming up: the bills due soon, held against the budget.
import { h } from "../ui.js";
import { comingBills, hiddenBills } from "../bills.js";
import { fmt } from "../util.js";
import { catOf, costs, dayOf, guess, markBill, shortBy, summary, totalOf, unsetWhy, when } from "../views/coming.js";
import { newDraft } from "./purchase.js";
import { startMoneyMove } from "./movecard.js";
import { fact, sub } from "./parts.js";

/** Start's tile, once there is a bill to know about. */
export function comingTile(budget) {
  const c = comingBills(budget);
  if (!c.any) return null;
  const n = c.bills.length;
  const small = c.short.length ? `${c.short.length} ${c.short.length === 1 ? "bill" : "bills"} short` : n ? `${n} ${n === 1 ? "bill" : "bills"}, ${totalOf(c)}` : "Nothing in 14 days";
  return { label: "Coming up", small, warn: c.short.length > 0, to: { id: "coming" } };
}

const head = (text) => h("h2", { class: "gd-day", text });
const move = (ctx, b) => startMoneyMove(ctx, { main: b.categoryId, dir: "from", month: b.month, need: b.short, needFor: b.payee });
const moveText = (budget, b) => `Move ${fmt(b.short).replace(/\.00$/, "")} to ${catOf(budget, b)}`;

function paid(ctx, b) {
  const d = newDraft(ctx.budget(), { payee: b.payee, categoryId: b.last.splits?.length ? "" : b.categoryId });
  if (!b.varies) d.form.amount = b.amount;
  ctx.guideTo({ id: b.varies ? "buyamt" : "buycheck", d });
}

function row(ctx, b, note) {
  const open = () => ctx.guideTo({ id: "bill", bill: b.key });
  const value = b.state === "short" ? h("span", { class: "gd-amt cmg-side" }, costs(b), h("small", { class: "cmg-bad", text: shortBy(b) })) : h("span", { class: "gd-amt", text: costs(b) });
  return h("button", { type: "button", class: "gd-row", onclick: open }, h("span", {}, h("b", { text: b.payee }), h("small", { text: [when(b), note].filter(Boolean).join(" · ") })), value);
}

export const COMING = {
  coming(ctx, s) {
    const c = comingBills(s.budget);
    const hidden = hiddenBills(s.budget).length;
    if (!c.any && !hidden) return null;
    return {
      tab: "Coming up",
      title: summary(c),
      body: c.bills.length ? [
        c.short.length ? head("Needs money") : null,
        ...c.short.flatMap((b) => [
          row(ctx, b, `${catOf(s.budget, b)} has ${fmt(b.have).replace(/\.00$/, "")}`),
          s.ro ? null : h("div", { class: "gd-mores cmg-move" }, h("button", { type: "button", class: "gd-short", text: moveText(s.budget, b), onclick: () => move(ctx, b) })),
        ]),
        c.unset.length ? head("Not checked yet") : null,
        ...c.unset.map((b) => row(ctx, b, unsetWhy(b))),
        c.ok.length ? head("Covered") : null,
        ...c.ok.map((b) => row(ctx, b)),
        h("div", { class: "gd-fact cmg-total" }, h("span", { text: "Next 14 days" }), h("b", { text: totalOf(c) })),
      ].filter(Boolean) : [],
      say: c.bills.length ? null : "The next one shows here two weeks before its usual day.",
      links: [hidden && { label: `Not bills (${hidden})`, to: { id: "notbills" } }],
    };
  },

  bill(ctx, s, p) {
    const b = comingBills(s.budget).bills.find((x) => x.key === p.bill);
    if (!b) return null;
    return {
      tab: b.payee,
      kicker: when(b),
      title: b.payee,
      body: [
        h("p", { class: "gd-say", text: guess(s.budget, b) }),
        b.state === "short" ? h("p", { class: "gd-say warn", text: `${catOf(s.budget, b)} has ${fmt(b.have)}, so it's ${shortBy(b)}.` }) : null,
        b.state === "short" && !s.ro ? h("div", { class: "gd-mores" }, h("button", { type: "button", class: "gd-short", text: moveText(s.budget, b), onclick: () => move(ctx, b) })) : null,
        sub("Paid before"),
        ...b.paid.map((t) => fact([dayOf(t.date), fmt(t.amount)])),
      ].filter(Boolean),
      links: [
        !ctx.txReadOnly(null) && { label: "I paid it", run: () => paid(ctx, b) },
        !s.ro && { label: "Not a bill", run: () => { markBill(ctx, b, true); ctx.guideBack(); } },
      ],
    };
  },

  notbills(ctx, s) {
    const list = hiddenBills(s.budget);
    if (!list.length) return null;
    return {
      tab: "Not bills",
      title: "Not bills",
      say: "These never show in Coming up.",
      body: list.map((b) => h("div", { class: "gd-row cmg-off" }, h("b", { text: b.payee }), s.ro ? null : h("button", { type: "button", class: "gd-short", text: "It is a bill", onclick: () => { markBill(ctx, b, false); } }))),
    };
  },
};
