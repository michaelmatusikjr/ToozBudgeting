// Guide archive or delete for an account that still has something in the way.
import { row, link, primary, say, sub, fact } from "./parts.js";
import { h, openPad, toast } from "../ui.js";
import { fmt, monthKey, monthLabel, round2, ccPayCat } from "../util.js";
import { accountBalances, available } from "../calc.js";
import { closeAccountBalance } from "../mutate.js";
import { requestAccountAction } from "../views/accounts/list.js";
import { accountSources } from "../views/accounts/balance.js";
import { uncategorized } from "../views/accounts/reconcile.js";
import { withUndo } from "../views/budget/move.js";
import { displayName } from "../payees.js";
import { friendlyDate } from "../friendly.js";
import { startTransfer } from "./purchase.js";
import { startMoneyMove } from "./movecard.js";

/** Transactions that block reconciling or closing an account; each opens on its own review card and comes back here. */
export const fixRows = (ctx, budget, list) => list.map((t) => row(displayName(budget, t.originalPayee || t.payee) || "No payee", fmt(Math.abs(t.amount)),
  () => ctx.guideTo({ id: "review", focus: `tx:${t.id}`, only: true }), friendlyDate(t.date)));

export const CLOSING = {
  aclose(ctx, s, p) {
    const a = s.accounts.find((x) => x.id === p.acc);
    if (!a || s.ro) return null;
    const budget = s.budget;
    const card = (budget.creditCards || []).some((c) => c.id === a.id);
    const verb = p.action === "delete" ? "Delete" : "Archive";
    const mine = (budget.transactions || []).filter((t) => t.accountId === a.id);
    const balance = accountBalances(budget)[a.id] || 0;
    const page = (title, body) => ({ tab: verb, tight: true, bar: "cancel", kicker: a.name, title, body: body.filter(Boolean) });
    // The last step is the full screen's own, so the two can't drift.
    const finish = () => requestAccountAction(ctx, a, card, p.action, true);

    const missing = uncategorized(mine);
    if (missing.length) {
      return page("Not yet", [say(`Every transaction needs a confirmed category before you can ${verb.toLowerCase()} this.`), ...fixRows(ctx, budget, missing)]);
    }
    if (p.action === "archive" && mine.some((t) => !t.reconciled)) {
      return page("Reconcile first", [say("Check it against the bank one last time."), primary("Reconcile", () => ctx.guideTo({ id: "rec", acc: a.id, d: {} }))]);
    }
    if (!mine.length && p.action === "delete") return page("Delete it?", [say("It has no transactions. You can undo this right after."), primary("Delete", finish)]);

    if (card) {
      const pay = ccPayCat(budget, a.id);
      const aside = Math.max(0, pay ? available(budget, pay.id, monthKey()) : 0);
      if (balance > 0.005 && aside < balance - 0.005) {
        return page("Still owed", [
          say(`${fmt(balance)} is owed but only ${fmt(aside)} is set aside. Set aside the rest and pay the card off first.`),
          fact(["Short by", fmt(balance - aside)]),
          pay ? primary("Move money to it", () => startMoneyMove(ctx, { main: pay.id, dir: "from" })) : null,
        ]);
      }
      return page(`${verb} it?`, [primary(verb, finish)]);
    }
    if (Math.abs(balance) < 0.005) return page(`${verb} it?`, [say("The balance is zero."), primary(verb, finish)]);

    const others = (budget.accounts || []).filter((x) => x.id !== a.id && !x.archived);
    if (balance < 0) {
      const need = -balance;
      return page("Overdrawn", [
        say(`It's overdrawn by ${fmt(need)}. Add money until it's zero, then ${verb.toLowerCase()} it. Categories can't cover an overdraft.`),
        others.length ? primary("Transfer money in", () => startTransfer(ctx, others[0].id, { to: a.id, amount: need }))
          : say("Record the deposit as a transaction first."),
      ]);
    }

    p.picks ||= {};
    const sources = accountSources(budget);
    const selected = round2(sources.reduce((n, src) => n + Math.min(p.picks[src.key] || 0, src.max), 0));
    const still = Math.max(0, round2(balance - selected));
    const take = (src) => round2(Math.min(src.max, Math.max(0, balance - selected)));
    const autofill = () => {
      let left = balance;
      p.picks = {};
      for (const src of sources) {
        if (left <= 0.005) break;
        p.picks[src.key] = round2(Math.min(src.max, left));
        left = round2(left - p.picks[src.key]);
      }
      ctx.render();
    };
    const move = () => {
      const selections = sources.filter((src) => p.picks[src.key] > 0.004).map((src) => ({ key: src.key, amount: Math.min(p.picks[src.key], src.max) }));
      const res = closeAccountBalance(ctx.budget(), { accountId: a.id, action: p.action, selections, absBalance: balance });
      p.picks = {};
      if (res.budget === ctx.budget()) { toast("Nothing was moved."); return; }
      withUndo(ctx, res.covered ? `${verb}d ${a.name}` : `Moved ${fmt(balance - res.remaining)}`, () => ctx.updateBudget(() => res.budget));
    };
    return page(`${fmt(balance)} left`, [
      say("Move it back to Ready to Assign, or to another account."),
      others.length ? primary("Transfer it", () => startTransfer(ctx, a.id, { amount: balance })) : null,
      sub("Or take it back from your budget"),
      sources.length ? link(["Fill in for me", autofill]) : say("No unspent budgeted money."),
      ...sources.flatMap((src) => {
        const on = p.picks[src.key] > 0;
        return [
          h("button", { type: "button", class: `gd-row gd-tick${on ? " on" : ""}`, "aria-pressed": String(on), onclick: () => { if (on) delete p.picks[src.key]; else p.picks[src.key] = take(src); ctx.render(); } },
            h("i", { "aria-hidden": "true" }),
            h("span", { class: "gd-grow" }, src.label, h("small", { text: `${src.month ? monthLabel(src.month) : "Current"} · ${fmt(src.max)} unspent` })),
            on ? h("span", { class: "gd-amt", text: fmt(p.picks[src.key]) }) : null),
          on ? link([`Change the amount from ${src.label}`, () => openPad({ title: src.label, value: p.picks[src.key], onCommit: (n) => { p.picks[src.key] = round2(Math.min(Math.max(0, n), src.max)); ctx.render(); } })]) : null,
        ];
      }),
      selected > 0.004 ? fact(["Still on the account", still < 0.005 ? "Nothing" : fmt(still)]) : null,
      selected > 0.004 ? primary(still < 0.005 ? verb : "Move what's ticked", move) : null,
    ]);
  },
};
