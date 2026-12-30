// Cover card.
import { h, btn, toast, openAmountPad } from "../ui.js";
import { linkSlider } from "../ui/linkslider.js";
import { dragHandle } from "../ui/draghandle.js";
import { inOrder, refill, saveOrder, savedOrder, settle, total } from "../coverlink.js";
import { fmt, monthKey, monthLabel, round2 } from "../util.js";
import { globalFree } from "../calc.js";
import { transferMoney } from "../mutate.js";
import { opCover } from "../op.js";
import { catName, undoToast } from "../views/budget/move.js";
import { shortBy, when } from "../views/coming.js";
import { RTA, held, monthsFor } from "./moveplan.js";
import { coverMoves, shortages } from "./coverplan.js";
import { stepper } from "./movecard.js";

/** `what`, `first` and `need` pick what is covered (`shortages`); without them, everything overspent. */
export function startCover(ctx, which = {}) {
  ctx.guideTo({ id: "cover", d: { ...which, items: [], gets: [], depth: ctx.guideDepth(), main: { id: null, month: monthKey() }, dir: "from" } });
}

const HEADS = { bills: "Bills that are short", card: "Card payment" };
const NONE = { bills: "No bill is short", card: "That card's payment has enough now" };
const nameOf = (budget, x) => x.bill?.payee || catName(budget, x.id);
function noteOf(budget, x, today) {
  if (x.bill) return `${shortBy(x.bill)} in ${catName(budget, x.id)}, ${when(x.bill)}`;
  return `${x.since < today ? `Over since ${monthLabel(x.since)}, ` : ""}${fmt(x.need)} ${x.since ? "over" : "short"}`;
}

function save(ctx, d) {
  const budget = ctx.budget();
  const today = monthKey();
  const sum = total(d.gets);
  const now = shortages(budget, d, today);
  // The budget may have changed under the card (a sync), so the limits are checked again.
  const stale = d.items.some((i) => i.n > held(budget, i.id, i.month) + 0.005)
    || d.gets.some((x) => x.n > (now.find((o) => o.key === x.key)?.need || 0) + 0.005);
  const moves = stale ? [] : coverMoves(d.gets, d.items.map((i) => ({ id: i.id === RTA ? null : i.id, month: i.month, n: i.n })));
  if (stale || Math.abs(round2(moves.reduce((n, m) => n + m.amount, 0)) - sum) > 0.005) { toast("Something changed, so check the amounts."); ctx.render(); return; }
  const over = !d.what || d.what === "over";
  const apply = (b) => transferMoney(b, today, moves, over ? "cover" : undefined);
  // Money freed in a later month must reach Ready to Assign; never leave it further below zero.
  const free = globalFree(apply(budget), today);
  if (free < -0.005 && free < globalFree(budget, today) - 0.005) { toast("That would leave Ready to Assign below zero, so nothing moved."); return; }
  const used = d.gets.filter((x) => x.n > 0.005);
  const label = `Covered ${used.length === 1 ? nameOf(budget, used[0]) : `${used.length} ${d.what === "bills" ? "bills" : "categories"}`} with ${fmt(sum)}`;
  d.done = true;
  ctx.updateBudget(apply, { op: over ? opCover(sum) : { action: "move", label } });
  undoToast(ctx, label);
  ctx.guideCut(d.depth);
}

/** A name, its amount (tap to type it) and a slider that takes the other list along. `moved` repaints after a new order. */
export function box({ name, own, other, k, paint, tooMuch, remove, moved, mid = [] }) {
  const slider = linkSlider({ name, own, other, k, paint });
  const val = h("button", { type: "button", class: "gd-pour-val", onclick: () => openAmountPad({ title: name, value: own[k].n, onCommit: (n) => {
    if (n > slider.most() + 0.001) toast(tooMuch(n, slider.most()));
    slider.set(n);
  } }) });
  const facts = h("small");
  const handle = own.length < 2 ? null : dragHandle({ name, cls: "gd-pour-drag", at: k, rows: () => [...el.parentElement.children].map((b) => [b]), move: (to) => { own.splice(to, 0, ...own.splice(k, 1)); refill(own); moved(); } });
  const el = h("div", { class: "gd-move-box" },
    h("div", { class: "gd-pour-top" }, handle, h("b", { class: "gd-pour-name", text: name }), val,
      remove ? h("button", { type: "button", class: "gd-move-x", "aria-label": `Remove ${name}`, text: "×", onclick: remove }) : null),
    h("div", { class: "gd-move-mid" }, ...mid, facts), slider.el);
  return {
    el,
    show(text) { slider.show(); val.textContent = fmt(own[k].n); facts.textContent = text; },
  };
}

