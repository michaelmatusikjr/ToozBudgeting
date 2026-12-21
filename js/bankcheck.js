// Bank check: does each linked account agree with the balance its bank reports?
import { accountBalances, txBalanceEffect } from "./calc.js";

const FRESH_MS = 3 * 86400000;
let seen = {};

/** What this device last heard from the bank side (bank state: items, lastPull, waiting rows). */
export const noteBankState = (state) => { seen = state || {}; };

const cents = (n) => Math.round(n * 100);

/**
 * `linked`: ids of accounts a connected bank reports on. `off`: those whose balance disagrees.
 * Only a balance this device is caught up with is compared, so a sync still arriving never raises an alert.
 */
export function bankCheck(budget, state = seen, now = Date.now()) {
  const byTarget = new Map();
  for (const item of state.items?.items || []) {
    for (const a of item.accounts || []) {
      const target = budget.bankLinks?.accounts?.[a.id]?.target;
      if (!target || target === "skip") continue;
      let list = byTarget.get(target);
      if (!list) byTarget.set(target, (list = []));
      list.push({ item, a });
    }
  }
  const linked = new Set();
  const off = [];
  const app = byTarget.size ? accountBalances(budget) : {};
  for (const acct of [...(budget.accounts || []), ...(budget.creditCards || [])]) {
    const list = byTarget.get(acct.id);
    if (!list || acct.archived) continue;
    // Without a bank balance there is nothing to compare, so the calendar reminder stays.
    if (list.length !== 1 || list[0].a.balance == null) continue; // one app account, one bank balance
    linked.add(acct.id);
    const [{ item, a }] = list;
    if (item.status !== "ok" || !item.lastSyncAt) continue;
    if (now - item.lastSyncAt > FRESH_MS || !(state.lastPull + 60000 >= item.lastSyncAt)) continue;
    if (state.waitingAccounts?.[a.id] || (state.holdPay || []).some((p) => p.accountId === acct.id)) continue;
    const card = (budget.creditCards || []).some((c) => c.id === acct.id);
    // Banks differ on whether the balance includes charges still pending, so either total counts as a match.
    let posted = app[acct.id] || 0;
    for (const t of budget.transactions || []) {
      if (t.accountId === acct.id && (t.bankPending || !t.cleared)) posted -= txBalanceEffect(t, card);
    }
    if (cents(a.balance) === cents(posted) || cents(a.balance) === cents(app[acct.id] || 0)) continue;
    off.push({ id: acct.id, name: acct.name, card, bank: a.balance, app: Math.round(posted * 100) / 100 });
  }
  return { linked, off };
}
