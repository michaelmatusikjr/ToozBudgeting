// Cover math.
import { round2 } from "../util.js";
import { available, overspentMonths } from "../calc.js";

/** Where `amount` goes to cover a category: its oldest short month first, since that money rolls into later ones. */
export function coverSplit(budget, id, amount, today) {
  let trial = budget;
  let left = round2(amount);
  const out = [];
  for (const { month, cats } of overspentMonths(budget, today)) {
    if (left < 0.005 || !cats.some((c) => c.id === id)) continue;
    const n = round2(Math.min(left, -available(trial, id, month)));
    if (n < 0.005) continue;
    out.push({ month, n });
    const mb = trial.monthlyBudgets || {};
    trial = { ...trial, monthlyBudgets: { ...mb, [month]: { ...mb[month], [id]: round2((mb[month]?.[id] || 0) + n) } } };
    left = round2(left - n);
  }
  return out;
}

/** Every overspent category, with what it takes to cover all its short months, the first of them, and the `parts` by month. */
export function overspent(budget, today) {
  const ids = new Set(overspentMonths(budget, today).flatMap((o) => o.cats.map((c) => c.id)));
  return [...ids].map((id) => {
    const parts = coverSplit(budget, id, Infinity, today);
    return { id, need: round2(parts.reduce((n, p) => n + p.n, 0)), since: parts[0]?.month, parts };
  }).filter((o) => o.need > 0.005);
}

/** The budget as it will be once `over`, from `overspent`, is covered, wherever the money comes from. */
export function covered(budget, over) {
  const months = { ...budget.monthlyBudgets };
  for (const { id, parts } of over) for (const { month, n } of parts) months[month] = { ...months[month], [id]: round2((months[month]?.[id] || 0) + n) };
  return { ...budget, monthlyBudgets: months };
}

/** dests: [{ id, n }]; sources: [{ id, month, n }] (id null is Ready to Assign). Returns transferMoney moves. */
export function coverMoves(budget, dests, sources, today) {
  const pool = sources.map((s) => ({ ...s }));
  const moves = [];
  for (const d of dests) {
    for (const part of coverSplit(budget, d.id, d.n, today)) {
      let need = part.n;
      for (const s of pool) {
        const n = round2(Math.min(need, s.n));
        if (n < 0.005) continue;
        moves.push({ from: s.id, fromMonth: s.month, to: d.id, toMonth: part.month, amount: n });
        need = round2(need - n);
        s.n = round2(s.n - n);
      }
    }
  }
  return moves;
}
