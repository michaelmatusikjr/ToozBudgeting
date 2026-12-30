// Cover math.
import { round2 } from "../util.js";
import { available, ccMismatches, overspentMonths } from "../calc.js";
import { comingBills } from "../bills.js";

/** Oldest short month first: that money rolls into later ones. */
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

/** `since` is the first short month; `parts` is by month. */
export function overspent(budget, today) {
  const ids = new Set(overspentMonths(budget, today).flatMap((o) => o.cats.map((c) => c.id)));
  return [...ids].map((id) => {
    const parts = coverSplit(budget, id, Infinity, today);
    return { id, need: round2(parts.reduce((n, p) => n + p.n, 0)), since: parts[0]?.month, parts };
  }).filter((o) => o.need > 0.005);
}

export function covered(budget, over) {
  const months = { ...budget.monthlyBudgets };
  for (const { id, parts } of over) for (const { month, n } of parts) months[month] = { ...months[month], [id]: round2((months[month]?.[id] || 0) + n) };
  return { ...budget, monthlyBudgets: months };
}

/** A cover card's list. `first` is the bill on top, or the card's payment category; `need` caps a card. */
export function shortages(budget, { what = "over", first, need = Infinity }, today) {
  const one = (id, month, n, more) => ({ id, need: n, parts: [{ month, n }], ...more });
  if (what === "bills") {
    const list = comingBills(budget).short.map((bill) => one(bill.categoryId, bill.month, bill.short, { key: bill.key, bill }));
    return [...list.filter((x) => x.key === first), ...list.filter((x) => x.key !== first)];
  }
  if (what === "card") return ccMismatches(budget, today).filter((m) => m.pay.id === first).map((m) => one(first, today, Math.min(need, m.need), { key: first }));
  return overspent(budget, today).map((o) => ({ ...o, key: o.id }));
}

/** For transferMoney; `gives` has id null for Ready to Assign. */
export function coverMoves(gets, gives) {
  const pool = gives.map((s) => ({ ...s }));
  const moves = [];
  for (const g of gets) {
    let left = g.n;
    for (const part of g.parts) {
      let need = round2(Math.min(part.n, left));
      left = round2(left - need);
      for (const s of pool) {
        const n = round2(Math.min(need, s.n));
        if (n < 0.005) continue;
        moves.push({ from: s.id, fromMonth: s.month, to: g.id, toMonth: part.month, amount: n });
        need = round2(need - n);
        s.n = round2(s.n - n);
      }
    }
  }
  return moves;
}
