// Which Available amounts changed.
import { available, globalFree, inflowsOf } from "./calc.js";
import { fmt, round2 } from "./util.js";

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

// Only money coming into or out of Ready to Assign counts, so assigning and moving money don't name it.
function readyChange(prev, next, month) {
  const total = (b) => Object.values(inflowsOf(b)).reduce((s, v) => s + v, 0);
  if (Math.abs(total(next) - total(prev)) <= 0.005) return [];
  // A closed account whose money came out of a category leaves it as it was.
  const from = round2(globalFree(prev, month)), to = round2(globalFree(next, month));
  return Math.abs(to - from) > 0.005 ? [{ name: "Ready to Assign", from, to, ready: true }] : [];
}

/** Ready to Assign (when money reaches it) and the categories whose Available differs. Card payment categories show only when nothing else moved. */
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
  return [...readyChange(prev, next, month), ...(spending.length ? spending : out)];
}
