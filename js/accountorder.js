// Busiest accounts first.
import { daysSince } from "./util.js";

export const ACTIVE_DAYS = 90;

/** Most transactions in the last 90 days first, then most ever; ties keep the given order. */
export function byActivity(budget, accounts) {
  const counts = new Map();
  for (const t of budget.transactions || []) {
    if (t.subtype === "starting_balance") continue;
    const recent = daysSince(t.date) <= ACTIVE_DAYS ? 1 : 0;
    // A card payment is activity on the card and on the account that paid it.
    for (const id of [t.accountId, t.paymentFromAccountId]) {
      if (!id) continue;
      const c = counts.get(id) || [0, 0];
      counts.set(id, [c[0] + recent, c[1] + 1]);
    }
  }
  const of = (a) => counts.get(a.id) || [0, 0];
  return [...accounts].sort((a, b) => of(b)[0] - of(a)[0] || of(b)[1] - of(a)[1]);
}
