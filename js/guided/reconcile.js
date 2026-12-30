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
import { fixRows } from "./closeacct.js";
import { MINUS_CARD, gapAmount, nextTicks, startsTicked, uncategorized } from "../views/accounts/reconcile.js";

const who = (b, t) => displayName(b, t.originalPayee || t.payee) || (t.type === "payment" ? "Card payment" : t.type === "transfer" ? "Transfer" : "No payee");

export const RECONCILE = {
  rec(ctx, s, p) {
    const d = p.d;
    const a = s.accounts.find((x) => x.id === p.acc);
    if (!a || s.ro || d.done) return null;
    const budget = s.budget;
    const card = (budget.creditCards || []).some((c) => c.id === a.id);
    const all = (budget.transactions || []).filter((t) => t.accountId === a.id);
    const missing = uncategorized(all);
    if (missing.length) {
      return {
        tab: "Reconcile",
        tight: true,
        bar: "cancel",
        kicker: a.name,
        title: "Not yet",
        say: "These need a confirmed category before reconciling.",
        body: fixRows(ctx, budget, missing),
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
    // The bank's number comes from the person, never from here: until then nothing can be finished.
    const known = d.real !== undefined;
    const real = d.real ?? 0;
    const ticked = computed - open.filter((t) => !d.ticks.has(t.id)).reduce((n, t) => n + effect(t), 0);
    const diff = Math.round((real - ticked) * 100) / 100;
    const matches = known && Math.abs(diff) < 0.005;
    let typed = false;
    const enter = () => openPad({ title: card ? "Owed on your statement" : "Balance at your bank", value: real, allowNegative: true, onChange: () => { typed = true; }, onCommit: (n) => {
      if (!known && !n && !typed) { toast("Type 0 if the balance is zero"); return; }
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
    const bank = row(card ? "Statement says owed" : "Bank says", known ? fmt(real) : "Enter it", enter);
    bank.classList.toggle("gd-need", !known);
    const off = h("div", {}, primary("Finish", () => {}), h("p", { class: "gd-say gd-mid", text: `Enter ${card ? "what your statement says" : "your bank's balance"} to finish.` }));
    off.querySelector("button").disabled = true;
    return {
      tab: "Reconcile",
      tight: true,
      kicker: a.name,
      title: "Reconcile",
      body: [
        bank,
        card ? say(MINUS_CARD) : null,
        h("label", { class: "gd-row gd-date" }, h("span", { text: "Date" }), h("span", { class: "gd-amt", text: `${friendlyDate(d.date)}\u00a0›` }), date),
        fact(["Ticked here", fmt(ticked)]),
        fact(["Difference", !known ? "Not known yet" : matches ? "None, it matches" : fmt(diff)]),
        !known ? off : matches ? primary("Finish", () => finish(0)) : primary(`Adjust by ${fmt(diff)} and finish`, () => finish(diff)),
        link(["Add a transaction", () => openTx(ctx, { accountId: a.id, date: d.date, payee: "", type: "expense", amount: known ? gapAmount(diff, card) : 0 }, { onClose: () => setTimeout(() => ctx.render(), 0) })]),
        sub(open.length ? "Untick what hasn't cleared" : "Nothing left to reconcile"),
        ...open.map((t) => {
          const on = d.ticks.has(t.id);
          return h("button", { type: "button", class: `gd-row gd-tick${on ? " on" : ""}`, "aria-pressed": String(on), onclick: () => { if (on) d.ticks.delete(t.id); else d.ticks.add(t.id); ctx.render(); } },
            h("i", { "aria-hidden": "true" }),
            h("span", { class: "gd-grow" }, who(budget, t), h("small", { text: friendlyDate(t.date) })),
            h("span", { class: "gd-amt", text: fmt(effect(t)) }));
        }),
      ].filter(Boolean),
    };
  },
};
