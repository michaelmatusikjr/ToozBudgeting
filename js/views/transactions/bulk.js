// Changes to many transactions at once, duplicates and hand matching: shared by the full list and the Guide.
import { toast, confirmDialog } from "../../ui.js";
import { deleteTransactions, lockedOtherSide, isLocked, setTxCategory, categoryCanChange, updateTransaction, confirmCategories, setTransactionsCleared, resolveDuplicatePair } from "../../mutate.js";
import { accName, opApprove, opCategorize, opDeleteTx } from "../../op.js";
import { applyBankBatch } from "../../bankmap.js";
import { withUndo } from "../budget/move.js";
import { displayName } from "../../payees.js";
import { RTA } from "../../util.js";
import { FIXED_CATEGORY } from "./fields.js";

const picked = (budget, ids) => (budget.transactions || []).find((t) => ids.includes(t.id));

/** What to ask before one category replaces a split among the picked ones; null when none is split. */
export function splitQuestion(budget, ids) {
  const split = (budget.transactions || []).filter((t) => ids.includes(t.id) && t.splits?.length && categoryCanChange(t) && !isLocked(budget, t));
  if (!split.length) return null;
  const n = split.length, all = ids.length, rest = ids.filter((id) => !split.some((t) => t.id === id));
  const names = (list) => (list.length > 1 ? `${list.slice(0, -1).join(", ")} and ${list.at(-1)}` : list[0]);
  const parts = (t) => names([...new Set(t.splits.map((sp) => budget.categories.find((c) => c.id === sp.categoryId)?.name || (sp.categoryId === RTA ? "Ready to Assign" : "no category")))]);
  return {
    title: rest.length ? `${n} of the ${all} ${n === 1 ? "is" : "are"} split` : n === 1 ? "It's split" : `All ${n} are split`,
    lines: [...split.slice(0, 4).map((t) => `${displayName(budget, t.originalPayee || t.payee) || "No payee"} is split between ${parts(t)}.`), ...(n > 4 ? [`And ${n - 4} more.`] : [])],
    rest,
    only: `Change only the other ${rest.length === 1 ? "one" : rest.length}`,
    replace: `Replace the split${n === 1 ? "" : "s"}${rest.length ? " too" : ""}`,
  };
}

export function bulkCategory(ctx, ids, categoryId) {
  const budget = ctx.budget();
  const fixed = (budget.transactions || []).filter((t) => ids.includes(t.id) && !categoryCanChange(t)).length;
  ctx.updateBudget((b) => ids.reduce((cur, id) => setTxCategory(cur, id, categoryId), b), { op: opCategorize(budget, picked(budget, ids) || {}, categoryId) });
  if (fixed) toast(`${fixed} left unchanged. ${FIXED_CATEGORY}`);
}

/** Reconciled ones are skipped, and so are transfers and card payments: their other half would stay behind. */
export function bulkAccount(ctx, ids, accountId) {
  const paired = (t) => (t.type === "transfer" || t.type === "payment") && !!t.accountId;
  const skipped = (ctx.budget().transactions || []).filter((t) => ids.includes(t.id) && paired(t)).length;
  ctx.updateBudget((b) => ids.reduce((cur, id) => {
    const item = (cur.transactions || []).find((t) => t.id === id);
    return !item || paired(item) || isLocked(cur, item) ? cur : updateTransaction(cur, id, { accountId });
  }, b));
  if (skipped) toast(`${skipped} transfer${skipped === 1 ? " or card payment was" : "s or card payments were"} skipped. Open one to change its accounts.`);
}

/** Says why a transfer or card payment can't be deleted, when its other half is reconciled. */
export function deleteBlocked(ctx, tx) {
  const other = lockedOtherSide(ctx.budget(), tx);
  if (other) toast(`The ${accName(ctx.budget(), other.accountId)} side is reconciled. Unlock that side first, then delete.`);
  return !!other;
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
  const budget = ctx.budget();
  const stuck = (budget.transactions || []).filter((t) => ids.includes(t.id) && !isLocked(budget, t) && lockedOtherSide(budget, t)).length;
  confirmDialog({
    title: "Delete Transactions?",
    message: `Delete ${ids.length} transaction${ids.length !== 1 ? "s" : ""}? Locked (reconciled) transactions will be skipped.${stuck ? ` So will ${stuck} whose other side is reconciled.` : ""}`,
    confirm: "Yes, delete",
    danger: true,
    onConfirm: () => {
      withUndo(ctx, "Deleted", () => ctx.updateBudget((b) => deleteTransactions(b, ids), { op: opDeleteTx(picked(ctx.budget(), ids), ids.length) }));
      done?.();
    },
  });
}

export { duplicatePairs as liveDuplicatePairs } from "../../payees.js";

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
