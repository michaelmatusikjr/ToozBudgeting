// Budget mutations. Each function takes a budget and returns a new one: the public API. The code lives in js/mutate/.
export { touch, setAssigned, moveMoney, planGoalFunding, fundGoals, applyFunding, transferMoney, coverOverspending, planClawback, applyClawback, canUndoMove, undoMove, computeMonthAssignments, applyAssignments } from "./mutate/assign.js";
export { addTransaction, setBufferChoice, setAlwaysCounted, deleteTransactions, lockedOtherSide, resolveDuplicatePair, replaceTransaction, isLocked, unreconcileTransaction, updateTransaction, categoryCanChange, rescaleSplits, setTxCategory, reconcileAccount } from "./mutate/transactions.js";
export { archiveAccount, renameAccount, addAccount, addCreditCard, deleteAccount, setCategory, expiredDateGoals, validateNewDateGoal, applyExpiredGoalResolutions } from "./mutate/accounts.js";
export { addCategory, archiveCategory, archiveFrees, deleteCategory, setMonthNote, setCanonical, addPayee, removePayee, renamePayee, renameBankPayee, unmergeOriginal, unmergeAll, setPayeeCategory, rejectMerge, DEFAULT_GROUPS, DEFAULT_CATS, clearPayeeCategories, confirmCategories, setTransactionsCleared, placeGroup, placeCategory, orderSnapshot, restoreOrder, addGroup, renameGroup, deleteGroup, moveGroup, moveCategory } from "./mutate/categories.js";
export { zeroAccountByUnassign, closeAccountBalance, finishAccountClose, freshBudgetShell, finishWizard, copyCategories } from "./mutate/lifecycle.js";
export { ledgerIncomeMigration } from "./mutate/ledgerIncome.js";
export { normalizeBudget, emptyApp } from "./mutate/normalize.js";
