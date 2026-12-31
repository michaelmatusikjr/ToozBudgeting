// Checks on the budget math: the money check, reconcile dates and cards short of money.
import { monthKey, round2, todayKey } from "./util.js";
import { accountBalances, available, cardRefundsWaiting, cardUncredited, cardWaiting, countedCategory, creditOverspent, dataMonths, inflowsOf, readyToAssign, txBalanceEffect } from "./calc.js";

/**
 * Money check: every dollar in the bank (plus any credit on a card) must be in a category or in Ready to Assign.
 * Allowed for: this month's credit overspending (card debt, not missing cash), spending with no category yet and card
 * payments whose bank side is missing (each has its own alert), and the frozen inflowAdjust of older budgets.
 */
export function moneyGap(budget, mk, today = monthKey()) {
  const end = `${mk}-31`;
  const cards = new Set((budget.creditCards || []).map((c) => c.id));
  const bal = {};
  for (const a of budget.accounts || []) bal[a.id] = Number(a.balance) || 0;
  for (const c of budget.creditCards || []) bal[c.id] = Number(c.balance) || 0;
  let uncategorized = 0, halfPaid = 0;
  for (const tx of budget.transactions || []) {
    if (!tx.date || tx.date > end) continue;
    if (bal[tx.accountId] !== undefined) bal[tx.accountId] += txBalanceEffect(tx, cards.has(tx.accountId));
    if (tx.type === "expense" && !countedCategory(tx) && !tx.splits?.length && !cards.has(tx.accountId)) uncategorized += Number(tx.amount) || 0;
    if (tx.type === "payment" && tx.paymentLinkStatus === "broken" && cards.has(tx.accountId)) halfPaid += Math.abs(Number(tx.amount) || 0);
  }
  let have = 0;
  for (const a of budget.accounts || []) have += bal[a.id];
  for (const c of budget.creditCards || []) have += Math.max(0, -bal[c.id]);
  const mb = budget.monthlyBudgets || {};
  const inf = inflowsOf(budget);
  let inCats = 0;
  for (const cat of budget.categories || []) inCats += available(budget, cat.id, mk, mb, inf);
  const overspent = Object.values(creditOverspent(budget, mb)[mk] || {}).reduce((t, v) => t + v, 0);
  const adjust = Object.entries(budget.inflowAdjust || {}).reduce((t, [k, v]) => (k <= mk ? t + (Number(v) || 0) : t), 0);
  const waits = Object.entries(cardUncredited(budget)).reduce((t, [k, v]) => (k <= mk ? t + v : t), 0);
  return round2(have - inCats - readyToAssign(budget, mk, mb, inf, today) - overspent + uncategorized - halfPaid - waits + adjust);
}

const moneyCheckCache = new WeakMap();

/** null when the books balance this month; otherwise { month, gap } naming the first month that is off. */
export function moneyCheck(budget, today = monthKey()) {
  if (!budget) return null;
  const hit = moneyCheckCache.get(budget);
  if (hit && hit.today === today) return hit.result;
  const months = dataMonths(budget).filter((m) => m <= today);
  let result = null;
  if (months.length) {
    const last = months[months.length - 1];
    if (Math.abs(moneyGap(budget, last, today)) > 0.005) {
      for (const m of months) {
        const gap = moneyGap(budget, m, today);
        if (Math.abs(gap) > 0.005) { result = { month: m, gap }; break; }
      }
    }
  }
  moneyCheckCache.set(budget, { today, result });
  return result;
}

export function lastReconciledDate(budget, accId) {
  const acc = (budget.accounts || []).find((a) => a.id === accId) || (budget.creditCards || []).find((c) => c.id === accId);
  const txDate = (budget.transactions || [])
    .filter((tx) => tx.reconciled && tx.accountId === accId)
    .map((tx) => tx.date)
    .sort()
    .pop();
  const candidates = [acc?.reconciledDate, acc?.lastReconciledDisplay, txDate].filter(Boolean);
  return candidates.length ? candidates.sort().pop() : null;
}

