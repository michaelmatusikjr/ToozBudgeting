// Guide money bar.
import { h, btn, toast, openAmountPad } from "../ui.js";
import { fmt, monthKey, monthLabel, round2 } from "../util.js";
import { accountBalances, budgetSnapshot, globalFree, overspentMonths } from "../calc.js";
import { applyFunding, fundGoals, moveMoney } from "../mutate.js";
import { goalNeedOf, goalOrder } from "../fundone.js";
import { goalFor } from "../goalhistory.js";
import { opCover, opMove } from "../op.js";
import { sortKey } from "../views/budget/shared.js";
import { catName, openCover, undoToast } from "../views/budget/move.js";
import { laterMonths } from "./future.js";
import { RTA, pourMoves, pourSources, pourTake } from "./pourplan.js";

/** mode "fund" or "move"; `to` starts on one category, `from` takes out of one, `cover` marks overspending. */
export function startMove(ctx, { mode = "move", month = monthKey(), from, to, cover = false } = {}) {
  ctx.guideTo({ id: "pour", d: { mode, month, from, to, cover, depth: ctx.guideDepth(), lock: {} } });
}

const sum = (list) => round2(list.reduce((n, v) => n + v, 0));

function facts(ctx, s, d) {
  const month = d.month;
  const snap = budgetSnapshot(s.budget, month, s.month);
  const cats = s.budget.categories.filter((c) => !c.archived);
  const avail = (id) => round2(id === RTA ? snap.free : snap.available[id] || 0);
  /** What a category is short: overspent, or what its goal still asks for. */
  const need = (c) => {
    if (!c) return 0;
    const savings = goalFor(c, month)?.type === "savings" ? (goalFor(c, month).target || 0) - avail(c.id) : 0;
    return round2(Math.max(-avail(c.id), goalNeedOf(c, snap, month), savings, 0));
  };
  let sources = pourSources(s.budget, month, s.month);
  if (d.from) sources = [{ key: d.from, catId: d.from, name: catName(s.budget, d.from), amount: Math.max(0, avail(d.from)), auto: true, group: "now" }];
  return { month, cats, avail, need, sources };
}

/** The categories a fresh card shows, and what each starts with: never more than the automatic sources hold. */
function start(ctx, s, d, f) {
  const order = goalOrder(f.cats, f.month, ctx.ui.goalFundOrder || [], sortKey, s.budget.categoryGroups || []);
  const savings = (c) => goalFor(c, f.month)?.type === "savings";
  const over = (c) => !c.creditCardId && f.avail(c.id) < -0.005;
  let ids;
  if (d.from) ids = [];
  else if (d.to) ids = [d.to];
  else if (d.mode === "fund") ids = order.filter((c) => f.need(c) > 0.005).sort((a, b) => savings(a) - savings(b)).map((c) => c.id);
  else ids = order.filter((c) => (d.cover ? over(c) : f.need(c) > 0.005)).sort((a, b) => over(b) - over(a)).map((c) => c.id);
  let room = sum(f.sources.filter((x) => x.auto && x.catId !== d.to).map((x) => x.amount));
  d.ids = ids;
  d.amt = {};
  for (const id of ids) {
    const c = f.cats.find((x) => x.id === id);
    const wanted = d.to || (d.mode === "fund" ? !savings(c) : over(c)) ? f.need(c) : 0;
    d.amt[id] = round2(Math.min(wanted, room));
    room = round2(room - d.amt[id]);
  }
}

/** The sources that can be used now (a category getting money can't also give this month's), and what they give. */
function plan(d, f) {
  const sources = f.sources.filter((x) => (x.fromMonth && x.fromMonth !== monthKey()) || !(d.amt[x.catId] > 0));
  const usable = d.amt[RTA] > 0 ? sources.filter((x) => x.group === "now") : sources;
  const total = sum(d.ids.map((id) => d.amt[id] || 0));
  return { sources: usable, total, ...pourTake(total, usable, d.lock), pool: sum(usable.map((x) => x.amount)) };
}

