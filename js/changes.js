// Which categories' Available changed between two versions of a budget.
import { available } from "./calc.js";
import { fmt } from "./util.js";

/** A change in Available with its sign: "+$132.60", "-$18.00". */
export const signed = (n) => `${n > 0 ? "+" : ""}${fmt(n)}`;

/** Categories whose Available differs. Card payment categories show only when nothing else moved. */
export function availableChanges(prev, next, month) {
  if (!prev || !next || prev === next || prev.id !== next.id) return [];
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
