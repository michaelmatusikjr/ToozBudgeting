// Move money rules.
import { monthKey, monthLabel, nextMonth, prevMonth, round2 } from "../util.js";
import { available, budgetSnapshot, budgetStart, monthAccessible, overspentMonths } from "../calc.js";
import { goalFor } from "../goalhistory.js";
import { transferMoney } from "../mutate.js";
import { goalNeedOf, goalOrder } from "../fundone.js";

export const RTA = "rta";

export function moveMonths(budget, today = monthKey()) {
  const out = [today];
  const start = budgetStart(budget) || today;
  for (let m = prevMonth(today), i = 0; i < 12 && m >= start; i++, m = prevMonth(m)) if (monthAccessible(budget, m, today)) out.unshift(m);
  for (let m = nextMonth(today), i = 0; i < 12 && monthAccessible(budget, m, today); i++, m = nextMonth(m)) out.push(m);
  return out;
}

/** Every month that can be looked at: from the budget's first to a year ahead. */
export function viewMonths(budget, today = monthKey()) {
  const out = moveMonths(budget, today).filter((m) => m >= today);
  const start = budgetStart(budget) || today;
  for (let m = prevMonth(today), i = 0; i < 4000 && m >= start; i++, m = prevMonth(m)) out.unshift(m);
  return out;
}

export const freeNow = (budget, today = monthKey()) => budgetSnapshot(budget, today, today).free;
export const assignedIn = (budget, id, m) => Number(budget.monthlyBudgets?.[m]?.[id] || 0);
export const assignedLater = (budget, id, today = monthKey()) =>
  round2(Object.keys(budget.monthlyBudgets || {}).filter((m) => m > today).reduce((n, m) => n + assignedIn(budget, id, m), 0));

// Past months never give, and receive only to cover overspending there (suggested to Mickey Dec 29).
export function monthsFor(budget, id, receiving, today = monthKey()) {
  const open = moveMonths(budget, today).filter((m) => m >= today);
  if (!receiving || id === RTA) return open;
  return [...overspentMonths(budget, today).filter((o) => o.month < today && o.cats.some((c) => c.id === id)).map((o) => o.month), ...open];
}

const cache = new WeakMap();

/** The most a category can give in a month without that month or a later one going (further) below zero. */
export function held(budget, id, month, today = monthKey()) {
  if (id === RTA) return round2(Math.max(0, freeNow(budget, today)));
  if (month < today) return 0;
  const seen = cache.get(budget) || cache.set(budget, new Map()).get(budget);
  const key = `${id} ${month} ${today}`;
  if (seen.has(key)) return seen.get(key);
  const mb = budget.monthlyBudgets || {};
  const months = moveMonths(budget, today).filter((m) => m >= month);
  const floor = months.map((m) => Math.min(0, available(budget, id, m)));
  const assigned = assignedIn(budget, id, month);
  // A later month gives only what it was assigned.
  const top = round2(Math.max(0, month > today ? Math.min(assigned, available(budget, id, month)) : available(budget, id, month)));
  const safe = (n) => {
    const trial = { ...mb, [month]: { ...mb[month], [id]: round2(assigned - n) } };
    return months.every((m, i) => available(budget, id, m, trial) >= floor[i] - 0.005);
  };
  let most = top;
  if (!safe(top)) {
    let lo = 0, hi = Math.round(top * 100);
    while (lo < hi) { const mid = Math.ceil((lo + hi) / 2); if (safe(mid / 100)) lo = mid; else hi = mid - 1; }
    most = lo / 100;
  }
  seen.set(key, most);
  return most;
}

