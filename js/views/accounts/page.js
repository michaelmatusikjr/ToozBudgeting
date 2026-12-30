// Accounts: one account's page: balance and actions on top, its transactions below.
import { h, btn, openSheet, btnRow } from "../../ui.js";
import { fmt, fmtSigned, monthKey } from "../../util.js";
import { accountBalances, cardAside, lastReconciledDate, txBalanceEffect } from "../../calc.js";
import { displayName } from "../../payees.js";
import { friendlyDate } from "../../friendly.js";
import { payingAccount } from "../transactions/import.js";
import { openTx } from "../transactions/edit.js";
import { openMove } from "../budget/move.js";
import { extraLine } from "./extra.js";
import { openTransfer } from "./balance.js";
import { openReconcile } from "./reconcile.js";

const SHOWN = 50;

export function openAccountPage(ctx, account, card) {
  const budget = ctx.budget();
  const ro = !!ctx.readOnly();
  const balance = accountBalances(budget)[account.id] || 0;
  // A tick later: a save closes its sheet just before the new budget is in place.
  const reopen = () => setTimeout(() => {
    const now = ctx.budget() || {};
    const fresh = [...(now.accounts || []), ...(now.creditCards || [])].find((a) => a.id === account.id);
    if (fresh) openAccountPage(ctx, fresh, card);
  });
  const rows = (budget.transactions || []).filter((t) => t.accountId === account.id)
    .sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const reconciled = lastReconciledDate(budget, account.id);
  const aside = card && cardAside(budget, account.id, balance);
  const sheet = openSheet({
    title: account.name,
    closeLabel: "Close",
    body: (host) => {
      const then = (fn) => () => { sheet.close(); fn(); };
      host.append(
        h("div", { class: "cat-sheet-k", text: card ? (balance < -0.005 ? "Credit" : "Owed") : "Balance" }),
        h("div", { class: `cat-left${(card ? balance > 0.005 : balance < -0.005) ? " neg" : ""}`, text: fmt(card ? Math.abs(balance) : balance) }),
        h("p", { class: "cat-sheet-line muted", text: reconciled ? `Reconciled ${friendlyDate(reconciled)}` : "Never reconciled" }),
        ...(aside ? [h("p", { class: "cat-sheet-line muted", text: `${fmt(aside.held)} set aside to pay it` })] : []),
        ...(aside?.extra ? [extraLine(aside.extra, !ro && then(() => { ctx.setMonth(monthKey()); openMove(ctx, aside.pay.id); }))] : []));
      if (!ro) {
        host.append(btnRow({ label: "Reconcile", onClick: then(() => openReconcile(ctx, account, card, balance)) },
          card ? { label: "Pay", kind: "ghost", onClick: then(() => openTransfer(ctx, payingAccount(budget, account.id), null, { toId: account.id, amount: 0, pays: true })) }
            : { label: "Transfer", kind: "ghost", onClick: then(() => openTransfer(ctx, account.id)) }));
      }
      if (!rows.length) host.append(h("p", { class: "cat-sheet-line muted", text: "No transactions yet." }));
      for (const tx of rows.slice(0, SHOWN)) {
        const effect = txBalanceEffect(tx, card);
        const amount = card ? -effect : effect;
        host.append(h("button", { type: "button", class: "cat-tx", onclick: then(() => openTx(ctx, tx, { onClose: reopen })) },
          h("span", { class: "cat-tx-who" }, h("b", { text: displayName(budget, tx.originalPayee || tx.payee) || (tx.type === "payment" ? "Card payment" : tx.type === "transfer" ? "Transfer" : "No payee") }), h("small", { class: "muted", text: friendlyDate(tx.date) })),
          h("span", { class: `cat-tx-amt${amount > 0 ? " in" : ""}`, text: fmtSigned(amount) })));
      }
      if (rows.length) {
        const label = rows.length > SHOWN ? `Showing the latest ${SHOWN}. See all ${rows.length}` : "Search and filter these";
        host.append(btn(label, { kind: "ghost", block: true, onClick: then(() => ctx.go("transactions", { accountId: account.id }, { label: account.name, nav: ctx.nav, reopen })) }));
      }
    },
  });
}
