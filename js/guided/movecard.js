// Guide Move money.
import { h, btn, toast, openAmountPad, confirmModal, bindLongPress } from "../ui.js";
import { fmt, monthKey, monthLabel, plain, round2, nextMonth } from "../util.js";
import { accountBalances, available, budgetSnapshot, cardWaiting } from "../calc.js";
import { transferMoney } from "../mutate.js";
import { goalNeedOf } from "../fundone.js";
import { sortKey } from "../views/budget/shared.js";
import { catName, undoToast } from "../views/budget/move.js";
import { RTA, assignedLater, freeNow, held, moveChoices, moveList, monthsFor, nextAuto } from "./moveplan.js";

/** Without `main`, the category is asked first. dir "to" sends from main, "from" brings into it. */
/** Always starts with nothing picked. `need` is what a short card payment or bill (`needFor`) is missing: only said on the card. */
export function startMoneyMove(ctx, { main, dir, need, needFor, month } = {}) {
  const d = { items: [], depth: ctx.guideDepth(), need, needFor };
  if (!main) { ctx.guideTo({ id: "move", d }); return; }
  choose(ctx, d, main, dir, month);
}

function choose(ctx, d, id, dir, month = monthKey()) {
  const budget = ctx.budget();
  const over = id !== RTA && available(budget, id, monthKey()) < -0.005;
  Object.assign(d, { main: { id, month }, dir: dir || (over ? "from" : "to"), items: [] });
  ctx.guideTo({ id: "movecard", d });
}

const availIn = (budget, id, m) => (id === RTA ? freeNow(budget) : available(budget, id, m));
const short = (n) => monthLabel(n).split(" ")[0];

/** One selector row, the same on both selectors: this month's money, then what is noted about it. */
function catRow(budget, r, run, on) {
  const av = r.give ?? availIn(budget, r.id, monthKey());
  const later = r.id === RTA || r.give !== undefined ? 0 : assignedLater(budget, r.id);
  const notes = [
    r.bad ? `Overspent ${fmt(-availIn(budget, r.id, r.month))} in ${short(r.month)}` : r.need ? `Goal needs ${fmt(r.need)}` : "",
    later ? `${fmt(later)} assigned later` : "",
  ].filter(Boolean);
  return h("button", { type: "button", "data-name": plain(catName(budget, r.id)), class: `gd-row gd-move-row${on === undefined ? "" : on ? " gd-move-pick on" : " gd-move-pick"}`, "aria-pressed": on === undefined ? null : String(on), onclick: run },
    h("b", { text: catName(budget, r.id) }),
    h("span", { class: `gd-amt${av < -0.005 ? " gd-move-bad" : ""}`, text: `${fmt(av)}\u00a0›` }),
    notes.length ? h("small", { class: r.bad ? "gd-move-bad" : "", text: notes.join(" · ") }) : null);
}
/** A name box over a category list; typing hides the rows that don't match, and headings left empty. */
function searchable(d, nodes) {
  const none = h("p", { class: "gd-note", text: "No category by that name." });
  const apply = () => {
    const q = plain(d.q).trim();
    let head = null, any = false;
    for (const el of nodes) {
      if (!el.dataset.name) { head = el; el.hidden = true; continue; }
      el.hidden = !el.dataset.name.includes(q);
      if (!el.hidden) { any = true; if (head) head.hidden = false; }
    }
    none.hidden = any || !nodes.length;
  };
  const find = h("input", { class: "input gd-move-find", type: "search", value: d.q || "", placeholder: "Search categories", "aria-label": "Search categories", autocapitalize: "off", autocomplete: "off" });
  find.addEventListener("input", () => { d.q = find.value; apply(); });
  apply();
  return [find, ...nodes, none];
}
const amountsAre = () => `Amounts are what's available in ${short(monthKey())}.`;

export function stepper(months, at, set, name = short) {
  const i = months.indexOf(at);
  const arrow = (to, text, label) => h("button", { type: "button", "aria-label": label, disabled: !months[to], text, onclick: () => set(months[to]) });
  return h("div", { class: "gd-move-month" }, arrow(i - 1, "‹", "Earlier month"), h("b", { text: name(at) }), arrow(i + 1, "›", "Later month"));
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
  if (d.autoMonth) offerNext(ctx, d.autoMonth);
}

const autoBy = (ctx) => ({ saved: ctx.ui.goalFundOrder || [], sortKey });
const nextOpen = (ctx, items, money, after) => nextAuto(ctx.budget(), items, money, autoBy(ctx), monthKey(), after);

