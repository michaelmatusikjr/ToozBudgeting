// Changes to many transactions at once, duplicates and hand matching: shared by the full list and the Guide.
import { toast, confirmDialog } from "../../ui.js";
import { deleteTransactions, isLocked, setTxCategory, categoryCanChange, updateTransaction, confirmCategories, setTransactionsCleared, resolveDuplicatePair } from "../../mutate.js";
import { opApprove, opCategorize, opDeleteTx } from "../../op.js";
import { applyBankBatch } from "../../bankmap.js";
import { withUndo } from "../budget/move.js";
import { FIXED_CATEGORY } from "./fields.js";

const picked = (budget, ids) => (budget.transactions || []).find((t) => ids.includes(t.id));

export function bulkCategory(ctx, ids, categoryId) {
  const budget = ctx.budget();
  const fixed = (budget.transactions || []).filter((t) => ids.includes(t.id) && !categoryCanChange(t)).length;
  ctx.updateBudget((b) => ids.reduce((cur, id) => setTxCategory(cur, id, categoryId), b), { op: opCategorize(budget, picked(budget, ids) || {}, categoryId) });
  if (fixed) toast(`${fixed} left unchanged. ${FIXED_CATEGORY}`);
}

/** Reconciled ones are skipped. */
export function bulkAccount(ctx, ids, accountId) {
  ctx.updateBudget((b) => ids.reduce((cur, id) => {
    const item = (cur.transactions || []).find((t) => t.id === id);
    return !item || isLocked(cur, item) ? cur : updateTransaction(cur, id, { accountId });
  }, b));
}

export function bulkConfirm(ctx, ids) {
  ctx.updateBudget((b) => confirmCategories(b, ids), { op: opApprove(ctx.budget(), picked(ctx.budget(), ids)) });
  toast("Categories confirmed");
}

/** Reconciled rows stay cleared. */
export function bulkCleared(ctx, ids, on) {
  const budget = ctx.budget();
  const can = ids.filter((id) => on || !isLocked(budget, (budget.transactions || []).find((t) => t.id === id)));
  ctx.updateBudget((b) => setTransactionsCleared(b, can, on));
  toast(on ? "Marked as cleared" : "Marked as uncleared");
}

export function bulkDelete(ctx, ids, done) {
  confirmDialog({
    title: "Delete Transactions?",
    message: `Delete ${ids.length} transaction${ids.length !== 1 ? "s" : ""}? Locked (reconciled) transactions will be skipped.`,
    confirm: "Yes, delete",
    danger: true,
    onConfirm: () => {
      withUndo(ctx, "Deleted", () => ctx.updateBudget((b) => deleteTransactions(b, ids), { op: opDeleteTx(picked(ctx.budget(), ids), ids.length) }));
      done?.();
    },
  });
}

export function liveDuplicatePairs(budget) {
  const has = (id) => (budget.transactions || []).some((t) => t.id === id);
  return (budget.pendingDuplicates || []).filter((p) => has(p.newTxId) && has(p.existingTxId));
}

/** keep: "left" (the new one), "right" or "both". False when nothing could be done. */
export function resolveDupe(ctx, pair, keep) {
  if (ctx.readOnly()) { toast("View only — this budget can’t be edited"); return false; }
  let error = null;
  const run = () => ctx.updateBudget((b) => {
    const out = resolveDuplicatePair(b, pair, keep);
    error = out.error || null;
    return error ? null : out.budget;
  });
  if (keep === "both") run(); else withUndo(ctx, "Deleted the other one", run);
  if (error) toast(error);
  return !error;
}

/** A card payment half still waiting for its other side, joined to the account picked by hand. */
export function matchWaiting(ctx, it, accountId) {
  const t = it.raw;
  if (!t || ctx.readOnly()) return;
  ctx.updateBudget((b) => applyBankBatch(b, { v: 1, itemId: it.itemId, institution: "", accounts: [], added: [t], modified: [], removed: [] }, { pairWith: { [t.transaction_id]: accountId } }).budget,
    { op: { action: "transaction-edited", label: "Matched a card payment by hand" } });
  toast("Payment added");
}
