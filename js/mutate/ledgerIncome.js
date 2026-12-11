// One-time move of an older budget's stored monthly income to income from the ledger.
import { round2, RTA } from "../util.js";
import { inflowsOf } from "../calc.js";

/**
 * Older budgets stored income as a monthly total that two devices could overwrite. Income now comes
 * from the ledger. This runs once per budget: imported "Ready to Assign" outflows (expenses with no
 * category that the stored total accounts for) become lines categorized to Ready to Assign, and any
 * difference that's left is kept as a fixed per-month amount so Ready to Assign doesn't move.
 * Remove once no budget or backup without `incomeFromLedger` can be loaded (older backups need it).
 */
export function ledgerIncomeMigration(b, transactions) {
  const stored = b.inflows || {};
  const adjust = { ...(b.inflowAdjust || {}) };
  if (b.incomeFromLedger || !Object.keys(stored).length) return { transactions, inflowAdjust: adjust };
  const derived = inflowsOf({ accounts: b.accounts, creditCards: b.creditCards, transactions, inflowAdjust: {} });
  const months = new Set([...Object.keys(stored), ...Object.keys(derived)]);
  const convert = new Set();
  for (const mk of months) {
    const diff = round2((Number(stored[mk]) || 0) - (derived[mk] || 0));
    if (Math.abs(diff) < 0.005) continue;
    const cand = transactions.filter((t) => t.date?.startsWith(mk) && t.type === "expense" && !t.categoryId
      && !t.splits?.length && t.subtype !== "starting_balance" && Number(t.amount));
    let best = 0;
    if (cand.length && cand.length <= 16) {
      const cents = cand.map((t) => Math.round(Number(t.amount) * 100));
      const want = Math.round(-diff * 100);
      let bestCount = Infinity;
      for (let mask = 1; mask < (1 << cand.length); mask++) {
        let sum = 0; let count = 0;
        for (let i = 0; i < cand.length; i++) if (mask & (1 << i)) { sum += cents[i]; count++; }
        if (sum === want && count < bestCount) { best = mask; bestCount = count; }
      }
    }
    let left = diff;
    for (let i = 0; i < cand.length; i++) {
      if (!(best & (1 << i))) continue;
      convert.add(cand[i].id);
      left = round2(left + Number(cand[i].amount));
    }
    if (Math.abs(left) >= 0.005) adjust[mk] = round2((adjust[mk] || 0) + left);
  }
  const next = convert.size
    ? transactions.map((t) => (convert.has(t.id) ? { ...t, categoryId: RTA, categoryConfirmed: true } : t))
    : transactions;
  return { transactions: next, inflowAdjust: adjust };
}
