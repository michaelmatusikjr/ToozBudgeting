// Money bar rules.
import { round2 } from "../util.js";
import { budgetSnapshot } from "../calc.js";
import { goalFor } from "../goalhistory.js";
import { held } from "./moveplan.js";

export const RTA = "rta";
const rank = (cat, mk) => ({ undefined: 0, savings: 1 }[goalFor(cat, mk)?.type] ?? 2);
const usable = (budget) => (budget.categories || []).filter((c) => !c.archived && !c.creditCardId);

// Order (Mickey, Dec 28): RTA, later months (furthest first: no goal, savings, rest), then this month, unpicked.
export function pourSources(budget, month, today) {
  const last = month > today ? month : today;
  const free = budgetSnapshot(budget, last, today).free;
  const out = [{ key: RTA, catId: null, name: "Ready to Assign", amount: round2(Math.max(0, free)), auto: true, group: "" }];
  const mb = budget.monthlyBudgets || {};
  for (const mk of Object.keys(mb).filter((k) => k > last).sort().reverse()) {
    out.push(...usable(budget)
      .map((c) => ({ c, amount: held(budget, c.id, mk, today) }))
      .filter((x) => x.amount > 0.005)
      .sort((a, b) => rank(a.c, mk) - rank(b.c, mk) || b.amount - a.amount)
      .map(({ c, amount }) => ({ key: `${c.id}@${mk}`, catId: c.id, fromMonth: mk, name: c.name, amount, auto: true, group: mk })));
  }
  out.push(...usable(budget)
    .map((c) => ({ c, amount: held(budget, c.id, today, today) }))
    .filter((x) => x.amount > 0.005)
    .sort((a, b) => b.amount - a.amount)
    .map(({ c, amount }) => ({ key: c.id, catId: c.id, ...(month === today ? {} : { fromMonth: today }), name: c.name, amount, auto: false, group: "now" })));
  return out;
}

export function pourTake(total, sources, locks = {}) {
  const take = {};
  let left = round2(Math.max(0, total));
  const give = (s, n) => { const got = round2(Math.max(0, Math.min(n, s.amount, left))); if (got > 0) take[s.key] = got; left = round2(left - got); };
  for (const s of sources) if (s.key in locks) give(s, locks[s.key]);
  for (const s of sources) if (!(s.key in locks) && s.auto) give(s, s.amount);
  return { take, short: left };
}

export function pourMoves(dests, sources, take) {
  const pool = sources.filter((s) => take[s.key] > 0).map((s) => ({ s, left: take[s.key] }));
  const moves = [];
  for (const d of dests) {
    let need = round2(d.amount);
    for (const p of pool) {
      if (need < 0.005) break;
      const n = round2(Math.min(need, p.left));
      if (n < 0.005) continue;
      moves.push({ from: p.s.catId, ...(p.s.fromMonth ? { fromMonth: p.s.fromMonth } : {}), to: d.id === RTA ? null : d.id, amount: n });
      need = round2(need - n);
      p.left = round2(p.left - n);
    }
  }
  return moves;
}
