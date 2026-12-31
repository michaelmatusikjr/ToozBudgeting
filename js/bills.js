// Regular bills, learned from what was already paid. Pure.
import { displayName, isAccountPayee } from "./payees.js";
import { budgetSnapshot, monthHasAssigned } from "./calc.js";
import { addDays, monthKey, nextMonth, prevMonth, round2, todayKey, RTA } from "./util.js";

export const BILL_DAYS = 14;
const LATE_DAYS = 7;
const MONTH = 365.25 / 12;
const LAST = 6;
const UTILITY = /electric|energy|power|water|utilit|sewer|trash|waste|internet|broadband|phone|wireless|mobile|insurance|mortgage|loan|\bbills?\b/i;
const num = (key) => Math.round(Date.parse(`${key}T12:00:00Z`) / 864e5);
const gap = (a, b) => num(b) - num(a);
const daysIn = (mk) => new Date(Date.UTC(+mk.slice(0, 4), +mk.slice(5, 7), 0)).getUTCDate();
const onDay = (mk, day) => `${mk}-${String(Math.min(day, daysIn(mk))).padStart(2, "0")}`;
const later = (mk, n) => { for (; n > 0; n--) mk = nextMonth(mk); return mk; };
const amount = (t) => round2(t.amount);
const same = (a, b) => Math.abs(a - b) < 0.005;

const gapDays = (a, b) => Math.min(Math.abs(a - b), 31 - Math.abs(a - b));
function usualDay(list) {
  const days = list.map((t) => +t.date.slice(8));
  const cost = (d) => days.reduce((n, x) => n + gapDays(d, x), 0);
  return days.reduce((best, d) => (cost(d) <= cost(best) ? d : best));
}

// 1, 3, 6 or 12 months between payments, or 0. One skipped month is fine.
function rhythm(list) {
  const l = list.slice(-LAST);
  const steps = l.slice(1).map((t, i) => { const g = gap(l[i].date, t.date); const k = Math.round(g / MONTH); return { k, off: Math.abs(g - k * MONTH) }; });
  if (!steps.length || steps.some((s) => !s.k)) return 0;
  const near = (n) => steps.every((s) => s.off <= n);
  const skipped = steps.filter((s) => s.k === 2).length;
  if (near(6.5) && steps.every((s) => s.k <= 2) && skipped <= 1 && steps.length - skipped >= 2) return 1;
  for (const k of [3, 6]) if (steps.length >= 2 && near(12) && steps.slice(-2).every((s) => s.k === k)) return k;
  const last = steps.at(-1);
  return last.k === 12 && last.off <= 12 ? 12 : 0;
}

/** Paying twice in one month doesn't hide a bill. */
function withoutExtra(list) {
  const l = list.slice(-LAST - 1);
  const i = l.findIndex((t, n) => n && gap(l[n - 1].date, t.date) < 20);
  if (i < 0) return null;
  return [l.filter((_, n) => n !== i), l.filter((_, n) => n !== i - 1)].find((x) => x.length >= 3 && rhythm(x) === 1) || null;
}

const steadyAmount = (list) => {
  const l = list.slice(-LAST).map(amount);
  return l.some((a) => l.filter((b) => same(a, b)).length * 2 >= l.length && l.filter((b) => same(a, b)).length > 1);
};
const alike = (list, share) => { const l = list.slice(-3).map(amount); return Math.max(...l) - Math.min(...l) <= share * Math.max(...l); };

function payments(budget, today) {
  const by = new Map();
  const since = addDays(today, -800);
  for (const t of budget.transactions || []) {
    if (t.type !== "expense" || t.subtype || t.draft || t.placeholder || t.transferAccountId || !t.date || (t.date < since && !t.notBill) || !(Number(t.amount) > 0) || (!t.splits?.length && t.categoryId === RTA)) continue;
    const name = displayName(budget, t.originalPayee || t.payee);
    if (!name || isAccountPayee(budget, name)) continue;
    (by.get(name) || by.set(name, []).get(name)).push(t);
  }
  for (const list of by.values()) list.sort((a, b) => a.date.localeCompare(b.date));
  return by;
}

