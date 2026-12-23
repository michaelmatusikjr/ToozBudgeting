// Guided tab, pure part: which payees are saved near a spot and which categories each one spends from.
import { displayName, payeeDefaultCategory, payeeSuggestedCategory } from "../payees.js";
import { nearbyPayee } from "../places.js";

export function payeesNear(budget, places, pos) {
  const names = new Set();
  for (const [name, spots] of Object.entries(places || {})) {
    const hit = nearbyPayee(budget, { [name]: spots }, pos);
    if (hit) names.add(hit);
  }
  return [...names].sort((a, b) => a.localeCompare(b));
}

const nameOf = (budget, t) => displayName(budget, t.originalPayee || t.payee);

/** The card a notification was about goes first. A focus ending in ":" matches by its start. */
export function orderItems(items, focus) {
  if (!focus) return items;
  const hit = (i) => (focus.endsWith(":") ? i.key.startsWith(focus) : i.key === focus);
  return [...items.filter(hit), ...items.filter((i) => !hit(i))];
}

/** Up to `max` categories for this payee: its own setting first, then the ones its purchases used most. */
export function payeeCategories(budget, payee, max = 3) {
  const live = new Set((budget.categories || []).filter((c) => !c.archived && !c.creditCardId).map((c) => c.id));
  const counts = new Map();
  for (const t of budget.transactions || []) {
    if (t.type !== "expense" || nameOf(budget, t) !== payee) continue;
    for (const p of t.splits || [t]) if (live.has(p.categoryId)) counts.set(p.categoryId, (counts.get(p.categoryId) || 0) + 1);
  }
  const set = payeeDefaultCategory(budget, payee) || payeeSuggestedCategory(budget, payee);
  const ids = [...counts.keys()].sort((a, b) => counts.get(b) - counts.get(a));
  return [...new Set([set, ...ids])].filter((id) => live.has(id)).slice(0, max);
}

/** The payees bought from most lately, to pick from when saving the spot you're standing on. */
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
