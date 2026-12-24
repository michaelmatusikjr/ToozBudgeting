// Guide reconciling.
import { row, link, primary, say, sub, fact } from "./parts.js";
import { h, openPad, toast } from "../ui.js";
import { fmt, todayKey } from "../util.js";
import { friendlyDate } from "../friendly.js";
import { accountBalances, findUnclearedSuggestion, txBalanceEffect } from "../calc.js";
import { reconcileAccount, isLocked } from "../mutate.js";
import { opReconcile } from "../op.js";
import { displayName } from "../payees.js";
import { openTx } from "../views/transactions/edit.js";
import { gapAmount, nextTicks, startsTicked, uncategorized } from "../views/accounts/reconcile.js";

const who = (b, t) => displayName(b, t.originalPayee || t.payee) || (t.type === "payment" ? "Card payment" : t.type === "transfer" ? "Transfer" : "No payee");

export const RECONCILE = {
  rec(ctx, s, p) {
    const d = p.d;
    const a = s.accounts.find((x) => x.id === p.acc);
    if (!a || s.ro || d.done) return null;
    const budget = s.budget;
    const card = (budget.creditCards || []).some((c) => c.id === a.id);
    const all = (budget.transactions || []).filter((t) => t.accountId === a.id);
    const missing = uncategorized(all).length;
    if (missing) {
      return {
        tab: "Reconcile",
        tight: true,
        kicker: a.name,
        title: "Not yet",
        say: `${missing} transaction${missing === 1 ? " needs" : "s need"} a confirmed category before reconciling.`,
        body: [primary("Fix them", () => ctx.guideAway(() => ctx.go("transactions", { accountId: a.id, attention: true })))],
      };
    }
    const effect = (t) => txBalanceEffect(t, card);
    const open = all.filter((t) => !isLocked(budget, t)).sort((x, y) => y.date.localeCompare(x.date));
    // Ticks set by hand survive an added or edited transaction; a new one starts ticked if it has posted.
    const byId = new Map(open.map((t) => [t.id, t]));
    const ids = open.map((t) => t.id);
    d.ticks = nextTicks(d.ticks || new Set(), d.ids || [], ids, (id) => startsTicked(byId.get(id)));
    d.ids = ids;
    d.date ||= todayKey();
    const computed = accountBalances(budget)[a.id] || 0;
    const posted = computed - open.filter((t) => !startsTicked(t)).reduce((n, t) => n + effect(t), 0);
    const real = d.real ?? Math.round(posted * 100) / 100;
    const ticked = computed - open.filter((t) => !d.ticks.has(t.id)).reduce((n, t) => n + effect(t), 0);
    const diff = Math.round((real - ticked) * 100) / 100;
    const matches = Math.abs(diff) < 0.005;
    const enter = () => openPad({ title: card ? "Owed on your statement" : "Balance at your bank", value: real, allowNegative: !card, onCommit: (n) => {
      d.real = n;
      // Untick what would explain the gap, as the full screen does.
      d.ticks = new Set(open.filter(startsTicked).map((t) => t.id));
      const gap = n - computed;
      if (Math.abs(gap) >= 0.005) for (const id of findUnclearedSuggestion(open.map((t) => ({ ...t, amount: effect(t) })), gap) || []) d.ticks.delete(id);
      ctx.render();
    } });
    const finish = (adjust) => {
      d.done = true;
      const before = ctx.state;
      ctx.updateBudget((b) => reconcileAccount(b, a.id, d.date, adjust, [...d.ticks]), { op: opReconcile(ctx.budget(), a.id) });
      if (ctx.state !== before) toast(`Reconciled through ${friendlyDate(d.date)}`);
      ctx.guideCancel();
    };
    const date = h("input", { type: "date", value: d.date, max: todayKey(), "aria-label": "Date" });
    date.addEventListener("change", () => { d.date = date.value || d.date; ctx.render(); });
    return {
      tab: "Reconcile",
      tight: true,
      kicker: a.name,
      title: "Reconcile",
      body: [
        row(card ? "Statement says owed" : "Bank says", fmt(real), enter),
        h("label", { class: "gd-row gd-date" }, h("span", { text: "Date" }), h("span", { class: "gd-amt", text: `${d.date === todayKey() ? "Today" : friendlyDate(d.date)} ›` }), date),
        fact(["Ticked here", fmt(ticked)]),
        fact(["Difference", matches ? "None, it matches" : fmt(diff)]),
        matches ? primary("Finish", () => finish(0)) : primary(`Adjust by ${fmt(diff)} and finish`, () => finish(diff)),
        link(["Add a transaction", () => openTx(ctx, { accountId: a.id, date: d.date, payee: "", type: "expense", amount: gapAmount(diff, card) }, { onClose: () => setTimeout(() => ctx.render(), 0) })]),
        sub(open.length ? "Untick what hasn't cleared" : "Nothing left to reconcile"),
        ...open.map((t) => {
          const on = d.ticks.has(t.id);
          return h("button", { type: "button", class: `gd-row gd-tick${on ? " on" : ""}`, "aria-pressed": String(on), onclick: () => { if (on) d.ticks.delete(t.id); else d.ticks.add(t.id); ctx.render(); } },
            h("i", { "aria-hidden": "true" }),
            h("span", { class: "gd-grow" }, who(budget, t), h("small", { text: friendlyDate(t.date) })),
            h("span", { class: "gd-amt", text: fmt(effect(t)) }));
        }),
      ],
    };
  },
};
