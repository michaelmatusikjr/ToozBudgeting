// Accounts screen: the list, its rows and menus, rename and account actions.
import { withUndo } from "../budget/move.js";
import { h, btn, openSheet, field, textInput, toast, confirmDialog, bindContextMenu, btnRow } from "../../ui.js";
import { byActivity } from "../../accountorder.js";
import { fmt, isCard, monthKey, ccPayCat } from "../../util.js";
import { accountBalances, available, cardAside, lastReconciledDate, daysSince } from "../../calc.js";
import { renameAccount, archiveAccount, archiveFrees, deleteAccount, hasHistory } from "../../mutate.js";
import { openBalanceResolution, openOverdrawn, openTransfer } from "./balance.js";
import { openAccountPage } from "./page.js";
import { openNewAccount, openReconcile } from "./reconcile.js";

export const NO_DELETE = "It has history, so it can't be deleted.";

export function renderAccounts(root, ctx) {
  const budget = ctx.budget();
  const bal = accountBalances(budget);
  const ro = !!ctx.readOnly();
  const cash = byActivity(budget, (budget.accounts || []).filter((a) => !a.archived));
  const cards = byActivity(budget, (budget.creditCards || []).filter((c) => !c.archived));
  const archived = [
    ...(budget.accounts || []).filter((a) => a.archived).map((a) => ({ ...a, isCard: false })),
    ...(budget.creditCards || []).filter((c) => c.archived).map((c) => ({ ...c, isCard: true })),
  ];
  const totalCash = cash.reduce((s, a) => s + (bal[a.id] || 0), 0);

  const view = h("div", { class: "acc-view" });
  if (cash.length) {
    view.append(h("div", { class: "acc-total" },
      h("div", { class: "acc-total-label", text: "Total cash balance" }),
      h("div", { class: "acc-total-amt", text: fmt(totalCash) }),
    ));
  }

  view.append(sectionHeader("Cash accounts", ro ? null : () => openNewAccount(ctx, false), "+ Add"));
  if (!cash.length) view.append(h("div", { class: "acc-empty", text: "No accounts yet" }));
  else {
    const list = h("div", { class: "acc-list" });
    cash.forEach((a, i) => list.append(accountRow(ctx, a, bal[a.id] || 0, false, i === cash.length - 1)));
    view.append(list);
  }

  view.append(sectionHeader("Credit cards", ro ? null : () => openNewAccount(ctx, true), "+ Add"));
  if (!cards.length) view.append(h("div", { class: "acc-empty", text: "No cards yet" }));
  else {
    const list = h("div", { class: "acc-list" });
    cards.forEach((c, i) => list.append(accountRow(ctx, c, bal[c.id] || 0, true, i === cards.length - 1)));
    view.append(list);
  }

  if (archived.length) {
    const open = !!ctx.ui.showArchived;
    const wrap = h("div", { class: "acc-archived" });
    wrap.append(h("button", {
      class: "acc-archived-toggle", type: "button",
      onclick: () => { ctx.ui.showArchived = !open; ctx.render(); },
    },
      h("span", { class: "acc-archived-label", text: `🗂 Archived (${archived.length})` }),
      h("span", { class: "acc-archived-chev", text: open ? "▲" : "▼" }),
    ));
    if (open) {
      const list = h("div", { class: "acc-list acc-list-archived" });
      archived.forEach((item, i) => list.append(archivedRow(ctx, item, i === archived.length - 1)));
      wrap.append(list);
    }
    view.append(wrap);
  }

  root.append(view);

  if (ctx.ui.focusAccount) {
    const id = ctx.ui.focusAccount;
    ctx.ui.focusAccount = null;
    const item = [...(budget.accounts || []), ...(budget.creditCards || [])].find((a) => a.id === id);
    if (item) openReconcile(ctx, item, isCard(budget, id), bal[id] || 0);
  }
}

function sectionHeader(label, onAdd, addLabel) {
  return h("div", { class: "acc-sec-head" },
    h("div", { class: "acc-sec-label", text: label }),
    onAdd ? btn(addLabel, { kind: "ghost small", onClick: onAdd }) : null,
  );
}

function accountMenuItems(ctx, a, card) {
  const budget = ctx.budget();
  const items = [
    { label: "📊 View transactions", onClick: () => ctx.go("transactions", { accountId: a.id }) },
    { label: "⚖️ Reconcile", edit: true, onClick: () => openReconcile(ctx, a, card, accountBalances(budget)[a.id] || 0) },
  ];
  if (!card) items.push({ label: "💸 Transfer money", edit: true, onClick: () => openTransfer(ctx, a.id) });
  items.push(
    { label: "✏️ Rename", edit: true, onClick: () => openRename(ctx, a, card) },
    { label: "🗂 Archive", edit: true, onClick: () => requestArchive(ctx, a, card) },
    hasHistory(budget, a.id) ? { note: NO_DELETE, edit: true } : { label: "🗑 Delete", danger: true, edit: true, onClick: () => requestDelete(ctx, a, card) },
  );
  return items;
}

