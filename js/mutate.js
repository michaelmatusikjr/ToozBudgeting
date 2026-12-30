// Budget mutations. Each function takes a budget and returns a new one: the public API. The code lives in js/mutate/.
export { touch, setAssigned, moveMoney, planGoalFunding, fundGoals, applyFunding, transferMoney, coverOverspending, planClawback, applyClawback, canUndoMove, undoOverspends, undoMove, computeMonthAssignments, applyAssignments } from "./mutate/assign.js";
export { addTransaction, setBufferChoice, setAlwaysCounted, deleteTransactions, lockedOtherSide, lockedSideText, accountGone, resolveDuplicatePair, replaceTransaction, isLocked, unreconcileTransaction, updateTransaction, categoryCanChange, rescaleSplits, setTxCategory, reconcileAccount } from "./mutate/transactions.js";
export { archiveAccount, renameAccount, addAccount, addCreditCard, deleteAccount, hasHistory, setCategory, expiredDateGoals, validateNewDateGoal, applyExpiredGoalResolutions } from "./mutate/accounts.js";
export { addCategory, archiveCategory, archiveFrees, cardKeeps, rolloverFrom, deleteCategory, setMonthNote, setCanonical, addPayee, removePayee, unmergeOriginal, unmergeAll, setPayeeCategory, rejectMerge, DEFAULT_GROUPS, DEFAULT_CATS, clearPayeeCategories, confirmCategories, setTransactionsCleared, placeGroup, placeCategory, orderSnapshot, restoreOrder, addGroup, renameGroup, deleteGroup, moveGroup, moveCategory } from "./mutate/categories.js";
export { payeeEdit, mergeEditedPayee } from "./mutate/payeeEdit.js";
export { zeroAccountByUnassign, closeAccountBalance, freshBudgetShell, finishWizard, copyCategories } from "./mutate/lifecycle.js";
export { ledgerIncomeMigration } from "./mutate/ledgerIncome.js";
export { normalizeBudget, emptyApp } from "./mutate/normalize.js";
