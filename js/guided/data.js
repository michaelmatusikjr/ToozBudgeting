// Guided data, pure.
import { displayName, payeeSuggestedCategory } from "../payees.js";
import { nearbyPayee } from "../places.js";
import { canWait } from "../notify.js";
import { addDays, fmt, isIncomingTransfer } from "../util.js";

export function payeesNear(budget, places, pos) {
  const names = new Set();
  for (const [name, spots] of Object.entries(places || {})) {
    const hit = nearbyPayee(budget, { [name]: spots }, pos);
    if (hit) names.add(hit);
  }
  return [...names].sort((a, b) => a.localeCompare(b));
}

const nameOf = (budget, t) => displayName(budget, t.originalPayee || t.payee);

export const FREQUENT_PER_MONTH = 2; // uses
export const FREQUENT_MAX = 12;
const DAYS = 90;
const bySort = (a, b) => (Number(a.sort) || 0) - (Number(b.sort) || 0);

function useCounts(budget, today) {
  const groups = [...(budget.categoryGroups || [])].sort(bySort).map((g) => g.id);
  const cats = (budget.categories || []).filter((c) => !c.archived && !c.creditCardId)
    .sort((a, b) => groups.indexOf(a.groupId) - groups.indexOf(b.groupId) || bySort(a, b));
  const since = addDays(today, -DAYS);
  const counts = new Map();
  let first = today;
  for (const t of budget.transactions || []) {
    if (t.type !== "expense") continue;
    if (String(t.date) < first) first = String(t.date);
    if (String(t.date) < since) continue;
    for (const p of t.splits || [t]) counts.set(p.categoryId, (counts.get(p.categoryId) || 0) + 1);
  }
  return { cats, counts, first };
}

export function categoriesByUse(budget, today) {
  const { cats, counts } = useCounts(budget, today);
  return cats.sort((a, b) => (counts.get(b.id) || 0) - (counts.get(a.id) || 0));
}

/** Over the monthly bar, else the top 6. */
export function frequentCategories(budget, today) {
  const { counts, first } = useCounts(budget, today);
  const ranked = categoriesByUse(budget, today);
  const days = Math.min(DAYS, Math.max(30, Math.round((Date.parse(today) - Date.parse(first)) / 864e5)));
  const often = ranked.filter((c) => (counts.get(c.id) || 0) > (FREQUENT_PER_MONTH * days) / 30);
  return often.length ? often.slice(0, FREQUENT_MAX) : ranked.slice(0, 6);
}

/** Everything dated in the 7 days up to `today`, newest first; a two-sided move shows once, from the side money left. */
export function lastWeek(budget, today) {
  const since = addDays(today, -6);
  const cards = new Set((budget.creditCards || []).map((c) => c.id));
  const rows = (budget.transactions || []).map((t, i) => [t, i])
    .filter(([t]) => t.subtype !== "starting_balance" && String(t.date) >= since && String(t.date) <= today);
  const shown = new Set(rows.map(([t]) => t.id));
  const second = (t) => (t.type === "payment" && cards.has(t.accountId) && shown.has(t.paymentLinkId))
    || (isIncomingTransfer(budget, t) && rows.some(([o]) => o.id !== t.id && o.transferLinkId && o.transferLinkId === t.transferLinkId));
  return rows.filter(([t]) => !second(t)).sort(([a, i], [b, j]) => String(b.date).localeCompare(String(a.date)) || j - i).map(([t]) => t);
}

/** A focus ending in ":" matches by its start. */
export function orderItems(items, focus) {
  if (!focus) return items;
  const hit = (i) => (focus.endsWith(":") ? i.key.startsWith(focus) : i.key === focus);
  return [...items.filter(hit), ...items.filter((i) => !hit(i))];
}

/** The payee's own category, then its most used. */
export function payeeCategories(budget, payee, max = 3) {
  const live = new Set((budget.categories || []).filter((c) => !c.archived && !c.creditCardId).map((c) => c.id));
  const counts = new Map();
  for (const t of budget.transactions || []) {
    if (t.type !== "expense" || nameOf(budget, t) !== payee) continue;
    for (const p of t.splits || [t]) if (live.has(p.categoryId)) counts.set(p.categoryId, (counts.get(p.categoryId) || 0) + 1);
  }
  const set = payeeSuggestedCategory(budget, payee);
  const ids = [...counts.keys()].sort((a, b) => counts.get(b) - counts.get(a));
  return [...new Set([set, ...ids])].filter((id) => live.has(id)).slice(0, max);
}

/** To pick from when saving a spot. */
export function recentPayees(budget, max = 12) {
  const names = [];
  const rows = (budget.transactions || []).filter((t) => t.type === "expense" && !t.transferAccountId && t.subtype !== "starting_balance")
    .sort((a, b) => String(b.date).localeCompare(String(a.date))).slice(0, 200);
  const counts = new Map();
  for (const t of rows) {
    const n = nameOf(budget, t);
    if (n) counts.set(n, (counts.get(n) || 0) + 1);
  }
  names.push(...[...counts.keys()].sort((a, b) => counts.get(b) - counts.get(a)));
  return names.slice(0, max);
}

const incomes = (budget) => (budget.transactions || []).filter((t) => t.type === "income" && !t.transferAccountId && t.subtype !== "starting_balance")
  .sort((a, b) => String(b.date).localeCompare(String(a.date)));

/** Where the last income landed, else the first cash account. Never a card. */
export function incomeAccountId(budget) {
  const open = (budget.accounts || []).filter((a) => !a.archived).map((a) => a.id);
  return incomes(budget).find((t) => open.includes(t.accountId))?.accountId || open[0] || "";
}

export const isNow = (i) => !i.alert || !canWait(i.alert);
// Approving transactions changes overspending and short cards.
export function urgentFirst(items, mine = []) {
  const rank = (i) => (i.over ? 6 : i.alert?.kind === "cc" ? 4 : mine.includes(i.key) ? 0 : !isNow(i) ? 5 : i.alert?.kind === "moneycheck" ? 1 : i.alert?.kind === "payment" ? 2 : 3);
  return [...items].sort((a, b) => rank(a) - rank(b));
}
/** "7 now, 4 later", said the same on Start and in the review. */
export function howMany(items) {
  const now = items.filter(isNow).length;
  return [now && `${now} now`, items.length - now && `${items.length - now} later`].filter(Boolean).join(", ");
}

/** What a card's balance means. */
export const owes = (n) => `${fmt(Math.abs(n))} ${n < -0.005 ? "credit" : "owed"}`;
