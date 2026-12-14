// Which budget opens after a fresh sign-in on a device: the pure rules behind the budget picker.
import { hasBudgetAccess } from "./account.js";

/** Budgets this person can open here: not archived, and in their access list. */
export function budgetChoices(state, account) {
  return (state?.budgets || []).filter((b) => !b.archived && hasBudgetAccess(account, b.id));
}

/**
 * What the first screen after a fresh sign-in shows: "wait" until the household's budgets have arrived,
 * "pick" when there are two or more to choose from, otherwise "skip" (one opens by itself; none opens setup).
 * Waits while unlinked because the first link replaces this device's budgets with the household's.
 */
export function pickerStep(state, account, st = {}) {
  const many = budgetChoices(state, account).length > 1;
  if (st.error) return many ? "pick" : "skip";
  if (!account?.linked) return "wait";
  if (many) return "pick";
  return st.busy ? "wait" : "skip";
}

/** State after the picker is skipped: the flag is cleared and an openable budget is active. */
export function skipPicker(state, account) {
  const choices = budgetChoices(state, account);
  const keep = choices.some((b) => b.id === state.activeBudgetId);
  return { ...state, pickBudget: false, activeBudgetId: keep || !choices.length ? state.activeBudgetId : choices[0].id };
}
