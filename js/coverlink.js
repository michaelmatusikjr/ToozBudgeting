// Linked amounts for covering: what the overspent categories get always equals what the others give.
import { round2 } from "./util.js";

// A row is { n, max }: its amount now, and the most it can ever be. Lists run top to bottom.
export const total = (rows) => round2(rows.reduce((s, r) => s + r.n, 0));
const spare = (rows) => round2(rows.reduce((s, r) => s + Math.max(0, r.max - r.n), 0));

/** More money fills the rows from the top; less empties them from the bottom, so sliding up and back ends where it began. */
function pour(rows, change) {
  let left = round2(Math.abs(change));
  for (const r of change > 0 ? rows : [...rows].reverse()) {
    if (left < 0.005) return;
    const n = Math.min(left, Math.max(0, change > 0 ? r.max - r.n : r.n));
    r.n = round2(r.n + (change > 0 ? n : -n));
    left = round2(left - n);
  }
}

/** The furthest row `k` can go while the other list can follow it. */
export const reach = (own, other, k) => round2(Math.max(own[k].n, Math.min(own[k].max, own[k].n + spare(other))));

/** Sets row `k`, and moves the other list by the same amount. */
export function slideTo(own, other, k, n) {
  const to = round2(Math.max(0, Math.min(n, reach(own, other, k))));
  const change = round2(to - own[k].n);
  own[k].n = to;
  pour(other, change);
}

/** Back in balance after a limit changed or a row left: the larger side comes down to the smaller. */
export function settle(a, b) {
  for (const r of [...a, ...b]) r.n = round2(Math.max(0, Math.min(r.n, r.max)));
  const over = round2(total(a) - total(b));
  if (over) pour(over > 0 ? a : b, -Math.abs(over));
}

/** After a new order: the same total, filled from the top again. */
export function refill(rows) {
  const sum = total(rows);
  for (const r of rows) r.n = 0;
  pour(rows, sum);
}

/** `list` in the order of `ids`; anything not in it keeps its place after those. */
export function inOrder(list, ids, idOf = (x) => x.id) {
  const at = new Map(ids.map((id, i) => [id, i]));
  const rank = (x) => at.get(idOf(x)) ?? ids.length;
  return [...list].sort((a, b) => rank(a) - rank(b));
}

// The order the overspent categories were last put in, on this phone, for the Guide and the full app.
const KEY = "tooz.coverorder.";
export function savedOrder(budget) {
  try { const ids = JSON.parse(localStorage.getItem(KEY + budget.id)); return Array.isArray(ids) ? ids : []; } catch { return []; }
}
export function saveOrder(budget, ids) {
  try { localStorage.setItem(KEY + budget.id, JSON.stringify([...new Set([...ids, ...savedOrder(budget)])].slice(0, 200))); } catch { /* not kept */ }
}

/** Whole dollars under a finger, except that the far end is exactly all of it. */
export const snap = (v, max) => (v >= max - Math.min(0.5, max / 2) ? max : Math.round(v));
