// Budget mutations: normalizing a loaded budget, and an empty app.
import { uid, RTA } from "../util.js";
import { stamp } from "./assign.js";
import { reindexIfNeeded } from "./categories.js";
import { ledgerIncomeMigration } from "./ledgerIncome.js";
import { withoutDefaultCategory } from "./payeeDefaults.js";

export function normalizeBudget(b) {
  const txs = (b.transactions || []).map((tx) => {
    const t = { ...tx, originalPayee: tx.originalPayee !== undefined ? tx.originalPayee : tx.payee, cleared: !!tx.cleared };
    // Older versions saved an overdrawn opening balance as negative income, which showed as positive.
    if (t.type === "income" && Number(t.amount) < 0) return { ...t, type: "expense", categoryId: RTA, amount: -Number(t.amount) };
    return t;
  });
  const migrated = ledgerIncomeMigration(b, txs);
  const budget = {
    id: b.id || uid(),
    name: b.name || "Budget",
    createdAt: b.createdAt || stamp(),
    archived: !!b.archived,
    ownerId: b.ownerId || null,
    accounts: (b.accounts || []).map((a) => ({ balance: 0, archived: false, type: "checking", ...a })),
    creditCards: (b.creditCards || []).map((c) => ({ balance: 0, archived: false, ...c })),
    categoryGroups: reindexIfNeeded(b.categoryGroups || []),
    categories: reindexIfNeeded((b.categories || []).map((c) => ({ rollover: "rollover", archived: false, ...c }))),
    monthlyBudgets: b.monthlyBudgets || {},
    incomeFromLedger: true,
    inflowAdjust: migrated.inflowAdjust,
    transactions: migrated.transactions,
    payees: (b.payees || []).map((p) => ({
      id: p.id || uid(), name: p.name,
      suggestedCategoryId: withoutDefaultCategory(p).suggestedCategoryId, canonicalName: p.canonicalName || p.name,
      ...(p.added ? { added: true } : {}),
    })),
    mergeExcludeWords: b.mergeExcludeWords || ["TST*"],
    asks: b.asks || [],
    conflicts: b.conflicts || [],
    pendingDuplicates: b.pendingDuplicates || [],
    rejectedMerges: b.rejectedMerges || [],
    moneyMoveLog: b.moneyMoveLog || [],
    categoryNotes: b.categoryNotes || {},
    csvMappings: b.csvMappings || {},
    bankLinks: b.bankLinks || {},
    reminders: b.reminders || [],
    ...(b.places && Object.keys(b.places).length ? { places: b.places } : {}),
    ...(b.firstSteps === true ? { firstSteps: true } : {}),
    ...(b.monthCardSeen ? { monthCardSeen: b.monthCardSeen } : {}),
  };
  return budget;
}

export function emptyApp() {
  return { sv: 1, setupComplete: false, activeBudgetId: null, activeUserId: null, users: [], budgets: [] };
}
