// Transactions: the selection toolbar, docked over the tab bar so it never covers a row.
import { withUndo } from "../budget/move.js";
import { h, toast, confirmDialog } from "../../ui.js";
import { deleteTransactions, isLocked, confirmCategories, setTransactionsCleared } from "../../mutate.js";
import { opApprove, opDeleteTx } from "../../op.js";
import { openTx } from "./edit.js";
import { openBulkAccount, openBulkCat } from "./fix.js";

const ICONS = {
  edit: '<path d="M4 20h4L19 9l-4-4L4 16v4z"/><path d="m13.5 6.5 4 4"/>',
  confirm: '<path d="m5 12 5 5L20 7"/>',
  tag: '<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1.4"/>',
  account: '<path d="M3 10l9-6 9 6M5 10v8M10 10v8M14 10v8M19 10v8M3 20h18"/>',
  clear: '<circle cx="12" cy="12" r="8.5"/><path d="m8.5 12 2.5 2.5 4.5-5"/>',
  unclear: '<circle cx="12" cy="12" r="8.5"/><path d="M8.5 8.5l7 7"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
};

function toolBtn(name, label, run, danger) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  svg.innerHTML = ICONS[name];
  return h("button", { type: "button", class: `bulk-tool${danger ? " danger" : ""}`, onclick: run }, svg, h("span", { text: label }));
}

/** Which tools the toolbar shows for the selected transactions, in order (at most six, so they fit a phone). */
export function selectionTools(budget, selected) {
  const txs = budget.transactions || [];
  const selTxs = [...selected].map((id) => txs.find((tx) => tx.id === id)).filter(Boolean);
  const hasSuggested = selTxs.some((tx) => !tx.splits && tx.categoryConfirmed === false && tx.categoryId && tx.type === "expense");
  const allCleared = selTxs.length > 0 && selTxs.every((tx) => tx.cleared || isLocked(budget, tx));
  return [
    ...(selected.size === 1 ? ["edit"] : []),
    ...(hasSuggested ? ["confirm"] : []),
    "category", "account", allCleared ? "unclear" : "clear", "delete",
  ];
}

/**
 * The toolbar for the rows in `selected`. `rows` are the rows the list shows (Select all picks those);
 * `endSelection` clears the selection without moving the list.
 */
export function selectionBar(ctx, { budget, rows, selected, endSelection }) {
  const txs = budget.transactions || [];
  const allIds = rows.map((tx) => tx.id);
  const allOn = allIds.length > 0 && allIds.every((id) => selected.has(id));
  const first = () => txs.find((item) => selected.has(item.id));
  const run = {
    edit: () => toolBtn("edit", "Edit", () => {
      const tx = first();
      selected.clear();
      if (tx) openTx(ctx, tx); else ctx.render();
    }),
    confirm: () => toolBtn("confirm", "Confirm", () => {
      ctx.updateBudget((b) => confirmCategories(b, [...selected]), { op: opApprove(budget, first()) });
      selected.clear();
      toast("Categories confirmed");
    }),
    category: () => toolBtn("tag", "Category", () => openBulkCat(ctx)),
    account: () => toolBtn("account", "Account", () => openBulkAccount(ctx)),
    clear: () => toolBtn("clear", "Clear", () => setCleared(true)),
    // Reconciled rows stay cleared.
    unclear: () => toolBtn("unclear", "Unclear", () => setCleared(false)),
    delete: () => toolBtn("trash", "Delete", () => confirmDialog({
      title: "Delete Transactions?",
      message: `Delete ${selected.size} transaction${selected.size !== 1 ? "s" : ""}? Locked (reconciled) transactions will be skipped.`,
      confirm: "Yes, delete",
      danger: true,
      onConfirm: () => {
        withUndo(ctx, "Deleted", () => ctx.updateBudget((b) => deleteTransactions(b, [...selected]), { op: opDeleteTx(first(), selected.size) }));
        selected.clear();
      },
    }), true),
  };
  function setCleared(on) {
    const ids = [...selected].filter((id) => on || !isLocked(budget, txs.find((t) => t.id === id)));
    selected.clear();
    ctx.updateBudget((b) => setTransactionsCleared(b, ids, on));
    toast(on ? "Marked as cleared" : "Marked as uncleared");
  }
  const tools = selectionTools(budget, selected).map((name) => run[name]());

  return h("div", { class: "bulk", role: "toolbar", "aria-label": "Selected transactions" },
    h("div", { class: "bulk-head" },
      h("span", { class: "bulk-count", text: `${selected.size} selected` }),
      h("button", { class: "bulk-link", type: "button", text: allOn ? "Deselect all" : "Select all", onclick: () => {
        if (allOn) selected.clear();
        else allIds.forEach((id) => selected.add(id));
        if (selected.size) ctx.render(); else endSelection();
      } }),
      h("button", { class: "bulk-link done", type: "button", text: "Done", onclick: endSelection }),
    ),
    h("div", { class: "bulk-tools" }, ...tools),
  );
}
