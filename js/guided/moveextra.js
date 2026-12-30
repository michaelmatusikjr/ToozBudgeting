// Move it: what a card holds beyond what it owes goes to other categories, on a card like Cover's.
import { h, btn, toast } from "../ui.js";
import { settle, total } from "../coverlink.js";
import { fmt, monthKey, round2 } from "../util.js";
import { available, cardAside } from "../calc.js";
import { transferMoney } from "../mutate.js";
import { catName, extraMoved, undoToast } from "../views/budget/move.js";
import { box, part } from "./cover.js";
import { stepper } from "./movecard.js";
import { RTA, freeNow, monthsFor } from "./moveplan.js";

export function startMoveExtra(ctx, cardId) {
  const pay = cardAside(ctx.budget(), cardId)?.pay;
  if (pay) ctx.guideTo({ id: "moveextra", d: { card: cardId, main: { id: pay.id, month: monthKey() }, dir: "to", items: [], n: 0, depth: ctx.guideDepth() } });
}

const has = (budget, i) => (i.id === RTA ? freeNow(budget) : available(budget, i.id, i.month));
/** A past month takes only what it is overspent by. */
const most = (budget, i, extra) => (i.id !== RTA && i.month < monthKey() ? Math.min(extra, Math.max(0, -has(budget, i))) : extra);

function save(ctx, d) {
  const budget = ctx.budget();
  const extra = cardAside(budget, d.card)?.extra || 0;
  const sum = total(d.items);
  if (sum > extra + 0.005 || d.items.some((i) => i.n > most(budget, i, extra) + 0.005)) { toast("Something changed, so check the amounts."); ctx.render(); return; }
  const moves = d.items.filter((i) => i.n > 0.005).map((i) => ({ from: d.main.id, fromMonth: monthKey(), to: i.id === RTA ? null : i.id, toMonth: i.month, amount: i.n }));
  if (!moves.length) return;
  const label = extraMoved(budget, d.main.id, moves);
  d.done = true;
  ctx.updateBudget((b) => transferMoney(b, monthKey(), moves), { op: { action: "move", label } });
  undoToast(ctx, label);
  ctx.guideCut(d.depth);
}

export const MOVE_EXTRA = {
  moveextra(ctx, s, p) {
    const d = p.d;
    if (d.done || s.ro) return null;
    const budget = s.budget;
    const extra = cardAside(budget, d.card)?.extra || 0;
    if (!extra) return { tab: "Move extra", title: "This card has nothing extra now" };
    const gives = [{ n: d.n, max: extra }];
    d.items.forEach((i) => { i.max = most(budget, i, extra); });
    settle(gives, d.items);
    const moving = h("h1");
    const go = btn("Move", { block: true, kind: "primary", onClick: () => save(ctx, d) });
    const paint = () => {
      d.n = gives[0].n;
      moving.textContent = fmt(d.n);
      from.show(`${fmt(round2(extra - d.n))} extra left`);
      rows.forEach((r, k) => { const now = has(budget, d.items[k]); r.show(d.items[k].n ? `${fmt(now)} → ${fmt(round2(now + d.items[k].n))}` : `${fmt(now)} available`); });
      go.textContent = d.n ? `Move ${fmt(d.n)}` : "Move";
      go.disabled = !(d.n > 0);
    };
    const only = (_n, can) => (d.items.length ? `Only ${fmt(can)} of the extra can go here` : "Add where it goes first");
    const from = box({ name: catName(budget, d.main.id), own: gives, other: d.items, k: 0, paint, tooMuch: only });
    const rows = d.items.map((i, k) => box({ name: catName(budget, i.id), own: d.items, other: gives, k, paint, tooMuch: only,
      moved: () => ctx.render(),
      remove: () => { d.items.splice(k, 1); ctx.render(); },
      mid: [i.id === RTA ? null : stepper(monthsFor(budget, i.id, true), i.month, (m) => { i.month = m; i.n = 0; ctx.render(); })] }));
    paint();
    return {
      tab: "Move extra",
      tight: true,
      body: [
        h("div", { class: "gd-cover-top" }, h("p", { class: "gd-kicker", text: "Moving" }), moving),
        part("from", "Extra on this card", h("div", { class: "gd-move-rows" }, from.el)),
        part("to", "Goes to", h("div", { class: "gd-move-rows" }, ...rows.map((r) => r.el)),
          d.items.length ? null : h("p", { class: "gd-note", text: "Add where it goes, then slide." }),
          h("button", { type: "button", class: "gd-short gd-move-add", text: "+ Add a category", onclick: () => { d.multi = null; d.q = ""; ctx.guideTo({ id: "movepick", d }); } })),
      ],
      foot: go,
    };
  },
};