function accountRow(ctx, a, balance, card, last) {
  const budget = ctx.budget();
  const recDate = lastReconciledDate(budget, a.id);
  const recDays = recDate ? daysSince(recDate) : null;
  const recLabel = recDate ? (recDays <= 0 ? "✅ Reconciled today" : `✅ Reconciled ${recDays} day${recDays === 1 ? "" : "s"} ago`) : "Never reconciled";
  const row = h("div", { class: `acc-row${last ? " last" : ""}`, tabindex: "0" });
  const meta = h("div", { class: "acc-meta" });
  if (!card) {
    meta.append(
      h("span", { class: "acc-type", text: a.type || "Account" }),
      h("span", { text: " · " }),
      h("span", { class: recDate ? "acc-rec ok" : "acc-rec", text: recLabel }),
    );
  } else {
    // What's owed is the red balance on the right; repeating it here wrapped the line.
    meta.append(h("span", { class: recDate ? "acc-rec ok" : "acc-rec", text: recLabel }));
    const extra = cardAside(budget, a.id, balance)?.extra;
    if (balance <= 0.005) meta.append(" · ", h("span", { class: "acc-paid", text: balance < -0.005 ? `${fmt(-balance)} credit` : "Paid off" }));
    if (extra) meta.append(h("div", { text: `${fmt(extra)} extra set aside` }));
  }
  const amt = h("button", {
    class: `acc-bal${card && balance > 0.005 ? " owed" : card ? " paid" : ""}`,
    type: "button",
    text: card ? (balance > 0.005 ? fmt(-balance) : balance < -0.005 ? fmt(-balance) : "$0.00") : fmt(balance),
    onclick: (e) => { e.stopPropagation(); openAccountPage(ctx, a, card); },
  });
  const nameEl = h("div", { class: "acc-name", text: a.name });
  row.append(h("div", { class: "acc-main" }, nameEl, meta), amt);
  bindContextMenu(row, () => accountMenuItems(ctx, a, card), { readOnly: !!ctx.readOnly(), moreIn: nameEl });
  row.addEventListener("click", () => openAccountPage(ctx, a, card));
  row.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target === row) openAccountPage(ctx, a, card); });
  return row;
}

function archivedRow(ctx, item, last) {
  const row = h("div", { class: `acc-row acc-row-archived${last ? " last" : ""}`, tabindex: "0" });
  const nameEl = h("div", { class: "acc-name", text: item.name });
  row.append(h("div", { class: "acc-main" },
    nameEl,
    h("div", { class: "acc-meta" }, h("span", { class: "acc-type", text: item.isCard ? "Credit Card" : (item.type || "Account") })),
  ));
  bindContextMenu(row, () => [
    { label: "↩ Restore", edit: true, onClick: () => requestArchive(ctx, item, item.isCard) },
    hasHistory(ctx.budget(), item.id) ? { note: NO_DELETE, edit: true } : { label: "🗑 Delete", danger: true, edit: true, onClick: () => requestDelete(ctx, item, item.isCard) },
  ], { readOnly: !!ctx.readOnly(), moreIn: nameEl });
  return row;
}

function openRename(ctx, a, card) {
  const budget = ctx.budget();
  const input = textInput({ value: a.name });
  input.setAttribute("autofocus", "");
  const err = h("div", { class: "acc-form-err" });
  const save = () => {
    const name = input.value.trim();
    err.textContent = "";
    if (!name) { err.textContent = "Name is required."; return; }
    const list = card ? budget.creditCards : budget.accounts;
    if (list.some((x) => x.id !== a.id && x.name.toLowerCase() === name.toLowerCase())) {
      err.textContent = `"${name}" already exists.`;
      return;
    }
    ctx.updateBudget((b) => renameAccount(b, a.id, card, name));
    sheet.close();
  };
  input.addEventListener("input", () => { err.textContent = ""; });
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") save(); });
  const sheet = openSheet({
    title: `Rename ${card ? "Card" : "Account"}`,
    closeLabel: "Discard",
    body: (host) => {
      host.append(
        field("New name", input),
        err,
        btnRow({ label: "Cancel", kind: "ghost", onClick: () => sheet.close() }, { label: "Save", onClick: save }),
      );
      input.focus();
    },
  });
}

