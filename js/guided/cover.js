// Cover card.
import { h, btn, toast, openAmountPad } from "../ui.js";
import { linkSlider } from "../ui/linkslider.js";
import { settle, total } from "../coverlink.js";
import { fmt, monthKey, monthLabel, round2 } from "../util.js";
import { globalFree } from "../calc.js";
import { transferMoney } from "../mutate.js";
import { opCover } from "../op.js";
import { catName, undoToast } from "../views/budget/move.js";
import { RTA, held, monthsFor } from "./moveplan.js";
import { coverMoves, overspent } from "./coverplan.js";
import { stepper } from "./movecard.js";

export function startCover(ctx) {
  ctx.guideTo({ id: "cover", d: { items: [], gets: [], depth: ctx.guideDepth(), main: { id: null, month: monthKey() }, dir: "from" } });
}

function save(ctx, d) {
  const budget = ctx.budget();
  const today = monthKey();
  const sum = total(d.gets);
  // The budget may have changed under the card (a sync), so the limits are checked again.
  const stale = d.items.some((i) => i.n > held(budget, i.id, i.month) + 0.005)
    || d.gets.some((x) => x.n > (overspent(budget, today).find((o) => o.id === x.id)?.need || 0) + 0.005);
  const moves = stale ? [] : coverMoves(budget, d.gets, d.items.map((i) => ({ id: i.id === RTA ? null : i.id, month: i.month, n: i.n })), today);
  if (stale || Math.abs(round2(moves.reduce((n, m) => n + m.amount, 0)) - sum) > 0.005) { toast("Something changed, so check the amounts."); ctx.render(); return; }
  const apply = (b) => transferMoney(b, today, moves, "cover");
  // Money freed in a later month must reach Ready to Assign; never leave it further below zero.
  const free = globalFree(apply(budget), today);
  if (free < -0.005 && free < globalFree(budget, today) - 0.005) { toast("That would leave Ready to Assign below zero, so nothing moved."); return; }
  const used = d.gets.filter((x) => x.n > 0.005);
  const label = `Covered ${used.length === 1 ? catName(budget, used[0].id) : `${used.length} categories`} with ${fmt(sum)}`;
  d.done = true;
  ctx.updateBudget(apply, { op: opCover(sum) });
  undoToast(ctx, label);
  ctx.guideCut(d.depth);
}

/** A name, its amount (tap to type it) and a slider that takes the other list along. */
function box({ name, own, other, k, paint, tooMuch, remove, mid = [] }) {
  const slider = linkSlider({ name, own, other, k, paint });
  const val = h("button", { type: "button", class: "gd-pour-val", onclick: () => openAmountPad({ title: name, value: own[k].n, onCommit: (n) => {
    if (n > slider.most() + 0.001) toast(tooMuch(n, slider.most()));
    slider.set(n);
  } }) });
  const facts = h("small");
  return {
    el: h("div", { class: "gd-move-box" },
      h("div", { class: "gd-pour-top" }, h("b", { class: "gd-pour-name", text: name }), val,
        remove ? h("button", { type: "button", class: "gd-move-x", "aria-label": `Remove ${name}`, text: "×", onclick: remove }) : null),
      h("div", { class: "gd-move-mid" }, ...mid, facts), slider.el),
    show(text) { slider.show(); val.textContent = fmt(own[k].n); facts.textContent = text; },
  };
}

export const COVER = {
  cover(ctx, s, p) {
    const d = p.d;
    if (d.done || s.ro) return null;
    const budget = s.budget;
    const today = monthKey();
    const over = overspent(budget, today);
    if (!over.length) return { tab: "Cover", title: "Nothing is overspent" };
    // Card payment categories never give, and an overspent one can't pay for another.
    d.skip = [...over.map((o) => o.id), ...budget.categories.filter((c) => c.creditCardId).map((c) => c.id)];
    d.items = d.items.filter((i) => !d.skip.includes(i.id));
    // Amounts outlive a repaint; the limits are read again each time, because the budget may have changed.
    d.gets = over.map((o) => ({ id: o.id, n: d.gets.find((g) => g.id === o.id)?.n || 0, max: o.need }));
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
      gets.forEach((g, k) => g.show(`${over[k].since < today ? `Over since ${monthLabel(over[k].since)}, ` : ""}${fmt(over[k].need)} over`));
      gives.forEach((g, k) => g.show(`${fmt(round2(has[k] - d.items[k].n))} left`));
      const dry = need - sum > 0.005 && d.items.every((i) => i.max - i.n < 0.005);
      hint.textContent = !d.items.length ? "Add where the money comes from, then slide." : dry ? `Add another category to cover the other ${fmt(round2(need - sum))}.` : "";
      hint.hidden = !hint.textContent;
      go.textContent = sum ? `Cover ${fmt(sum)}` : "Cover";
      go.disabled = !(sum > 0);
    };

    const gets = d.gets.map((g, k) => {
      const name = catName(budget, g.id);
      return box({ name, own: d.gets, other: d.items, k, paint,
        tooMuch: (n, most) => (n > g.max + 0.001 ? `${name} is only ${fmt(g.max)} over` : d.items.length ? `The categories below can only give ${fmt(most)} here` : "Add where the money comes from first") });
    });
    const gives = d.items.map((i, k) => {
      const name = catName(budget, i.id);
      return box({ name, own: d.items, other: d.gets, k, paint,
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
        h("p", { class: "gd-sub", text: "Overspent" }),
        h("div", { class: "gd-move-rows" }, ...gets.map((g) => g.el)),
        h("p", { class: "gd-sub", text: "Comes from" }),
        h("div", { class: "gd-move-rows" }, ...gives.map((g) => g.el)),
        hint,
        h("button", { type: "button", class: "gd-short gd-move-add", text: "+ Add a category", onclick: () => { d.multi = null; d.q = ""; ctx.guideTo({ id: "movepick", d }); } }),
      ],
      foot: go,
    };
  },
};
