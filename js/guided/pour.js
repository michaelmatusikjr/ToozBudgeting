// Guide money bar, for covering one category.
import { h, btn, toast, openAmountPad } from "../ui.js";
import { fmt, monthKey, monthLabel, round2 } from "../util.js";
import { budgetSnapshot, globalFree } from "../calc.js";
import { applyFunding, fundGoals } from "../mutate.js";
import { goalNeedOf } from "../fundone.js";
import { opCover } from "../op.js";
import { catName, undoToast } from "../views/budget/move.js";
import { RTA, pourMoves, pourSources, pourTake } from "./pourplan.js";

/** Covers overspending this month, or in an earlier `month`. Without `to`, the card asks which category first. */
export function startMove(ctx, { to, month } = {}) {
  ctx.guideTo({ id: "pour", d: { month: month || monthKey(), to, depth: ctx.guideDepth(), lock: {} } });
}

const sum = (list) => round2(list.reduce((n, v) => n + v, 0));

function facts(ctx, s, d) {
  const month = d.month;
  const past = month < s.month;
  const snap = budgetSnapshot(s.budget, month, s.month);
  const free = past ? budgetSnapshot(s.budget, s.month, s.month).free : snap.free;
  const avail = (id) => round2(id === RTA ? free : snap.available[id] || 0);
  // An earlier month takes money only for what went over there.
  const cats = s.budget.categories.filter((c) => !c.archived && (!past || (!c.creditCardId && avail(c.id) < -0.005)));
  const need = (c) => (c ? round2(Math.max(-avail(c.id), past ? 0 : goalNeedOf(c, snap, month), 0)) : 0);
  return { month, past, cats, avail, need, sources: pourSources(s.budget, month, s.month) };
}

const overspent = (f) => f.cats.filter((c) => !c.creditCardId && f.avail(c.id) < -0.005);

/** What the card starts with: the whole shortfall, but never more than the automatic sources hold. */
function start(d, f) {
  const room = sum(f.sources.filter((x) => x.auto && x.catId !== d.to).map((x) => x.amount));
  d.amt = { [d.to]: round2(Math.min(f.need(f.cats.find((c) => c.id === d.to)), room)) };
}

/** The sources that can be used now (a category getting money can't also give this month's), and what they give. */
function plan(d, f) {
  const sources = f.sources.filter((x) => (x.fromMonth && x.fromMonth !== monthKey()) || !(d.amt[x.catId] > 0));
  const total = d.amt[d.to] || 0;
  return { sources, total, ...pourTake(total, sources, d.lock), pool: sum(sources.map((x) => x.amount)) };
}

function save(ctx, d, f) {
  const p = plan(d, f);
  if (p.short > 0.005 || !(p.total > 0)) return;
  const month = f.month;
  const budget = ctx.budget();
  const moves = pourMoves([{ id: d.to, amount: p.total }], p.sources, p.take);
  const ahead = moves.some((m) => m.fromMonth);
  const label = `Covered ${catName(budget, d.to)} with ${fmt(p.total)}`;
  const apply = (b) => (ahead ? applyFunding(b, month, moves) : fundGoals(b, month, moves, "cover"));
  // Money freed in a later month must reach Ready to Assign; never leave it further below zero.
  const free = globalFree(apply(budget), month);
  if (free < -0.005 && free < globalFree(budget, month) - 0.005) { toast("That would leave Ready to Assign below zero, so nothing moved. Pick less."); return; }
  d.done = true;
  ctx.updateBudget(apply, { op: opCover(p.total) });
  undoToast(ctx, label);
  ctx.guideCut(d.depth);
}

/** One category's line with its slider. `read` gives { max, value, text, sub } on every change. */
function slider(name, onInput, onType) {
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
    h("div", { class: "gd-pour-top" }, h("b", { class: "gd-pour-name", text: name }), val),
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

export const POUR = {
  pour(ctx, s, p) {
    const d = p.d;
    if (d.done || s.ro) return null;
    const f = facts(ctx, s, d);
    const over = overspent(f);
    if (!d.to && over.length === 1) d.to = over[0].id;
    if (!d.to || !f.cats.some((c) => c.id === d.to)) {
      return {
        tab: "Cover",
        title: over.length ? "Cover which one?" : "Nothing is overspent",
        body: over.map((c) => h("button", { type: "button", class: "gd-row", onclick: () => { d.to = c.id; ctx.render(); } },
          h("span", { text: c.name }), h("span", { class: "gd-amt", text: `${fmt(f.avail(c.id))}\u00a0›` }))),
      };
    }
    if (!d.amt) start(d, f);
    const id = d.to;
    const word = "Cover";
    const updates = [];
    const update = () => { const now = plan(d, f); updates.forEach((u) => u(now)); };

    // Ready to Assign apart from the rest, which is only there to be moved.
    const rest = sum(f.sources.filter((x) => x.key !== RTA).map((x) => x.amount));
    const free = `${fmt(f.avail(RTA))} ready to assign${rest > 0.005 ? `, plus ${fmt(rest)} in other categories and months` : ""}`;
    const kicker = h("p", { class: "gd-kicker", text: f.past ? `Covering ${monthLabel(f.month)}` : "Covering" });
    const total = h("h1");
    const note = h("p", { class: "gd-note" });
    const bar = h("div", { class: "gd-pour-bar", "aria-hidden": "true" });
    const key = h("div", { class: "gd-pour-key" });
    updates.push((now) => {
      total.textContent = fmt(now.total);
      note.textContent = now.short > 0.005 ? `${fmt(now.short)} still needs a source` : free;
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

    const name = catName(s.budget, id);
    const need = f.need(f.cats.find((c) => c.id === id));
    const room = () => {
      const now = plan(d, f);
      return Math.max(0, round2(now.pool - (now.sources.find((x) => x.key === id)?.amount || 0)));
    };
    const setTo = (n) => { d.amt[id] = round2(Math.max(0, Math.min(n, room()))); update(); };
    const to = slider(name, setTo, () => openAmountPad({ title: name, value: d.amt[id] || 0, onCommit: (n) => {
      if (n > room() + 0.001) toast(`Only ${fmt(room())} can go to ${name}`);
      setTo(n);
    } }));
    updates.push(() => {
      const value = d.amt[id] || 0;
      const max = Math.max(value, Math.min(need || Infinity, room()));
      to.set({ max, value, text: fmt(value), goal: need ? `of ${fmt(need)}` : "", note: value ? `${fmt(f.avail(id))} → ${fmt(round2(f.avail(id) + value))}` : `${fmt(f.avail(id))} available` });
    });

    // Source rows are built once; which ones show follows what is getting money.
    let group = null;
    const gives = [];
    for (const x of f.sources.filter((o) => o.amount > 0.005)) {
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

    const go = btn(word, { block: true, kind: "primary", onClick: () => save(ctx, d, f) });
    updates.push((now) => {
      go.textContent = now.short > 0.005 ? `${fmt(now.short)} short` : `${word} ${fmt(now.total)}`;
      go.disabled = now.short > 0.005 || !(now.total > 0);
    });

    update();
    return {
      tab: word,
      tight: true,
      body: [
        kicker, total, note, bar, key,
        h("p", { class: "gd-sub", text: "Goes to" }),
        h("div", { class: "gd-pour-to" }, to.el),
        h("p", { class: "gd-sub", text: "Comes from" }),
        ...gives,
      ].filter(Boolean),
      foot: go,
    };
  },
};