/** Deletes an account that was never used. One with history can only be archived. */
export function requestDelete(ctx, a, card) {
  const budget = ctx.budget();
  if (hasHistory(budget, a.id)) { toast(NO_DELETE); return; }
  const start = card ? 0 : accountBalances(budget)[a.id] || 0;
  confirmDialog({
    title: `Delete ${a.name}?`,
    message: `${Math.abs(start) > 0.005 ? `Its starting balance, ${fmt(start)}, comes out of Ready to Assign. ` : ""}You can undo this right after.`,
    confirm: "Delete",
    danger: true,
    onConfirm: () => withUndo(ctx, `Deleted ${a.name}`, () => ctx.updateBudget((b) => deleteAccount(b, a.id, card))),
  });
}

/** Archives an account, or restores an archived one. */
export function requestArchive(ctx, account, card, skipReconcile) {
  const budget = ctx.budget();
  const a = [...(budget.accounts || []), ...(budget.creditCards || [])].find((x) => x.id === account.id) || account;
  if (a.archived) {
    ctx.updateBudget((b) => archiveAccount(b, a.id, card));
    toast("Restored");
    return;
  }
  const txs = (budget.transactions || []).filter((t) => t.accountId === a.id);
  const uncat = txs.filter((t) => t.type === "expense" && t.subtype !== "starting_balance" && !t.splits && (!t.categoryId || t.categoryConfirmed === false));
  if (uncat.length) {
    const count = uncat.length;
    const sheet = openSheet({
      title: `Cannot Archive "${a.name}"`,
      body: (host) => {
        const who = count !== 1 ? "are" : "is";
        host.append(
          h("p", { class: "acc-modal-lede" },
            h("strong", { text: `${count} transaction${count !== 1 ? "s" : ""}` }),
            h("span", { text: ` on this account ${who} missing a category or have an unconfirmed category. All transactions must be categorized and confirmed before you can archive it.` }),
          ),
          btnRow(
            { label: "Cancel", kind: "ghost", onClick: () => sheet.close() },
            { label: "Review transactions", onClick: () => { sheet.close(); ctx.go("transactions", { accountId: a.id, attention: true }); } },
          ),
        );
      },
    });
    return;
  }
  if (!skipReconcile) {
    const openTxs = txs.filter((t) => !t.reconciled);
    if (openTxs.length) {
      openReconcile(ctx, a, card, accountBalances(budget)[a.id] || 0, () => requestArchive(ctx, a, card, true));
      return;
    }
  }
  const balance = accountBalances(ctx.budget())[a.id] || 0;
  const archiveCard = () => {
    const pay = ccPayCat(ctx.budget(), a.id);
    const back = pay && !pay.archived && balance < 0.005 ? archiveFrees(ctx.budget(), pay.id) : 0;
    withUndo(ctx, `Archived ${a.name}${back ? `. ${fmt(back)} came back.` : ""}`, () => ctx.updateBudget((b) => archiveAccount(b, a.id, true)));
  };
  if (card) {
    if (balance <= 0.005) {
      archiveCard();
      return;
    }
    const pay = ccPayCat(ctx.budget(), a.id);
    const setAside = pay ? available(ctx.budget(), pay.id, monthKey()) : 0;
    if (setAside >= balance - 0.005) {
      archiveCard();
      return;
    }
    const short = balance - Math.max(0, setAside);
    const setAsideAmt = Math.max(0, setAside);
    const sheet = openSheet({
      title: `Cannot Archive "${a.name}"`,
      body: (host) => {
        host.append(
          h("p", { class: "acc-modal-lede" },
            h("strong", { text: a.name }),
            h("span", { text: " still has " }),
            h("strong", { class: "acc-err-amt", text: fmt(balance) }),
            h("span", { text: " owed, but your payment category only has " }),
            h("strong", { class: "acc-err-amt", text: fmt(setAsideAmt) }),
            h("span", { text: " set aside — a shortfall of " }),
            h("strong", { class: "acc-err-amt", text: fmt(short) }),
            h("span", { text: "." }),
          ),
          h("p", { class: "acc-modal-lede" },
            h("span", { text: "Budget an additional " }),
            h("strong", { text: fmt(short) }),
            h("span", { text: ` to the ${a.name} payment category, then pay off the card balance before attempting to archive it.` }),
          ),
          btn("OK", { block: true, onClick: () => sheet.close() }),
        );
      },
    });
    return;
  }
  if (Math.abs(balance) < 0.005) {
    withUndo(ctx, `Archived ${a.name}`, () => ctx.updateBudget((b) => archiveAccount(b, a.id, false)));
    return;
  }
  if (balance < -0.005) {
    openOverdrawn(ctx, a, balance);
    return;
  }
  openBalanceResolution(ctx, a, balance);
}
