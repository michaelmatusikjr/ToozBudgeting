// Guide Move money.
import { h, btn, toast, openAmountPad } from "../ui.js";
import { fmt, monthKey, monthLabel, round2 } from "../util.js";
import { accountBalances, available, budgetSnapshot } from "../calc.js";
import { transferMoney } from "../mutate.js";
import { goalNeedOf } from "../fundone.js";
import { catName, undoToast } from "../views/budget/move.js";
import { RTA, assignedLater, freeNow, held, moveChoices, moveList, monthsFor } from "./moveplan.js";

/** Without `main`, the category is asked first. dir "to" sends from main, "from" brings into it. */
export function startMoneyMove(ctx, { main, dir } = {}) {
  const d = { items: [], depth: ctx.guideDepth() };
  if (!main) { ctx.guideTo({ id: "move", d }); return; }
  choose(ctx, d, main, dir);
}

function choose(ctx, d, id, dir) {
  const budget = ctx.budget();
  const over = id !== RTA && available(budget, id, monthKey()) < -0.005;
  Object.assign(d, { main: { id, month: monthKey() }, dir: dir || (over ? "from" : "to"), items: [] });
  ctx.guideTo({ id: "movecard", d });
}

const availIn = (budget, id, m) => (id === RTA ? freeNow(budget) : available(budget, id, m));
const short = (n) => monthLabel(n).split(" ")[0];

/** One selector row, the same on both selectors: this month's money, then what is noted about it. */
function catRow(budget, r, run) {
  const av = availIn(budget, r.id, monthKey());
  const later = r.id === RTA ? 0 : assignedLater(budget, r.id);
  const notes = [
    r.bad ? `Overspent ${fmt(-availIn(budget, r.id, r.month))} in ${short(r.month)}` : r.need ? `Goal needs ${fmt(r.need)}` : r.assigned ? `${fmt(r.assigned)} assigned in ${short(r.month)}` : "",
    later && !r.assigned ? `${fmt(later)} assigned later` : "",
  ].filter(Boolean);
  return h("button", { type: "button", class: "gd-row gd-move-row", onclick: run },
    h("b", { text: catName(budget, r.id) }),
    h("span", { class: `gd-amt${av < -0.005 ? " gd-move-bad" : ""}`, text: `${fmt(av)}\u00a0›` }),
    notes.length ? h("small", { class: r.bad ? "gd-move-bad" : "", text: notes.join(" · ") }) : null);
}
const amountsAre = () => `Amounts are what's available in ${short(monthKey())}.`;

function stepper(months, at, set) {
  const i = months.indexOf(at);
  const arrow = (to, text, label) => h("button", { type: "button", "aria-label": label, disabled: !months[to], text, onclick: () => set(months[to]) });
  return h("div", { class: "gd-move-month" }, arrow(i - 1, "‹", "Earlier month"), h("b", { text: short(at) }), arrow(i + 1, "›", "Later month"));
}

const total = (d) => round2(d.items.reduce((n, i) => n + i.n, 0));
/** A past month takes only what it is overspent by. */
const shortfall = (budget, row) => (row.id !== RTA && row.month < monthKey() ? Math.max(0, -available(budget, row.id, row.month)) : Infinity);
/** The most one added row can move. */
function room(budget, d, i) {
  const others = total(d) - i.n;
  const most = d.dir === "from" ? Math.min(held(budget, i.id, i.month), shortfall(budget, d.main) - others)
    : Math.min(held(budget, d.main.id, d.main.month) - others, shortfall(budget, i));
  return Math.max(0, round2(most));
}

function save(ctx, d) {
  const budget = ctx.budget();
  // The budget may have changed under the card (a sync), so every limit is checked again.
  if (d.items.some((i) => i.n > room(budget, d, i) + 0.005) || (d.dir === "from" && d.main.id !== RTA && !(total(d) > 0))) { toast("Something changed, so check the amounts."); ctx.render(); return; }
  const moves = moveList(d.dir, d.main, d.items);
  if (!moves.length) return;
  const sum = total(d);
  const used = d.items.filter((i) => i.n > 0.005);
  const names = used.length === 1 ? catName(budget, used[0].id) : `${used.length} categories`;
  const main = catName(budget, d.main.id);
  const label = d.dir === "to" ? `Moved ${fmt(sum)} from ${main} to ${names}` : `Moved ${fmt(sum)} from ${names} to ${main}`;
  d.done = true;
  ctx.updateBudget((b) => transferMoney(b, monthKey(), moves), { op: { action: "move", label } });
  undoToast(ctx, label);
  ctx.guideCut(d.depth);
}