/** Each month is its own move: the next is offered only after this one is saved. */
function offerNext(ctx, month) {
  const money = held(ctx.budget(), RTA, monthKey());
  const found = money > 0.005 && nextOpen(ctx, [], money, month);
  if (!found) return;
  confirmModal({ title: `Auto-assign ${short(found.month)} too?`, body: `${fmt(money)} is still in Ready to Assign.`, yes: "Yes", no: "No", onYes: () => {
    const d = { items: [], depth: ctx.guideDepth() };
    choose(ctx, d, RTA, "to");
    autoAssign(ctx, d, month);
  } });
}

/** Fills one month's goals from Ready to Assign: the first still open, or the first after `after`. */
function autoAssign(ctx, d, after) {
  const money = round2(held(ctx.budget(), RTA, monthKey()) - total(d));
  if (!(money > 0.005)) { toast("Nothing left in Ready to Assign"); return; }
  const found = nextOpen(ctx, d.items, money, after);
  if (!found) { toast("No goals left to fill in an open month"); return; }
  d.autoMonth = found.month;
  d.items.push(...found.rows);
  ctx.render();
}

/** The Auto-assign button names the month it will fill, and says why any month is passed over. */
function autoButton(ctx, d) {
  const money = round2(held(ctx.budget(), RTA, monthKey()) - total(d));
  const found = money > 0.005 ? nextOpen(ctx, d.items, money) : null;
  const passed = [];
  for (let m = monthKey(); found && m < found.month; m = nextMonth(m)) passed.push(short(m));
  const why = !passed.length ? "" : passed.length === 1 ? `${passed[0]} is fully funded` : passed.length === 2 ? `${passed.join(" and ")} are fully funded` : `${passed[0]} through ${passed.at(-1)} are fully funded`;
  return [h("button", { type: "button", class: "gd-short gd-move-add", text: found ? `Auto-assign ${short(found.month)} goals` : "Auto-assign goals", onclick: () => autoAssign(ctx, d) }),
    why ? h("p", { class: "gd-move-why", text: why }) : null];
}

/** Drag, or arrow keys, to change which goal is filled first. */
function handle(ctx, d, item, name) {
  const move = (to) => {
    const from = d.items.indexOf(item);
    if (to < 0 || to >= d.items.length || to === from) return;
    d.items.splice(to, 0, ...d.items.splice(from, 1));
    ctx.ui.goalFundOrder = [...new Set([...d.items.map((i) => i.id), ...(ctx.ui.goalFundOrder || [])])];
    // The month's goals are filled again from the top with the same total.
    const goals = d.items.filter((i) => i.month === item.month && i.want > 0);
    let left = round2(goals.reduce((n, i) => n + i.n, 0));
    for (const i of goals) { i.n = round2(Math.min(i.want, left)); left = round2(left - i.n); }
    ctx.render();
  };
  const el = h("span", { class: "gd-pour-drag", role: "button", tabindex: "0", "aria-label": `Move ${name} up or down`, text: "⠿" });
  el.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    el.setPointerCapture?.(e.pointerId);
    const boxes = [...el.closest(".gd-move-rows").querySelectorAll(".gd-move-box")];
    el.addEventListener("pointerup", (up) => {
      let to = boxes.findIndex((r) => { const b = r.getBoundingClientRect(); return up.clientY < b.top + b.height / 2; });
      if (to < 0) to = boxes.length;
      move(to > d.items.indexOf(item) ? to - 1 : to);
    }, { once: true });
  });
  el.addEventListener("keydown", (e) => {
    const step = e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : 0;
    if (step) { e.preventDefault(); move(d.items.indexOf(item) + step); }
  });
  return el;
}

