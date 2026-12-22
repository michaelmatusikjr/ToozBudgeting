// Which categories' Available changed between two versions of a budget.
import { available } from "./calc.js";
import { fmt } from "./util.js";

/** A change in Available with its sign: "+$132.60", "-$18.00". */
export const signed = (n) => `${n > 0 ? "+" : ""}${fmt(n)}`;

// A suggested category counts in Available on arrival, but the change is announced when it's approved:
// a purchase whose approval differs between the two is left out of the side where it's unapproved.
function asApproved(b, other) {
  const ok = new Set((other.transactions || []).filter((t) => t.categoryConfirmed !== false).map((t) => t.id));
  const waiting = (t) => t.categoryConfirmed === false && ok.has(t.id);
  return (b.transactions || []).some(waiting) ? { ...b, transactions: b.transactions.filter((t) => !waiting(t)) } : b;
}

/** Whether `next` holds bank transactions that `prev` didn't. */
export function bankArrivals(prev, next) {
  const had = new Set((prev?.transactions || []).map((t) => t.id));
  return (next?.transactions || []).some((t) => t.bankId && !had.has(t.id));
}

/** Categories whose Available differs. Card payment categories show only when nothing else moved. */
export function availableChanges(prev, next, month) {
  if (!prev || !next || prev === next || prev.id !== next.id) return [];
  [prev, next] = [asApproved(prev, next), asApproved(next, prev)];
  const had = new Set((prev.categories || []).map((c) => c.id));
  const out = [];
  for (const c of next.categories || []) {
    if (c.archived || !had.has(c.id)) continue;
    const from = available(prev, c.id, month), to = available(next, c.id, month);
    if (Math.abs(to - from) > 0.005) out.push({ name: c.name, from, to, card: !!c.creditCardId });
  }
  const spending = out.filter((c) => !c.card);
  return spending.length ? spending : out;
}