export const MOVECARD = {
  move(ctx, s, p) {
    const d = p.d;
    if (d.done || s.ro) return null;
    return {
      tab: "Move",
      title: "Move money",
      say: `Which category do you want to move to or from? ${amountsAre()}`,
      body: [RTA, ...s.cats.map((c) => c.id)].map((id) => catRow(s.budget, { id, month: s.month }, () => choose(ctx, d, id))),
    };
  },

  movepick(ctx, s, p) {
    const d = p.d;
    if (d.done || s.ro) return null;
    const groups = moveChoices(s.budget, d.dir, [d.main.id, ...d.items.map((i) => i.id)]);
    return {
      tab: "Category",
      title: d.dir === "to" ? "Move to which?" : "Take from which?",
      say: groups.length ? amountsAre() : "Nothing else has money to give.",
      body: groups.flatMap((g) => [h("p", { class: "gd-sub", text: g.title }),
        ...g.rows.map((r) => catRow(s.budget, r, () => { d.items.push({ id: r.id, month: r.month, n: 0 }); ctx.guideBack(); }))]),
    };
  },

  movecard(ctx, s, p) {
    const d = p.d;
    if (d.done || s.ro || !d.main) return null;
    const budget = s.budget;
    const updates = [];
    const update = () => updates.forEach((u) => u());
    // After a flip, a row that now gives can't stay in a past month.
    const zero = () => {
      const now = monthKey();
      if (d.dir === "to" && d.main.month < now) d.main.month = now;
      d.items.forEach((i) => { i.n = 0; if (d.dir === "from" && i.month < now) i.month = now; });
    };
    const snapOf = (m) => budgetSnapshot(budget, m, s.month);

    const big = h("p", { class: "gd-move-big" });
    const before = h("p", { class: "gd-note" });
    updates.push(() => {
      const now = availIn(budget, d.main.id, d.main.month);
      const then = round2(now + (d.dir === "to" ? -total(d) : total(d)));
      big.textContent = fmt(then);
      big.classList.toggle("gd-move-bad", then < -0.005);
      before.textContent = total(d) ? `${fmt(now)} before this move` : "available";
    });
    const head = h("div", { class: "gd-move-box" }, h("h1", { text: catName(budget, d.main.id) }),
      d.main.id === RTA ? null : stepper(monthsFor(budget, d.main.id, d.dir === "from"), d.main.month, (m) => { d.main.month = m; zero(); ctx.render(); }), big, before);

    const sw = h("button", { type: "button", class: `gd-move-switch ${d.dir}`, role: "switch", "aria-checked": String(d.dir === "to"), "aria-label": "Move to the categories below", onclick: () => {
      d.dir = d.dir === "to" ? "from" : "to";
      zero();
      ctx.render();
    } }, h("i", {}, h("span")), h("b", { text: d.dir === "to" ? "To" : "From" }));

    const card = (id) => (budget.creditCards || []).find((c) => c.id === budget.categories.find((x) => x.id === id)?.creditCardId);
    const rows = d.items.map((i, k) => {
      const name = catName(budget, i.id);
      const val = h("button", { type: "button", class: "gd-pour-val" });
      const facts = h("small");
      const warn = h("p", { class: "gd-say warn" });
      const input = h("input", { type: "range", min: "0", step: "any", "aria-label": name });
      const set = (n) => { i.n = round2(Math.max(0, Math.min(n, room(budget, d, i)))); update(); };
      input.addEventListener("input", () => { const v = Number(input.value) || 0; const max = Number(input.max); set(v >= max - 0.5 ? max : Math.round(v)); });
      val.addEventListener("click", () => openAmountPad({ title: name, value: i.n, onCommit: (n) => {
        const most = room(budget, d, i);
        if (n > most + 0.001) toast(`Only ${fmt(most)} can move here`);
        set(n);
      } }));
      updates.push(() => {
        const now = availIn(budget, i.id, i.month);
        let max = room(budget, d, i);
        // Sending money: the slider spans what the category is short, so it stays easy to hit. Typing can go past it.
        if (d.dir === "to" && i.id !== RTA) {
          const need = Math.max(-now, goalNeedOf(budget.categories.find((c) => c.id === i.id), snapOf(i.month), i.month), 0);
          if (need > 0.005) max = Math.min(max, need);
        }
        max = Math.max(max, i.n);
        input.max = String(max);
        input.value = String(i.n);
        input.disabled = max < 0.005;
        input.setAttribute("aria-valuetext", fmt(i.n));
        val.textContent = fmt(i.n);
        facts.textContent = i.n ? `${fmt(now)} → ${fmt(round2(now + (d.dir === "to" ? i.n : -i.n)))}` : `${fmt(now)} available`;
      });
      // What a card category keeps must still pay its card.
      const source = () => (d.dir === "from" ? { id: i.id, month: i.month, n: i.n } : { id: d.main.id, month: d.main.month, n: total(d) });
      updates.push(() => {
        const from = source();
        const c = card(from.id);
        const lack = c ? round2(Math.max(0, Number(accountBalances(budget)[c.id]) || 0) - (availIn(budget, from.id, from.month) - from.n)) : 0;
        warn.textContent = from.n > 0 && lack > 0.005 && (d.dir === "from" || !k) ? `${c.name} will be ${fmt(lack)} short for its payment.` : "";
      });
      return h("div", { class: "gd-move-box" },
        h("div", { class: "gd-pour-top" }, h("b", { class: "gd-pour-name", text: name }), val,
          h("button", { type: "button", class: "gd-move-x", "aria-label": `Remove ${name}`, text: "×", onclick: () => { d.items.splice(k, 1); ctx.render(); } })),
        i.id === RTA ? null : stepper(monthsFor(budget, i.id, d.dir === "to"), i.month, (m) => { i.month = m; i.n = 0; ctx.render(); }),
        facts, input, warn);
    });

    const go = btn("Done", { block: true, kind: "primary", onClick: () => save(ctx, d) });
    updates.push(() => { go.disabled = !(total(d) > 0); go.textContent = total(d) > 0 ? `Move ${fmt(total(d))}` : "Done"; });
    update();
    return {
      tab: d.dir === "to" ? "Move from" : "Move to",
      tight: true,
      body: [head, sw, ...rows,
        h("button", { type: "button", class: "gd-short gd-move-add", text: "+ Add a category", onclick: () => ctx.guideTo({ id: "movepick", d }) })],
      foot: go,
    };
  },
};
