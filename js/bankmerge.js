// Bank merges: both sides of a bank charge that merged into an entry typed in by hand, and the wrong-account check.
import { round2, dateDiffDays, todayKey } from "./util.js";
import { updateTransaction, deleteTransactions, isLocked, touch } from "./mutate.js";

const linkInfo = (budget, plaidAccountId) => budget?.bankLinks?.accounts?.[plaidAccountId] || {};

function entrySide(tx) {
  if (tx.merged?.entry) return tx.merged.entry;
  return { by: tx.addedBy || null, accountId: tx.accountId || null, amount: round2(Math.abs(Number(tx.amount) || 0)), date: tx.date || null, payee: tx.payee || "" };
}

// A record the bank created itself has nothing merged; a typed entry keeps its record as its pending charge posts.
export function mergeNote(budget, tx, bank) {
  if (tx.bankId && !tx.merged) return {};
  return {
    merged: {
      entry: entrySide(tx),
      bank: { institution: linkInfo(budget, bank.plaidAccountId).institution || "", name: bank.name || "", amount: round2(Math.abs(Number(bank.amount) || 0)), date: bank.date || null, pending: !!bank.pending },
    },
  };
}

const created = (tx) => String(tx.id || "").startsWith("plaid-");
const plain = (tx) => (tx.type === "expense" || tx.type === "income") && tx.subtype !== "starting_balance" && !tx.splits?.length;

/** Same amount on another account within 4 days, the entry uncleared and not kept apart. */
export function wrongAccountPairs(budget, today = todayKey()) {
  const txs = budget?.transactions || [];
  const typed = txs.filter((t) => !t.bankId && plain(t) && !t.cleared && t.accountId && !isLocked(budget, t));
  if (!typed.length) return [];
  const bank = txs.filter((t) => t.bankId && created(t) && plain(t) && t.accountId && !isLocked(budget, t) && dateDiffDays(t.date, today) <= 30)
    .sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const used = new Set();
  const out = [];
  for (const bt of bank) {
    let best = null;
    for (const t of typed) {
      if (used.has(t.id) || t.accountId === bt.accountId || t.type !== bt.type) continue;
      if (round2(t.amount) !== round2(bt.amount) || (t.keepApart || []).includes(bt.id)) continue;
      const gap = dateDiffDays(t.date, bt.date);
      if (gap > 4) continue;
      if (!best || gap < best.gap) best = { t, gap };
    }
    if (!best) continue;
    used.add(best.t.id);
    out.push({ typed: best.t, bank: bt });
  }
  return out;
}

/** The typed entry keeps its category, memo and payee. */
export function mergeWrongAccount(budget, typedId, bankTxId) {
  const txs = budget.transactions || [];
  const t = txs.find((x) => x.id === typedId);
  const bt = txs.find((x) => x.id === bankTxId);
  if (!t || !bt || isLocked(budget, t) || isLocked(budget, bt)) return null;
  const note = entrySide(t);
  const patch = { accountId: bt.accountId, date: bt.date, amount: bt.amount };
  if (!t.categoryId && bt.categoryId) Object.assign(patch, { categoryId: bt.categoryId, categoryConfirmed: bt.categoryConfirmed });
  if (!String(t.note || "").trim() && bt.note) patch.note = bt.note;
  let b = updateTransaction(budget, t.id, patch);
  b = deleteTransactions(b, [bt.id], { withPaymentPartner: false });
  const fields = {
    bankId: bt.bankId, bankAccountId: bt.bankAccountId, bankPending: !!bt.bankPending, bankName: bt.bankName, bankPfc: bt.bankPfc || null,
    cleared: !!bt.cleared, keepApart: undefined,
    merged: { entry: note, bank: { institution: linkInfo(budget, bt.bankAccountId).institution || "", name: bt.bankName || bt.payee || "", amount: round2(Math.abs(Number(bt.amount) || 0)), date: bt.date, pending: !!bt.bankPending } },
  };
  return touch(b, { transactions: b.transactions.map((x) => x.id === t.id ? { ...x, ...fields } : x) });
}

export function keepSeparate(budget, typedId, bankTxId) {
  return touch(budget, { transactions: (budget.transactions || []).map((x) => x.id === typedId ? { ...x, keepApart: [...new Set([...(x.keepApart || []), bankTxId])] } : x) });
}