export const part = (side, title, ...kids) => h("section", { class: `gd-part ${side}` }, h("h2", { class: "gd-part-h", text: title }), ...kids);

export const COVER = {
  cover(ctx, s, p) {
    const d = p.d;
    if (d.done || s.ro) return null;
    const budget = s.budget;
    const today = monthKey();
    const all = !d.what || d.what === "over";
    const over = inOrder(shortages(budget, d, today), d.gets.length ? d.gets.map((g) => g.key) : all ? savedOrder(budget) : [], (o) => o.key);
    if (!over.length) return { tab: "Cover", title: NONE[d.what] || "Nothing is overspent" };
    // Card payment categories never give, and one that is short can't pay for another.
    d.skip = [...over.map((o) => o.id), ...budget.categories.filter((c) => c.creditCardId).map((c) => c.id)];
    d.items = d.items.filter((i) => !d.skip.includes(i.id));
    // Amounts outlive a repaint; the limits are read again each time, because the budget may have changed.
    d.gets = over.map((o) => ({ ...o, n: d.gets.find((g) => g.key === o.key)?.n || 0, max: o.need }));
    const need = round2(over.reduce((n, o) => n + o.need, 0));
    const has = d.items.map((i) => held(budget, i.id, i.month));
    d.items.forEach((i, k) => { i.max = Math.min(has[k], need); });
    settle(d.gets, d.items);

    const covering = h("h1");
    const hint = h("p", { class: "gd-note" });
    const go = btn("Cover", { block: true, kind: "primary", onClick: () => save(ctx, d) });
    const paint = () => {
      const sum = total(d.gets);
      covering.textContent = fmt(sum);
      gets.forEach((g, k) => g.show(noteOf(budget, over[k], today)));
      gives.forEach((g, k) => g.show(`${fmt(round2(has[k] - d.items[k].n))} left`));
      const dry = need - sum > 0.005 && d.items.every((i) => i.max - i.n < 0.005);
      hint.textContent = !d.items.length ? "Add where the money comes from, then slide." : dry ? `Add another category to cover the other ${fmt(round2(need - sum))}.` : "";
      hint.hidden = !hint.textContent;
      go.textContent = sum ? `Cover ${fmt(sum)}` : "Cover";
      go.disabled = !(sum > 0);
    };

    const gets = d.gets.map((g, k) => {
      const name = nameOf(budget, g);
      return box({ name, own: d.gets, other: d.items, k, paint,
        moved: () => { if (all) saveOrder(budget, d.gets.map((x) => x.id)); ctx.render(); },
        tooMuch: (n, most) => (n > g.max + 0.001 ? `${name} only needs ${fmt(g.max)}` : d.items.length ? `The categories below can only give ${fmt(most)} here` : "Add where the money comes from first") });
    });
    const gives = d.items.map((i, k) => {
      const name = catName(budget, i.id);
      return box({ name, own: d.items, other: d.gets, k, paint, moved: () => ctx.render(),
        tooMuch: (_n, most) => `Only ${fmt(most)} can come from here`,
        remove: () => { d.items.splice(k, 1); ctx.render(); },
        mid: [i.id === RTA ? null : stepper(monthsFor(budget, i.id, false), i.month, (m) => { i.month = m; i.n = 0; ctx.render(); })] });
    });
    paint();
    return {
      tab: "Cover",
      tight: true,
      body: [
        h("div", { class: "gd-cover-top" }, h("p", { class: "gd-kicker", text: "Covering" }), covering),
        part("over", HEADS[d.what] || "Overspent", h("div", { class: "gd-move-rows" }, ...gets.map((g) => g.el))),
        part("from", "Comes from", h("div", { class: "gd-move-rows" }, ...gives.map((g) => g.el)), hint,
          h("button", { type: "button", class: "gd-short gd-move-add", text: "+ Add a category", onclick: () => { d.multi = null; d.q = ""; ctx.guideTo({ id: "movepick", d }); } })),
      ],
      foot: go,
    };
  },
};