function save(ctx, d, f) {
  const p = plan(d, f);
  if (p.short > 0.005 || !(p.total > 0)) return;
  const month = f.month;
  const budget = ctx.budget();
  const moves = pourMoves(d.ids.map((id) => ({ id, amount: d.amt[id] || 0 })), p.sources, p.take);
  const ahead = moves.some((m) => m.fromMonth);
  const to = d.ids.filter((id) => d.amt[id] > 0);
  const toName = to.length === 1 ? catName(budget, to[0]) : `${to.length} categories`;
  const label = d.mode === "fund" ? `Funded ${toName} with ${fmt(p.total)}` : `Moved ${fmt(p.total)} to ${toName}`;
  const op = d.cover ? opCover(p.total)
    : moves.length === 1 && !ahead ? opMove(budget, moves[0].from, moves[0].to, moves[0].amount)
      : { action: "move", label };
  const apply = (b) => (ahead ? applyFunding(b, month, moves)
    : moves.length === 1 && !d.cover ? moveMoney(b, month, moves[0].from, moves[0].to, moves[0].amount)
      : fundGoals(b, month, moves, d.cover ? "cover" : "move"));
  // Money freed in a later month must reach Ready to Assign; never leave it further below zero.
  const free = globalFree(apply(budget), month);
  if (free < -0.005 && free < globalFree(budget, month) - 0.005) { toast("That would leave Ready to Assign below zero, so nothing moved. Pick less."); return; }
  const later = () => overspentMonths(ctx.budget(), monthKey()).find((o) => o.month > month);
  const had = later();
  d.done = true;
  ctx.updateBudget(apply, { op });
  undoToast(ctx, label);
  ctx.guideCut(d.depth);
  // As the full Cover sheet does: covering this month can leave a later one short.
  const short = d.cover && later();
  if (short && !had) { ctx.setMonth(short.month); openCover(ctx, short.month, `Covering ${monthLabel(month)} left ${monthLabel(short.month)} overspent too. You can cover it here.`); }
}

/** One category's line with its slider. `read` gives { max, value, text, sub } on every change. */
function slider(name, onInput, onType, onDrag) {
  const val = h("button", { type: "button", class: "gd-pour-val", onclick: onType });
  const sub = h("small");
  const of = h("small");
  const input = h("input", { type: "range", min: "0", step: "any", "aria-label": name });
  input.addEventListener("input", () => {
    const v = Number(input.value) || 0;
    const max = Number(input.max);
    onInput(v >= max - 0.5 ? max : Math.round(v));
  });
  const el = h("div", { class: "gd-pour-row" },
    h("div", { class: "gd-pour-top" }, onDrag, h("b", { class: "gd-pour-name", text: name }), val),
    h("div", { class: "gd-pour-facts" }, sub, of), input);
  return { el, set({ max, value, text, note, goal = "" }) {
    input.max = String(max);
    input.value = String(value);
    input.disabled = max < 0.005;
    input.setAttribute("aria-valuetext", goal ? `${text} ${goal}` : text);
    val.textContent = text;
    sub.textContent = note;
    of.textContent = goal;
  } };
}

/** Drag, or arrow keys, to change which goal is filled first. */
function handle(ctx, d, id, name) {
  const move = (to) => {
    const from = d.ids.indexOf(id);
    if (to < 0 || to >= d.ids.length || to === from) return;
    d.ids.splice(to, 0, ...d.ids.splice(from, 1));
    ctx.ui.goalFundOrder = [...d.ids];
    // Fill again from the top with the same total.
    let room = sum(d.ids.map((x) => d.amt[x] || 0));
    for (const x of d.ids) { d.amt[x] = round2(Math.min(d.need[x] || 0, room)); room = round2(room - d.amt[x]); }
    ctx.render();
  };
  const el = h("span", { class: "gd-pour-drag", role: "button", tabindex: "0", "aria-label": `Move ${name} up or down`, text: "⠿" });
  el.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    el.setPointerCapture?.(e.pointerId);
    const rows = [...el.closest(".gd-pour-to").children];
    el.addEventListener("pointerup", (up) => {
      let to = rows.findIndex((r) => { const b = r.getBoundingClientRect(); return up.clientY < b.top + b.height / 2; });
      if (to < 0) to = rows.length;
      move(to > d.ids.indexOf(id) ? to - 1 : to);
    }, { once: true });
  });
  el.addEventListener("keydown", (e) => {
    const step = e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : 0;
    if (step) { e.preventDefault(); move(d.ids.indexOf(id) + step); }
  });
  return el;
}