export const MOVECARD = {
  move(ctx, s, p) {
    const d = p.d;
    if (d.done || s.ro) return null;
    return {
      tab: "Move",
      title: "Move or assign money",
      say: `Which category do you want to move to or from? ${amountsAre()}`,
      body: searchable(d, [RTA, ...s.cats.map((c) => c.id)].map((id) => catRow(s.budget, { id, month: s.month }, () => { d.q = ""; choose(ctx, d, id); }))),
    };
  },

  // A tap adds one category. "Select several", or holding a row, ticks any number and adds them together.
  movepick(ctx, s, p) {
    const d = p.d;
    if (d.done || s.ro) return null;
    const groups = moveChoices(s.budget, d.dir, [d.main.id, ...(d.skip || []), ...d.items.map((i) => i.id)]);
    const listed = groups.flatMap((g) => g.rows);
    const picked = d.multi;
    const add = (rows) => { d.items.push(...rows.map((r) => ({ id: r.id, month: r.month, n: 0 }))); d.multi = null; ctx.guideBack(); };
    const toggle = (id) => { if (!picked.delete(id)) picked.add(id); ctx.render(); };
    const row = (r) => {
      const el = catRow(s.budget, r, () => {
        // The finger lifting after a hold taps the redrawn row: it must not untick it.
        if (Date.now() - (ctx.ui.longPressAt || 0) < 800) return;
        if (picked) toggle(r.id); else add([r]);
      }, picked ? picked.has(r.id) : undefined);
      if (!picked) {
        const hold = () => { ctx.ui.longPressAt = Date.now(); d.multi = new Set([r.id]); ctx.render(); };
        bindLongPress(el, hold);
        el.addEventListener("contextmenu", (e) => e.preventDefault());
      }
      return el;
    };
    const chosen = picked ? listed.filter((r) => picked.has(r.id)) : [];
    const go = picked ? btn(chosen.length > 1 ? `Add ${chosen.length} categories` : "Add category", { block: true, kind: "primary", onClick: () => add(chosen) }) : null;
    if (go) go.disabled = !chosen.length;
    return {
      tab: "Category",
      title: d.dir === "to" ? "Move to which?" : "Take from which?",
      say: groups.length ? (d.dir === "from" ? `Amounts are what can be taken, in ${short(monthKey())} or the month above them.` : amountsAre()) : "Nothing else has money to give.",
      body: [
        listed.length > 1 ? h("button", { type: "button", class: "gd-short gd-move-add", text: picked ? "Select one" : "Select several", onclick: () => { d.multi = picked ? null : new Set(); ctx.render(); } }) : null,
        ...searchable(d, groups.flatMap((g) => [h("p", { class: "gd-sub", text: g.title }), ...g.rows.map(row)])),
      ].filter(Boolean),
      foot: go,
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
      const lack = d.need && d.dir === "from" ? round2(d.need - total(d)) : 0;
      before.textContent = `${total(d) ? `${fmt(now)} before this move` : "available"}${lack > 0.005 ? ` · ${fmt(lack)} more ${d.needFor ? `covers ${d.needFor}` : "pays the card"}` : ""}`;
    });
    const head = h("div", { class: "gd-move-head" }, h("h1", { text: catName(budget, d.main.id) }),
      h("div", { class: "gd-move-mid" },
        d.main.id === RTA ? null : stepper(monthsFor(budget, d.main.id, d.dir === "from"), d.main.month, (m) => { d.main.month = m; zero(); ctx.render(); }),
        h("div", {}, big, before)));

    const sw = h("button", { type: "button", class: `gd-move-switch ${d.dir}`, role: "switch", "aria-checked": String(d.dir === "to"), "aria-label": "Move to the categories below", onclick: () => {
      d.dir = d.dir === "to" ? "from" : "to";
      zero();
      ctx.render();
    } }, h("i", {}, h("span")), h("b", { text: d.dir === "to" ? "To" : "From" }));

    const fromRta = d.main.id === RTA && d.dir === "to";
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
        const lack = c ? round2(Math.max(0, (Number(accountBalances(budget)[c.id]) || 0) - cardWaiting(budget, c.id)) - (availIn(budget, from.id, from.month) - from.n)) : 0;
        warn.textContent = from.n > 0 && lack > 0.005 && (d.dir === "from" || !k) ? `${c.name} will be ${fmt(lack)} short for its payment.` : "";
      });
      return h("div", { class: "gd-move-box" },
        h("div", { class: "gd-pour-top" }, fromRta && i.want > 0 ? handle(ctx, d, i, name) : null, h("b", { class: "gd-pour-name", text: name }), val,
          h("button", { type: "button", class: "gd-move-x", "aria-label": `Remove ${name}`, text: "×", onclick: () => { d.items.splice(k, 1); ctx.render(); } })),
        h("div", { class: "gd-move-mid" },
          i.id === RTA ? null : stepper(monthsFor(budget, i.id, d.dir === "to"), i.month, (m) => { i.month = m; i.n = 0; ctx.render(); }),
          facts), input, warn);
    });

    // The goals Auto-assign added sit under their month's name.
    const first = d.items.findIndex((i) => i.want !== undefined);
    if (first >= 0) rows.splice(first, 0, h("p", { class: "gd-sub", text: `${short(d.autoMonth)} goals` }));

    const go = btn("Done", { block: true, kind: "primary", onClick: () => save(ctx, d) });
    updates.push(() => { go.disabled = !(total(d) > 0); go.textContent = total(d) > 0 ? `Move ${fmt(total(d))}` : "Done"; });
    update();
    return {
      tab: d.dir === "to" ? "Move from" : "Move to",
      tight: true,
      body: [head, sw, h("div", { class: "gd-move-rows" }, ...rows),
        ...(fromRta && first < 0 ? autoButton(ctx, d) : []),
        h("button", { type: "button", class: "gd-short gd-move-add", text: "+ Add a category", onclick: () => { d.multi = null; d.q = ""; ctx.guideTo({ id: "movepick", d }); } })].filter(Boolean),
      foot: go,
    };
  },
};
