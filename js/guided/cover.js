// Cover card.
import { h, btn, toast, openAmountPad } from "../ui.js";
import { fmt, monthKey, monthLabel, round2 } from "../util.js";
import { globalFree } from "../calc.js";
import { transferMoney } from "../mutate.js";
import { opCover } from "../op.js";
import { catName, undoToast } from "../views/budget/move.js";
import { RTA, held, monthsFor } from "./moveplan.js";
import { coverMoves, overspent } from "./coverplan.js";
import { stepper } from "./movecard.js";

export function startCover(ctx) {
  ctx.guideTo({ id: "cover", d: { items: [], amt: {}, depth: ctx.guideDepth(), main: { id: null, month: monthKey() }, dir: "from" } });
}

const sum = (list) => round2(list.reduce((n, v) => n + v, 0));

function save(ctx, d, dests, total) {
  const budget = ctx.budget();
  const today = monthKey();
  // The budget may have changed under the card (a sync), so the limits are checked again.
  const stale = d.items.some((i) => i.n > held(budget, i.id, i.month) + 0.005)
    || dests.some((x) => x.n > (overspent(budget, today).find((o) => o.id === x.id)?.need || 0) + 0.005);
  const moves = stale ? [] : coverMoves(budget, dests, d.items.map((i) => ({ id: i.id === RTA ? null : i.id, month: i.month, n: i.n })), today);
  if (stale || Math.abs(sum(moves.map((m) => m.amount)) - total) > 0.005) { toast("Something changed, so check the amounts."); ctx.render(); return; }
  const apply = (b) => transferMoney(b, today, moves, "cover");
  // Money freed in a later month must reach Ready to Assign; never leave it further below zero.
  const free = globalFree(apply(budget), today);
  if (free < -0.005 && free < globalFree(budget, today) - 0.005) { toast("That would leave Ready to Assign below zero, so nothing moved."); return; }
  const used = dests.filter((x) => x.n > 0.005);
  const label = `Covered ${used.length === 1 ? catName(budget, used[0].id) : `${used.length} categories`} with ${fmt(total)}`;
  d.done = true;
  ctx.updateBudget(apply, { op: opCover(total) });
  undoToast(ctx, label);
  ctx.guideCut(d.depth);
}

/** A name, its amount (tap to type it) and a slider. */
function slider(name, onSet, value, remove) {
  const val = h("button", { type: "button", class: "gd-pour-val", onclick: () => openAmountPad({ title: name, value: value(), onCommit: (n) => onSet(n, true) }) });
  const facts = h("small");
  const input = h("input", { type: "range", min: "0", step: "any", "aria-label": name });
  input.addEventListener("input", () => { const v = Number(input.value) || 0; onSet(v >= Number(input.max) - 0.5 ? Number(input.max) : Math.round(v)); });
  const top = h("div", { class: "gd-pour-top" }, h("b", { class: "gd-pour-name", text: name }), val,
    remove ? h("button", { type: "button", class: "gd-move-x", "aria-label": `Remove ${name}`, text: "×", onclick: remove }) : null);
  return { top, facts, input, set(max, text) {
    input.max = String(max);
    input.value = String(value());
    input.disabled = max < 0.005;
    input.setAttribute("aria-valuetext", fmt(value()));
    val.textContent = fmt(value());
    facts.textContent = text;
  } };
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
    const updates = [];
    const want = () => sum(over.map((o) => d.amt[o.id]));
    // Sources never add up to more than what is being covered.
    const update = () => {
      let left = want();
      for (const i of d.items) { i.n = round2(Math.max(0, Math.min(i.n, left, held(budget, i.id, i.month)))); left = round2(left - i.n); }
      updates.forEach((u) => u(left));
    };

    const total = h("h1");
    updates.push(() => { total.textContent = fmt(want()); });

    const gets = over.map((o) => {
      d.amt[o.id] = Math.min(d.amt[o.id] || 0, o.need);
      const name = catName(budget, o.id);
      const set = (n, typed) => {
        if (typed && n > o.need + 0.001) toast(`${name} is only ${fmt(o.need)} over`);
        d.amt[o.id] = round2(Math.max(0, Math.min(n, o.need)));
        update();
      };
      const row = slider(name, set, () => d.amt[o.id]);
      updates.push(() => row.set(o.need, `${o.since < today ? `Over since ${monthLabel(o.since)}, ` : ""}${fmt(o.need)} over`));
      return h("div", { class: "gd-move-box" }, row.top, row.facts, row.input);
    });

    const gives = d.items.map((i, k) => {
      const name = catName(budget, i.id);
      const room = () => Math.max(0, round2(Math.min(held(budget, i.id, i.month), want() - sum(d.items.filter((x) => x !== i).map((x) => x.n)))));
      const set = (n, typed) => {
        if (typed && n > room() + 0.001) toast(`Only ${fmt(room())} can come from here`);
        i.n = round2(Math.max(0, Math.min(n, room())));
        update();
      };
      const row = slider(name, set, () => i.n, () => { d.items.splice(k, 1); ctx.render(); });
      updates.push(() => row.set(Math.max(i.n, room()), `${fmt(round2(held(budget, i.id, i.month) - i.n))} left`));
      return h("div", { class: "gd-move-box" }, row.top,
        h("div", { class: "gd-move-mid" },
          i.id === RTA ? null : stepper(monthsFor(budget, i.id, false), i.month, (m) => { i.month = m; i.n = 0; ctx.render(); }),
          row.facts), row.input);
    });

    const dests = () => over.map((o) => ({ id: o.id, n: d.amt[o.id] }));
    const go = btn("Cover", { block: true, kind: "primary", onClick: () => save(ctx, d, dests(), want()) });
    updates.push((left) => {
      go.textContent = left > 0.005 ? `${fmt(left)} still needed` : want() ? `Cover ${fmt(want())}` : "Cover";
      go.disabled = left > 0.005 || !(want() > 0);
    });

    update();
    return {
      tab: "Cover",
      tight: true,
      body: [
        h("div", { class: "gd-cover-top" }, h("p", { class: "gd-kicker", text: "Covering" }), total),
        h("p", { class: "gd-sub", text: "Overspent" }),
        h("div", { class: "gd-move-rows" }, ...gets),
        h("p", { class: "gd-sub", text: "Comes from" }),
        h("div", { class: "gd-move-rows" }, ...gives),
        h("button", { type: "button", class: "gd-short gd-move-add", text: "+ Add a category", onclick: () => { d.multi = null; d.q = ""; ctx.guideTo({ id: "movepick", d }); } }),
      ],
      foot: go,
    };
  },
};
