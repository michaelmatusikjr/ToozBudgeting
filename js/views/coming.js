// Coming up: the bills due soon, as a card in Insights, and the words and actions the Guide shares.
import { h, openSheet, btn } from "../ui.js";
import { comingBills, hiddenBills, setNotBill } from "../bills.js";
import { fmt, monthLabel, todayKey } from "../util.js";
import { opEditBill } from "../op.js";
import { openBillCover, withUndo } from "./budget/move.js";
import { openTx } from "./transactions.js";

const whole = (n) => fmt(Math.round(n)).replace(/\.00$/, "");
const EVERY = { 3: "every 3 months", 6: "twice a year", 12: "once a year" };
export const dayOf = (key) => new Date(`${key}T12:00:00`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
export const monthOf = (mk) => monthLabel(mk).split(" ")[0];
export const costs = (b) => (b.about ? `about ${whole(b.amount)}` : fmt(b.amount));
export const catOf = (budget, b) => (budget.categories || []).find((c) => c.id === b.categoryId)?.name || "";
export const shortBy = (b) => `${fmt(b.short).replace(/\.00$/, "")} short`;
/** What the bill's category holds, or how far over it already is. */
export const holds = (b) => (b.over ? `is ${fmt(b.over).replace(/\.00$/, "")} over` : `has ${fmt(b.have).replace(/\.00$/, "")}`);
export const when = (b) => [b.late ? `Usually ${dayOf(b.due)}, not seen yet` : b.due === todayKey() ? "Today" : dayOf(b.due), EVERY[b.every]].filter(Boolean).join(" · ");
/** Why a bill isn't held against its category. */
export const unsetWhy = (b) => (b.known ? `${monthOf(b.month)} isn't assigned yet` : "No category");
export const summary = (c) => {
  const told = c.ok.length + c.short.length;
  if (!c.bills.length) return "Nothing due in 14 days";
  if (told && !c.short.length && !c.unset.length) return told === 1 ? "The one bill is covered" : `All ${told} bills are covered`;
  return told ? `${c.ok.length} of ${told} ${told === 1 ? "bill is" : "bills are"} covered` : `${c.bills.length} ${c.bills.length === 1 ? "bill" : "bills"} coming up`;
};
export const totalOf = (c) => `${c.bills.some((b) => b.about) ? "about " : ""}${whole(c.total)}`;
export const guess = (budget, b) => {
  const cat = catOf(budget, b);
  const why = b.lastYear ? ` That's what it cost in ${monthLabel(`${Number(b.due.slice(0, 4)) - 1}${b.due.slice(4, 7)}`)}.` : b.about ? " It changes, so this is a guess." : "";
  return `${b.about ? "About " : ""}${b.about ? whole(b.amount) : fmt(b.amount)}${cat ? `, from ${cat}` : ""}.${why}`;
};

/** Hides or brings back a bill, with Undo. */
export function markBill(ctx, b, hide) {
  const op = opEditBill(b.payee, hide);
  withUndo(ctx, op.label, () => ctx.updateBudget((x) => setNotBill(x, b, hide), { op }));
}

function billSheet(ctx, b, repaint) {
  const budget = ctx.budget();
  const ro = ctx.readOnly();
  const sheet = openSheet({
    title: b.payee,
    body: (host) => {
      const go = (run) => () => { sheet.close(); run(); };
      host.append(...[
        h("p", { class: "hint", text: when(b) }),
        h("p", { text: guess(budget, b) }),
        b.state === "short" ? h("p", { class: "cmg-bad", text: `${catOf(budget, b)} ${holds(b)} in ${monthOf(b.month)}, so it's ${shortBy(b)}.` }) : null,
        b.state === "short" && !ro ? btn(`Move ${fmt(b.short)} to ${catOf(budget, b)}`, { block: true, kind: "primary", onClick: go(() => openBillCover(ctx, b, (x) => `${catOf(ctx.budget(), x)}, ${when(x)}`)) }) : null,
        h("div", { class: "cat-sheet-k", text: "Paid before" }),
        ...b.paid.map((t) => h("div", { class: "cmg-line" }, h("span", { text: dayOf(t.date) }), h("b", { text: fmt(t.amount) }))),
        ctx.txReadOnly(null) ? null : btn("I paid it", { block: true, kind: "ghost", onClick: go(() => openTx(ctx, null, { payee: b.payee, categoryId: b.last.splits?.length ? "" : b.categoryId, amount: b.varies ? undefined : b.amount })) }),
        ro ? null : btn("Not a bill", { block: true, kind: "ghost", onClick: go(() => { markBill(ctx, b, true); repaint(); }) }),
      ].filter(Boolean));
    },
  });
}

function line(ctx, b, repaint) {
  const side = { short: shortBy(b), ok: "covered", unset: "" }[b.state];
  return h("button", { type: "button", class: "cmg-line", onclick: () => billSheet(ctx, b, repaint) },
    h("span", {}, h("b", { text: b.payee }), h("small", { text: [when(b), b.state === "unset" ? unsetWhy(b) : catOf(ctx.budget(), b)].filter(Boolean).join(" · ") })),
    h("span", { class: "cmg-side" }, h("b", { text: costs(b) }), side ? h("small", { class: b.state === "short" ? "cmg-bad" : "cmg-ok", text: side }) : null));
}

/** The Insights card; empty until there is a bill to know about. Repaints itself, so the page keeps its place. */
export function comingCard(ctx) {
  const host = h("div");
  const paint = () => host.replaceChildren(...[card(ctx, paint)].filter(Boolean));
  paint();
  return host;
}

function card(ctx, repaint) {
  const c = comingBills(ctx.budget());
  const hidden = hiddenBills(ctx.budget());
  if (!c.any && !hidden.length) return null;
  const open = ctx.ui.insFold === "bills";
  return h("section", { class: "ins-card" },
    h("div", { class: "ins-head" }, h("h2", { class: "ins-title", text: "Coming up" }), c.bills.length ? h("div", { class: "ins-now" }, h("strong", { text: totalOf(c) })) : null),
    h("p", { class: "hint cmg-hint", text: c.bills.length ? `Next 14 days, from what you usually pay. ${summary(c)}.` : "No bills due in the next 14 days." }),
    ...[...c.short, ...c.unset, ...c.ok].map((b) => line(ctx, b, repaint)),
    hidden.length ? h("div", { class: "ins-fold" },
      h("button", { type: "button", class: "ins-link", "aria-expanded": String(open), text: `Not bills (${hidden.length})`, onclick: () => { ctx.ui.insFold = open ? "" : "bills"; repaint(); } }),
      ...(open ? hidden.map((b) => h("div", { class: "cmg-line" }, h("b", { text: b.payee }), ctx.readOnly() ? null : h("button", { type: "button", class: "ins-link", text: "It is a bill", onclick: () => { markBill(ctx, b, false); repaint(); } }))) : [])) : null);
}