// Among many purchases, equal amounts a month apart can be chance.
const sharp = (l) => l.slice(-5).every((t) => gapDays(+t.date.slice(8), +l.at(-1).date.slice(8)) <= 3);

function groupsOf(list) {
  if (rhythm(list)) return [{ list, every: rhythm(list) }];
  const trimmed = withoutExtra(list);
  if (trimmed) return [{ list: trimmed, every: 1 }];
  const by = new Map();
  for (const t of list) (by.get(amount(t)) || by.set(amount(t), []).get(amount(t))).push(t);
  return [...by.values()].filter((l) => rhythm(l) && (list.length > 3 * l.length ? l.length >= 5 && sharp(l) : l.length >= 3)).map((l) => ({ list: l, every: rhythm(l) }));
}

/** Null for a bill that has ended. */
function nextDue(last, day, every, today) {
  // Paid a few days early still counts for that due date.
  const mk = last.date.slice(0, 7);
  const paid = [prevMonth(mk), mk, nextMonth(mk)].sort((a, b) => Math.abs(gap(last.date, onDay(a, day))) - Math.abs(gap(last.date, onDay(b, day))))[0];
  const first = onDay(later(paid, every), day);
  if (gap(first, today) <= LATE_DAYS) return first;
  const second = every === 1 ? onDay(later(paid, 2), day) : null;
  return second && gap(second, today) <= LATE_DAYS ? second : null;
}

const cache = new WeakMap(), soon = new WeakMap();

/** Every regular bill with its next date. `about` marks an amount that is a guess, `hidden` one marked Not a bill. */
export function foundBills(budget, today = todayKey()) {
  const hit = cache.get(budget);
  if (hit?.today === today) return hit.bills;
  const by = payments(budget, today);
  const groups = [...by].flatMap(([payee, list]) => groupsOf(list).map((g) => ({ payee, ...g })));
  // An amount that varies is a bill only when it is most of its category, or its name says so among regular payments:
  // a power company, not a restaurant or a drugstore.
  const since = addDays(today, -200);
  const uses = new Map(), regular = new Map();
  const add = (map, list) => { for (const t of list) if (t.date >= since) map.set(t.categoryId, (map.get(t.categoryId) || 0) + 1); };
  for (const list of by.values()) add(uses, list);
  for (const g of groups) add(regular, g.list);
  const names = new Map((budget.categories || []).map((c) => [c.id, c.name]));
  const billLike = (payee, id, list) => {
    const all = 0.8 * (uses.get(id) || 1);
    return list.filter((t) => t.date >= since).length >= all || ((regular.get(id) || 0) >= all && UTILITY.test(`${payee} ${names.get(id) || ""}`));
  };
  const bills = [];
  for (const { payee, list, every } of groups) {
    const last = list.at(-1);
    const steady = steadyAmount(list) || (every === 1 ? false : alike(list, 0.15));
    if (!steady && !(every === 1 && !last.splits?.length && billLike(payee, last.categoryId, list))) continue;
    const day = usualDay(every === 1 ? list.slice(-5) : list.slice(-1));
    const due = nextDue(last, day, every, today);
    if (!due) continue;
    const before = list.find((t) => t.date.slice(0, 7) === `${+due.slice(0, 4) - 1}${due.slice(4, 7)}`);
    const recent = list.slice(-3).map(amount);
    const guess = steady ? amount(last) : Math.round(before ? amount(before) : recent.reduce((s, n) => s + n, 0) / recent.length);
    const exact = list.length > 1 && same(amount(last), amount(list.at(-2)));
    bills.push({ key: `${payee}|${list[0].id}`, payee, every, due, late: due < today, amount: guess, about: !exact, lastYear: !steady && !!before, varies: !steady, last, hidden: list.some((t) => t.notBill), ids: list.map((t) => t.id), paid: list.slice(-5).reverse() });
  }
  bills.sort((a, b) => a.due.localeCompare(b.due) || b.amount - a.amount);
  cache.set(budget, { today, bills });
  return bills;
}