/** Selector groups; a category appears once. */
export function moveChoices(budget, dir, skip, today = monthKey()) {
  const cats = (budget.categories || []).filter((c) => !c.archived);
  const seen = new Set(skip);
  const take = (rows) => rows.filter((r) => !seen.has(r.id) && seen.add(r.id));
  const snap = budgetSnapshot(budget, today, today);
  const avail = (id) => (id === RTA ? snap.free : snap.available[id] || 0);
  const row = (id, month = today, extra = {}) => ({ id, month, ...extra });
  const groups = [];
  const group = (title, rows) => { const list = take(rows); if (list.length) groups.push({ title, rows: list }); };
  if (dir === "to") {
    group("Overspent, oldest first", overspentMonths(budget, today).flatMap((o) => o.cats.map((c) => row(c.id, o.month, { bad: true }))));
    group("Underfunded this month", cats.filter((c) => goalNeedOf(c, snap, today) > 0.005).map((c) => row(c.id, today, { need: goalNeedOf(c, snap, today) })));
    group("Savings goals", cats.filter((c) => goalFor(c, today)?.type === "savings").map((c) => row(c.id)));
    group("Everything else", [row(RTA), ...cats.map((c) => row(c.id))]);
    return groups;
  }
  // Mickey's order (Dec 29).
  group("Ready to Assign", held(budget, RTA, today, today) > 0 ? [row(RTA)] : []);
  group("This month", cats.filter((c) => held(budget, c.id, today, today) > 0.005).sort((a, b) => avail(b.id) - avail(a.id)).map((c) => row(c.id)));
  for (const m of moveMonths(budget, today).filter((k) => k > today).reverse()) {
    const rank = (c) => ({ undefined: 0, savings: 1 }[goalFor(c, m)?.type] ?? 2);
    group(monthLabel(m), cats.map((c) => ({ c, give: held(budget, c.id, m, today) }))
      .filter((x) => x.give > 0.005)
      .sort((a, b) => rank(a.c) - rank(b.c) || b.give - a.give)
      .map(({ c, give }) => row(c.id, m, { give })));
  }
  return groups;
}

/** "to": the main row gives. "from": the others do. */
export function moveList(dir, main, items) {
  return items.filter((i) => i.n > 0.005).map((i) => {
    const [a, b] = dir === "to" ? [main, i] : [i, main];
    return { from: a.id === RTA ? null : a.id, fromMonth: a.month, to: b.id === RTA ? null : b.id, toMonth: b.month, amount: round2(i.n) };
  });
}

/** A month's unmet goals in saved order while money lasts; a savings goal starts at zero, listed once. */
export function autoRows(budget, month, money, items, by, today = monthKey()) {
  const snap = budgetSnapshot(budget, month, today);
  const savings = (c) => goalFor(c, month)?.type === "savings";
  const unmet = (c) => (savings(c) ? (goalFor(c, month).target || 0) - (snap.available[c.id] || 0) : goalNeedOf(c, snap, month)) > 0.005;
  const listed = (c) => items.some((i) => i.id === c.id && (i.month === month || savings(c)));
  const cats = (budget.categories || []).filter((c) => !c.archived && unmet(c) && !listed(c));
  let left = round2(Math.max(0, money));
  return goalOrder(cats, month, by.saved, by.sortKey, budget.categoryGroups || [])
    .sort((a, b) => savings(a) - savings(b))
    .map((c) => {
      const want = savings(c) ? 0 : goalNeedOf(c, snap, month);
      const n = round2(Math.min(want, left));
      left = round2(left - n);
      return { id: c.id, month, n, want };
    });
}

export const withRows = (budget, items, today = monthKey()) => transferMoney(budget, today, moveList("to", { id: RTA, month: today }, items));

/** Through the last month with money assigned, plus one. */
export function autoMonths(budget, today = monthKey()) {
  const mb = budget.monthlyBudgets || {};
  const last = Object.keys(mb).filter((m) => m > today && Object.values(mb[m]).some((v) => Number(v) > 0.005)).sort().at(-1) || today;
  const cats = (budget.categories || []).filter((c) => !c.archived);
  const out = [];
  for (let month = today; month <= nextMonth(last); month = nextMonth(month)) {
    const snap = budgetSnapshot(budget, month, today);
    out.push({ month, need: round2(cats.reduce((n, c) => n + goalNeedOf(c, snap, month), 0)) });
  }
  return out;
}

/** The first month from now with a goal still to fill, counting the card's rows. */
export function nextAuto(budget, items, money, by, today = monthKey(), after = "") {
  const preview = withRows(budget, items, today);
  for (const month of moveMonths(preview, today).filter((m) => m >= today && m > after)) {
    const rows = autoRows(preview, month, money, items, by, today);
    if (rows.some((r) => r.want > 0)) return { month, rows };
  }
  return null;
}
