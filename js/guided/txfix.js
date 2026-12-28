// Guide duplicates and card payment matching, one question per card.
import { h, btn } from "../ui.js";
import { fmt } from "../util.js";
import { friendlyDate } from "../friendly.js";
import { signedAmount } from "../txInfo.js";
import { stillWaiting } from "../bankmap.js";
import { byActivity } from "../accountorder.js";
import { liveDuplicatePairs, matchWaiting, resolveDupe } from "../views/transactions/bulk.js";
import { who } from "./cards.js";

const keyOf = (it) => it.id;

function side(ctx, budget, t, keep) {
  const account = [...(budget.accounts || []), ...(budget.creditCards || [])].find((a) => a.id === t.accountId)?.name;
  const category = budget.categories.find((c) => c.id === t.categoryId)?.name;
  return h("div", { class: "gd-dupe" },
    h("button", { type: "button", class: "gd-row", onclick: () => ctx.guideTo({ id: "tx", tx: t.id }) },
      h("span", { class: "gd-grow" }, h("b", { text: who(budget, t) }), h("small", { text: [friendlyDate(t.date), account, category, t.note && `“${t.note}”`].filter(Boolean).join(" · ") })),
      h("span", { class: "gd-amt", text: signedAmount(budget, t) })),
    ctx.readOnly() ? null : btn("Keep only this one", { block: true, onClick: keep }));
}

export const TXFIX = {
  txdupes(ctx, s) {
    const budget = s.budget;
    const pairs = liveDuplicatePairs(budget);
    if (!pairs.length) return { tab: "Duplicates", title: "No duplicates left", links: [{ label: "Back", run: () => ctx.guideBack() }] };
    const pair = pairs[0];
    const of = (id) => budget.transactions.find((t) => t.id === id);
    const keep = (which) => () => { if (resolveDupe(ctx, pair, which)) ctx.render(); };
    return {
      tab: "Duplicates",
      bar: "back",
      tight: true,
      kicker: pairs.length > 1 ? `${pairs.length} to check` : "Last one",
      title: "Are these the same?",
      body: [
        side(ctx, budget, of(pair.newTxId), keep("left")),
        side(ctx, budget, of(pair.existingTxId), keep("right")),
        h("div", { class: "gd-mores" }, h("button", { type: "button", class: "gd-short", text: "They're different, keep both", onclick: keep("both") })),
      ],
    };
  },

  txwait(ctx, s) {
    const items = stillWaiting(s.budget, ctx.ui.holdPay);
    const nameOf = (id) => s.accounts.find((a) => a.id === id)?.name || "Account";
    return {
      tab: "Matching",
      title: items.length ? "Waiting for a match" : "Nothing waiting",
      say: items.length ? "Card payments where the bank has sent only one side." : null,
      body: items.map((it) => h("button", { type: "button", class: "gd-row", onclick: () => ctx.guideTo({ id: "txmatch", wait: keyOf(it) }) },
        h("span", { class: "gd-grow" }, h("b", { text: it.name }), h("small", { text: `${nameOf(it.accountId)} · needs the ${it.card ? "bank" : "card"} side` })),
        h("span", { class: "gd-amt", text: fmt(it.amount) }))),
    };
  },

  txmatch(ctx, s, p) {
    const it = stillWaiting(s.budget, ctx.ui.holdPay).find((x) => keyOf(x) === p.wait);
    if (!it) return null;
    const options = byActivity(s.budget, (it.card ? s.budget.accounts || [] : s.budget.creditCards || []).filter((a) => !a.archived));
    return {
      tab: "Match",
      bar: "cancel",
      kicker: `${it.name} · ${fmt(it.amount)}`,
      title: it.card ? "Which account paid this?" : "Which card was paid?",
      say: "If you don't know, go back. It joins up when the other side arrives.",
      picks: s.ro ? [] : options.map((a) => ({ label: a.name, run: () => { matchWaiting(ctx, it, a.id); ctx.guideBack(); } })),
    };
  },
};