export const regularBills = (budget, today) => foundBills(budget, today).filter((b) => !b.hidden);
export const hiddenBills = (budget, today) => foundBills(budget, today).filter((b) => b.hidden);

function parts(bill) {
  const { splits, amount: paid, categoryId } = bill.last;
  if (!splits?.length) return [{ id: categoryId, n: bill.amount }];
  return splits.filter((l) => l.categoryId !== RTA).map((l) => ({ id: l.categoryId, n: round2((Number(l.amount) || 0) * (bill.amount / Number(paid))) }));
}

/**
 * Bills due in the next 14 days, each held against its category's money in the month it falls in, earliest first.
 * `state`: "ok", "short" (by `short` in `categoryId`), or "unset" when that can't be told yet.
 */
export function comingBills(budget, today = todayKey()) {
  const hit = soon.get(budget);
  if (hit?.today === today) return hit.coming;
  const all = regularBills(budget, today);
  const end = addDays(today, BILL_DAYS - 1);
  const cats = new Map((budget.categories || []).map((c) => [c.id, c]));
  const months = {};
  const now = monthKey(new Date(`${today}T12:00:00`));
  const start = {}, counted = {};
  const left = (mk) => (months[mk] ||= { ...(start[mk] ||= budgetSnapshot(budget, mk, now).available) });
  const due = all.filter((b) => b.due <= end);
  for (const b of due) left(b.due < today ? now : b.due.slice(0, 7));
  const bills = due.map((b) => {
    const month = b.late ? now : b.due.slice(0, 7);
    const lines = parts(b);
    let worst = null;
    for (const { id, n } of lines) {
      if (!cats.has(id)) continue;
      const have = Math.max(0, round2(months[month][id] || 0));
      const lack = round2(n - have);
      if (lack > 0.005 && (!worst || lack > worst.lack)) worst = { id, lack, have };
      for (const mk of Object.keys(months)) if (mk === month || (mk > month && cats.get(id).rollover !== "return")) months[mk][id] = round2((months[mk][id] || 0) - n);
    }
    // Money moved in fills earlier overspending first, so the first short bill asks for that too.
    let over = 0;
    if (worst) {
      over = Math.max(0, round2(-(start[month][worst.id] || 0)));
      worst.lack = round2(worst.lack + Math.max(0, over - (counted[worst.id] || 0)));
    }
    const known = lines.some((l) => cats.has(l.id));
    const state = !known ? "unset" : !worst ? "ok" : month > now && !monthHasAssigned(budget, month) ? "unset" : "short";
    const categoryId = worst?.id || lines[0]?.id;
    if (state === "short") counted[categoryId] = Math.max(counted[categoryId] || 0, over);
    return { ...b, month, state, known, short: state === "short" ? worst.lack : 0, have: worst?.have || 0, over: state === "short" ? over : 0, categoryId };
  });
  const coming = { any: all.length > 0, bills, total: round2(bills.reduce((s, b) => s + b.amount, 0)), short: bills.filter((b) => b.state === "short"), ok: bills.filter((b) => b.state === "ok"), unset: bills.filter((b) => b.state === "unset") };
  soon.set(budget, { today, coming });
  return coming;
}

// On the last payment, so it reaches every phone and survives a payee rename.
export function setNotBill(budget, bill, on = true) {
  const set = new Set(on ? [bill.last.id] : bill.ids);
  return { ...budget, transactions: (budget.transactions || []).map((t) => (!set.has(t.id) || !!t.notBill === on ? t : { ...t, notBill: on || undefined })) };
}
