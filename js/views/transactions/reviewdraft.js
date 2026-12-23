// Fix transactions' unsaved picks: nothing touches the budget until Save. Pure.
import { setTxCategory, updateTransaction, confirmCategories } from "../../mutate.js";
import { needsAttention } from "./filters.js";

/** A category the app guessed (from the payee) that nobody has confirmed yet. */
export function isSuggestedCategory(tx) {
  return !!tx && tx.type === "expense" && !tx.splits && !!tx.categoryId && tx.categoryConfirmed === false;
}

/** draft: { [txId]: { accountId?, categoryId? } }. A categoryId equal to the guess means "keep it". */
export function applyDraft(budget, draft) {
  let next = budget;
  for (const [id, pick] of Object.entries(draft)) {
    if (pick.accountId) next = updateTransaction(next, id, { accountId: pick.accountId });
    if (!pick.categoryId) continue;
    const tx = (next.transactions || []).find((t) => t.id === id);
    if (!tx) continue;
    next = pick.categoryId === tx.categoryId ? confirmCategories(next, [id]) : setTxCategory(next, id, pick.categoryId);
  }
  return next;
}

/** Forgets picks for transactions that were settled or deleted somewhere else in the meantime. */
export function pruneDraft(budget, draft) {
  const open = new Map((budget.transactions || []).filter(needsAttention).map((t) => [t.id, t]));
  for (const [id, pick] of Object.entries(draft)) {
    const tx = open.get(id);
    if (tx?.accountId) delete pick.accountId;
    if (!tx || (!pick.accountId && !pick.categoryId)) delete draft[id];
  }
  return draft;
}