export function daysSince(dateStr, today = todayKey()) {
  const a = new Date(`${today}T00:00:00`).getTime();
  const b = new Date(`${dateStr}T00:00:00`).getTime();
  return Math.round((a - b) / 86400000);
}

export function reconcileAge(budget, accId, today = todayKey()) {
  const when = lastReconciledDate(budget, accId);
  if (!when) return "old";
  const days = daysSince(when, today);
  return days <= 0 ? "today" : days <= 7 ? "week" : "old";
}

export function staleReconcile(budget, today = todayKey()) {
  const cutoff = (() => {
    const [y, m, d] = today.split("-").map(Number);
    const dt = new Date(y, m - 1, d);
    dt.setDate(dt.getDate() - 30);
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
  })();
  const stale = [];
  for (const a of budget.accounts || []) {
    if (a.archived) continue;
    const when = lastReconciledDate(budget, a.id);
    if (!when || when < cutoff) stale.push({ id: a.id, name: a.name, isCard: false, when: when || null });
  }
  for (const c of budget.creditCards || []) {
    if (c.archived) continue;
    const when = lastReconciledDate(budget, c.id);
    if (!when || when < cutoff) stale.push({ id: c.id, name: c.name, isCard: true, when: when || null });
  }
  return stale;
}

export function ccMismatches(budget, month) {
  const bal = accountBalances(budget, month);
  const out = [];
  for (const cc of budget.creditCards || []) {
    if (cc.archived) continue;
    const pay = (budget.categories || []).find((c) => c.creditCardId === cc.id);
    if (!pay) continue;
    const owed = bal[cc.id] || 0;
    const setAside = available(budget, pay.id, month);
    const waiting = cardWaiting(budget, cc.id, month);
    const held = round2(setAside + waiting);
    const due = Math.max(0, owed);
    if (held < due - 0.005) out.push({ card: cc, pay, owed: due, setAside, waiting, short: round2(due - Math.max(0, held) + (due ? 0 : -held)), need: round2(due - held) });
  }
  return out;
}


/** Extra leaves out what a payment dated later or a waiting refund will use. */
export function cardAside(budget, cardId) {
  const pay = (budget.categories || []).find((c) => c.creditCardId === cardId && !c.archived);
  if (!pay) return null;
  const now = monthKey();
  const spare = [now, ...dataMonths(budget).filter((k) => k > now)].map((k) => available(budget, pay.id, k) - Math.max(0, accountBalances(budget, k)[cardId] || 0));
  return { pay, held: available(budget, pay.id, now), extra: Math.max(0, round2(Math.min(...spare) - cardRefundsWaiting(budget, cardId))) };
}

export const cardsWithExtra = (budget) => (budget.creditCards || []).filter((c) => !c.archived && cardAside(budget, c.id)?.extra).length;

/** Transactions whose signed amounts sum to -target, newest first. */
export function findUnclearedSuggestion(txList, target) {
  const need = Math.round(-target * 100);
  if (need === 0 || !txList?.length) return null;
  const sorted = [...txList].sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const cents = sorted.map((tx) => Math.round(round2(Number(tx.amount)) * 100));
  if (sorted.length > 22) return null;
  let reach = new Map([[0, null]]);
  for (let i = 0; i < sorted.length; i++) {
    const additions = [];
    for (const [sum] of reach) {
      const next = sum + cents[i];
      if (!reach.has(next)) additions.push([next, { idx: i, prev: sum }]);
    }
    for (const [s, info] of additions) reach.set(s, info);
    if (reach.has(need)) break;
  }
  if (!reach.has(need)) return null;
  const ids = [];
  let cur = need;
  while (cur !== 0) {
    const info = reach.get(cur);
    if (!info) break;
    ids.push(sorted[info.idx].id);
    cur = info.prev;
  }
  return ids.length ? ids : null;
}
