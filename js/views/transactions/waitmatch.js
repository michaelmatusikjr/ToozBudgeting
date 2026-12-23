// Transactions: card-payment halves the bank sent whose other side hasn't arrived yet, and a way to pick the other account by hand.
import { h, openSheet, btnRow, toast } from "../../ui.js";
import { fmt } from "../../util.js";
import { applyBankBatch } from "../../bankmap.js";
import { art } from "../../art.js";

/** Collapsed by default, like Pending at the bank. */
export function waitingSection(ctx) {
  const items = ctx.ui.holdPay || [];
  if (!items.length) return null;
  const open = !!ctx.ui.waitOpen;
  const budget = ctx.budget();
  const nameOf = (id) => [...(budget.accounts || []), ...(budget.creditCards || [])].find((a) => a.id === id)?.name || "Account";
  const sec = h("section", { class: "tx-unclr-sec" + (open ? " open" : "") },
    h("button", { class: "tx-unclr-head", type: "button", "aria-expanded": String(open), onclick: () => { ctx.ui.waitOpen = !open; ctx.render(); } },
      h("span", { class: "tx-unclr-title" }, h("strong", { text: "Waiting for match" }), h("span", { class: "tx-unclr-sub", text: "Card payments waiting for their other half" })),
      h("span", { class: "tx-unclr-count", text: String(items.length) }),
      art(open ? "chevU" : "chevD"),
    ));
  if (open) {
    sec.append(h("div", { class: "tx-list" }, ...items.map((it) => h("button", { class: "tx tx-wait", type: "button", onclick: () => openPickOther(ctx, it) },
      h("span", { class: "tx-payee" }, h("span", { class: "tx-payee-name", plain: it.name })),
      h("span", { class: "tx-amt", text: fmt(it.amount) }),
      h("span", { class: "tx-bot tx-wait-sub", plain: `${nameOf(it.accountId)} · needs the ${it.card ? "bank" : "card"} side · tap to choose` }),
    ))));
  }
  return sec;
}

function openPickOther(ctx, it) {
  const budget = ctx.budget();
  const opts = it.card ? (budget.accounts || []).filter((a) => !a.archived) : (budget.creditCards || []).filter((c) => !c.archived);
  const sel = h("select", { class: "input" }, ...opts.map((a) => h("option", { value: a.id, plain: a.name })));
  const sheet = openSheet({
    title: it.card ? "Which account paid this?" : "Which card was paid?",
    body: (host) => {
      host.append(h("p", { class: "hint", text: `${it.name} for ${fmt(it.amount)} is waiting for the other side. If you know it, pick the ${it.card ? "account" : "card"}; otherwise leave it and it joins up when the other side arrives.` }));
      host.append(sel);
      host.append(btnRow({ label: "Not now", kind: "ghost", onClick: () => sheet.close() }, { label: "Use this one", disabled: ctx.readOnly() || !opts.length, onClick: () => {
        const t = it.raw;
        if (!t) { sheet.close(); return; }
        ctx.updateBudget((b) => applyBankBatch(b, { v: 1, itemId: it.itemId, institution: "", accounts: [], added: [t], modified: [], removed: [] }, { pairWith: { [t.transaction_id]: sel.value } }).budget,
          { op: { action: "transaction-edited", label: "Matched a card payment by hand" } });
        ctx.ui.holdPay = (ctx.ui.holdPay || []).filter((x) => x.id !== it.id);
        sheet.close();
        toast("Payment added");
      } }));
    },
  });
}