export const POUR = {
  pour(ctx, s, p) {
    const d = p.d;
    if (d.done || s.ro) return null;
    const f = facts(ctx, s, d);
    if (!d.amt) start(ctx, s, d, f);
    d.ids = d.ids.filter((id) => id === RTA || f.cats.some((c) => c.id === id));
    d.need = Object.fromEntries(d.ids.map((id) => [id, f.need(f.cats.find((c) => c.id === id))]));
    const word = d.cover ? "Cover" : d.mode === "fund" ? "Fund" : "Move";
    const updates = [];
    const update = () => { const now = plan(d, f); updates.forEach((u) => u(now)); };

    const kicker = h("p", { class: "gd-kicker", text: d.cover ? "Covering" : d.mode === "fund" ? "Funding" : "Moving" });
    const total = h("h1");
    const note = h("p", { class: "gd-note" });
    const bar = h("div", { class: "gd-pour-bar", "aria-hidden": "true" });
    const key = h("div", { class: "gd-pour-key" });
    updates.push((now) => {
      total.textContent = fmt(now.total);
      note.textContent = now.short > 0.005 ? `${fmt(now.short)} still needs a source` : `${fmt(round2(now.pool - now.total))} more available`;
      note.classList.toggle("warn", now.short > 0.005);
      // One segment per month, so a budget funded ahead doesn't list every category up here.
      const by = new Map();
      for (const x of now.sources.filter((o) => now.take[o.key] > 0)) {
        const from = x.key === RTA ? x.name : x.fromMonth && x.fromMonth !== s.month ? monthLabel(x.fromMonth).split(" ")[0] : "This month";
        by.set(from, round2((by.get(from) || 0) + now.take[x.key]));
      }
      const used = [...by];
      bar.replaceChildren(...used.map(([, n], i) => h("i", { class: `c${i % 6}`, style: `flex-grow:${n}` })),
        ...(now.short > 0.005 ? [h("i", { class: "short", style: `flex-grow:${now.short}` })] : []));
      key.replaceChildren(...used.map(([from, n], i) => h("span", {}, h("i", { class: `c${i % 6}` }), `${from} ${fmt(n)}`)));
    });

    const goals = d.mode === "fund" && !d.to;
    const gets = d.ids.map((id) => {
      const name = catName(s.budget, id);
      const c = f.cats.find((x) => x.id === id);
      const room = () => {
        const now = plan(d, f);
        const own = now.sources.find((x) => x.key === id)?.amount || 0;
        return Math.max(0, round2(now.pool - own - (now.total - (d.amt[id] || 0))));
      };
      const set = (n) => { d.amt[id] = round2(Math.max(0, Math.min(n, room()))); update(); };
      const row = slider(name, set, () => openAmountPad({ title: name, value: d.amt[id] || 0, onCommit: (n) => {
        if (n > room() + 0.001) toast(`Only ${fmt(room())} can go to ${name}`);
        set(n);
      } }), goals && d.ids.length > 1 ? handle(ctx, d, id, name) : null);
      updates.push(() => {
        const value = d.amt[id] || 0;
        const need = d.need[id];
        const max = Math.max(value, Math.min(need || Infinity, room()));
        row.set({ max, value, text: fmt(value), goal: need ? `of ${fmt(need)}` : "", note: value ? `${fmt(f.avail(id))} → ${fmt(round2(f.avail(id) + value))}` : `${fmt(f.avail(id))} available` });
      });
      return row.el;
    });

    const others = [...(d.from ? [{ id: RTA, name: "Ready to Assign" }] : []), ...[...f.cats].sort((a, b) => f.avail(b.id) - f.avail(a.id))]
      .filter((c) => !d.ids.includes(c.id) && c.id !== d.from);
    const showOthers = d.more || (d.mode === "move" && !d.to) || !d.ids.length;
    const add = !others.length ? [] : !showOthers
      ? [h("div", { class: "gd-mores" }, h("button", { type: "button", class: "gd-short", text: "Add another category", onclick: () => { d.more = true; ctx.render(); } }))]
      : [h("p", { class: "gd-sub", text: d.ids.length ? "Other categories" : "Tap where it should go" }), ...others.map((c) =>
        h("button", { type: "button", class: "gd-row", onclick: () => { d.ids.push(c.id); d.amt[c.id] = 0; ctx.render(); } },
          h("span", { text: c.name }), h("span", { class: "gd-amt", text: `${fmt(f.avail(c.id))}\u00a0›` })))];

    // Source rows are built once; which ones show follows what is getting money.
    const open = d.open ?? !!d.from;
    let group = null;
    const gives = [];
    if (open) {
      for (const x of f.sources) {
        const head = x.group === group ? null : h("p", { class: "gd-sub", text: x.group === "now" ? "This month's categories" : x.group ? monthLabel(x.group) : "" });
        group = x.group;
        const set = (n) => {
          const now = plan(d, f);
          const locked = sum(now.sources.filter((o) => o.key !== x.key && o.key in d.lock).map((o) => now.take[o.key] || 0));
          d.lock[x.key] = round2(Math.max(0, Math.min(n, x.amount, now.total - locked)));
          update();
        };
        const row = slider(x.name, set, () => openAmountPad({ title: x.name, value: plan(d, f).take[x.key] || 0, onCommit: set }));
        updates.push((now) => {
          const usable = now.sources.some((o) => o.key === x.key);
          row.el.hidden = !usable;
          const value = usable ? now.take[x.key] || 0 : 0;
          row.set({ max: x.amount, value, text: fmt(value), note: `${fmt(round2(x.amount - value))} left` });
        });
        if (head?.textContent) gives.push(head);
        gives.push(row.el);
      }
    }

    const go = btn(word, { block: true, kind: "primary", onClick: () => save(ctx, d, f) });
    updates.push((now) => {
      go.textContent = now.short > 0.005 ? `${fmt(now.short)} short` : `${word} ${fmt(now.total)}`;
      go.disabled = now.short > 0.005 || !(now.total > 0);
    });

    const months = d.mode === "fund" ? [s.month, ...laterMonths(s.budget, s.month)] : [];
    const chips = months.length > 1 ? h("div", { class: "gd-cats", role: "group", "aria-label": "Month" }, ...months.map((m) =>
      h("button", { type: "button", "aria-pressed": String(m === d.month), text: monthLabel(m).split(" ")[0], onclick: () => {
        Object.assign(d, { month: m, amt: null, lock: {} });
        ctx.render();
      } }))) : null;

    // What a card category keeps must still pay its card.
    const card = (s.budget.creditCards || []).find((c) => c.id === f.cats.find((x) => x.id === d.from)?.creditCardId);
    const cardShort = h("p", { class: "gd-say warn" });
    if (card) updates.push((now) => {
      const short = round2(Math.max(0, Number(accountBalances(s.budget)[card.id]) || 0) - (f.avail(d.from) - now.total));
      cardShort.textContent = now.total > 0 && short > 0.005 ? `${card.name} will be ${fmt(short)} short for its payment.` : "";
    });

    update();
    return {
      tab: word,
      tight: true,
      body: [
        chips,
        kicker, total, note, bar, key, cardShort,
        d.ids.length ? h("p", { class: "gd-sub", text: "Goes to" }) : null,
        !d.ids.length && d.mode === "fund" ? h("p", { class: "gd-say", text: `Goals are funded for ${monthLabel(d.month)}.` }) : null,
        h("div", { class: "gd-pour-to" }, ...gets),
        ...add,
        d.from ? null : h("div", { class: "gd-mores" }, h("button", { type: "button", class: "gd-short", text: open ? "Hide where it comes from" : "Change where it comes from", onclick: () => { d.open = !open; ctx.render(); } })),
        open ? h("p", { class: "gd-sub", text: "Comes from" }) : null,
        ...gives,
      ].filter(Boolean),
      foot: go,
    };
  },
};
