// Guide money moves.
import { h, btn, openPad } from "../ui.js";
import { fmt, monthKey, monthLabel, round2 } from "../util.js";
import { budgetSnapshot, overspentMonths } from "../calc.js";
import { fundGoals, moveMoney } from "../mutate.js";
import { goalNeedOf } from "../fundone.js";
import { opCover, opMove } from "../op.js";
import { catName, openCover, undoToast } from "../views/budget/move.js";
import { openMove } from "../views/budget/movesheet.js";

const RTA_ID = "rta";
const held = (snap, id) => round2(Math.max(0, id === RTA_ID ? snap.free : snap.available[id] || 0));

/** What the destination is short by: overspending, or what its goal still asks for. */
function shortBy(snap, cat, month) {
  if (!cat) return 0;
  return round2(Math.max(-(snap.available[cat.id] || 0), goalNeedOf(cat, snap, month), 0));
}

/** `cover` marks a move as covering overspending. A side left out is asked. */
export function startMove(ctx, { from, to, cover = false } = {}) {
  const d = { from, to, cover, amount: 0, depth: ctx.guideDepth() };
  next(ctx, d);
}

// The next unanswered question; a known shortfall fills the amount in.
function next(ctx, d) {
  if (d.from === undefined) return ctx.guideTo({ id: "mvfrom", d });
  if (d.to === undefined) return ctx.guideTo({ id: "mvto", d });
  if (!d.amount) {
    const month = monthKey();
    const snap = budgetSnapshot(ctx.budget(), month, month);
    d.amount = round2(Math.min(shortBy(snap, ctx.budget().categories.find((c) => c.id === d.to), month), held(snap, d.from)));
  }
  return ctx.guideTo({ id: d.amount ? "mvcheck" : "mvamt", d });
}

const pad = (d, done, onDiscard) => openPad({ title: "Amount", onDiscard, value: d.amount, onCommit: (n) => { if (Math.abs(n) > 0) { d.amount = round2(Math.abs(n)); done(); } } });
const row = (label, value, run) => h("button", { type: "button", class: "gd-row", onclick: run }, h("span", { text: label }), h("span", { class: "gd-amt", text: value }));

const nameOf = (budget, id) => (id === RTA_ID ? "Ready to Assign" : catName(budget, id));
const spot = (s, id) => (id === RTA_ID ? s.snap.free : s.avail(id));

export const MOVES = {
  mvfrom(ctx, s, p) {
    const d = p.d;
    const ids = [RTA_ID, ...[...s.cats].sort((a, b) => s.avail(b.id) - s.avail(a.id)).map((c) => c.id)]
      .filter((id) => id !== d.to && spot(s, id) > 0.005);
    return {
      tab: d.from ? nameOf(s.budget, d.from) : "From",
      title: "Take it from where?",
      say: ids.length ? null : "Nothing has money to move right now.",
      picks: ids.map((id) => ({ label: nameOf(s.budget, id), small: fmt(spot(s, id)), run: () => {
        d.from = id;
        d.amount = Math.min(d.amount, held(s.snap, id));
        if (p.again) ctx.guideBack(); else next(ctx, d);
      } })),
    };
  },

  mvto(ctx, s, p) {
    const d = p.d;
    const need = (id) => shortBy(s.snap, s.cats.find((c) => c.id === id), s.month);
    const ids = [...s.cats.map((c) => c.id).sort((a, b) => (need(b) > 0.005) - (need(a) > 0.005)), RTA_ID].filter((id) => id !== d.from);
    return {
      tab: d.to ? nameOf(s.budget, d.to) : "To",
      title: "Where should it go?",
      picks: ids.map((id) => ({ label: nameOf(s.budget, id), small: need(id) > 0.005 ? `needs ${fmt(need(id))}` : fmt(spot(s, id)), warn: spot(s, id) < -0.005, run: () => {
        d.to = id;
        if (p.again) ctx.guideBack(); else next(ctx, d);
      } })),
    };
  },

  mvamt(ctx, s, p) {
    const d = p.d;
    const done = () => ctx.guideTo({ id: "mvcheck", d });
    return {
      tab: d.amount ? fmt(d.amount) : "Amount",
      kicker: `${nameOf(s.budget, d.from)} has ${fmt(held(s.snap, d.from))}`,
      title: "How much?",
      picks: [{ label: d.amount ? fmt(d.amount) : "Enter the amount", wide: true, run: () => pad(d, done) }],
      links: d.amount ? [{ label: "Next", button: true, run: done }] : [],
      opened: () => { if (!d.amount) pad(d, done, ctx.guideCancel); },
    };
  },

  mvcheck(ctx, s, p) {
    const d = p.d;
    if (d.done) return null;
    const { budget, month } = s;
    const max = held(s.snap, d.from);
    const over = d.amount > max + 0.005;
    const save = () => {
      if (over || !(d.amount > 0)) return;
      const from = d.from === RTA_ID ? null : d.from;
      const to = d.to === RTA_ID ? null : d.to;
      const later = () => overspentMonths(ctx.budget(), monthKey()).find((o) => o.month > month);
      const had = later();
      d.done = true;
      if (d.cover) ctx.updateBudget((b) => fundGoals(b, month, [{ from, to, amount: d.amount }], "cover"), { op: opCover(d.amount) });
      else ctx.updateBudget((b) => moveMoney(b, month, from, to, d.amount), { op: opMove(budget, from, to, d.amount) });
      undoToast(ctx, `Moved ${fmt(d.amount)} to ${nameOf(budget, d.to)}`);
      ctx.guideCut(d.depth);
      // As the full Cover sheet does: covering this month can leave a later one short.
      const short = d.cover && later();
      if (short && !had) { ctx.setMonth(short.month); openCover(ctx, short.month, `Covering ${monthLabel(month)} left ${monthLabel(short.month)} overspent too. You can cover it here.`); }
    };
    const change = (id) => ctx.guideTo({ id, d, again: true });
    return {
      tab: "Check",
      tight: true,
      kicker: d.cover ? "Cover it" : "Move money",
      title: fmt(d.amount),
      body: [
        row("From", nameOf(budget, d.from), () => change("mvfrom")),
        row("To", nameOf(budget, d.to), () => change("mvto")),
        row("Amount", fmt(d.amount), () => pad(d, () => ctx.render())),
        h("p", { class: "gd-sub", text: "Afterwards" }),
        ...[[d.from, -d.amount], [d.to, d.amount]].map(([id, n]) => h("div", { class: "gd-fact" }, h("span", { text: nameOf(budget, id) }), h("b", { text: fmt(round2(spot(s, id) + n)) }))),
        over ? h("p", { class: "gd-say", text: `${nameOf(budget, d.from)} only has ${fmt(max)}.` }) : null,
        h("div", { class: "gd-edit" }, btn(d.cover ? "Cover" : "Move", { block: true, kind: "primary", disabled: over, onClick: save })),
        h("div", { class: "gd-mores" }, h("button", { type: "button", class: "gd-short", text: "Split between several", onclick: () => {
          if (d.cover) openCover(ctx, month, undefined, d.to);
          else openMove(ctx, d.from === RTA_ID ? undefined : d.from, d.to === RTA_ID ? "rta" : d.to);
          ctx.guideCut(d.depth);
        } })),
      ].filter(Boolean),
    };
  },
};
