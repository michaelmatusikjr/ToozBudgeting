/**
 * Name a budget edit in a few words ("Cleared Kroger", "Assigned $50.00 to Groceries") by comparing the budget
 * before and after. Used for the Undo/Redo button when the edit carries no op label of its own.
 */
import { fmt } from "./util.js";

const byId = (list) => new Map((list || []).map((x) => [x.id, x]));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const payeeOf = (tx) => String(tx?.payee || tx?.originalPayee || "").trim() || "a transaction";

function diffList(a, b) {
  const A = byId(a), B = byId(b);
  const added = [...B.values()].filter((x) => !A.has(x.id));
  const removed = [...A.values()].filter((x) => !B.has(x.id));
  const changed = [...B.values()].filter((x) => A.has(x.id) && !same(A.get(x.id), x)).map((x) => [A.get(x.id), x]);
  return { added, removed, changed };
}

function changedKeys(a, b) {
  const keys = new Set([...Object.keys(a || {}), ...Object.keys(b || {})]);
  keys.delete("updatedAt");
  return [...keys].filter((k) => !same(a?.[k], b?.[k]));
}

function txLabel(d) {
  const n = d.added.length + d.removed.length + d.changed.length;
  if (!n) return "";
  if (n > 1) {
    if (d.removed.length === n) return `Deleted ${n} transactions`;
    if (d.added.length === n) return `Added ${n} transactions`;
    if (d.changed.length === n && d.changed.every(([a, b]) => changedKeys(a, b).every((k) => k === "cleared"))) {
      return `${d.changed[0][1].cleared ? "Cleared" : "Uncleared"} ${n} transactions`;
    }
    return `Changed ${n} transactions`;
  }
  if (d.added.length) return `Added ${payeeOf(d.added[0])} ${fmt(Number(d.added[0].amount) || 0)}`;
  if (d.removed.length) return `Deleted ${payeeOf(d.removed[0])}`;
  const [a, b] = d.changed[0];
  const keys = changedKeys(a, b);
  if (keys.length === 1 && keys[0] === "cleared") return `${b.cleared ? "Cleared" : "Uncleared"} ${payeeOf(b)}`;
  if (keys.every((k) => k === "categoryId" || k === "needsApproval" || k === "confirmed")) return `Categorized ${payeeOf(b)}`;
  return `Edited ${payeeOf(b)}`;
}

function namedLabel(d, noun) {
  if (d.added.length === 1 && !d.removed.length && !d.changed.length) return `Added ${noun} ${d.added[0].name || ""}`.trim();
  if (d.removed.length === 1 && !d.added.length && !d.changed.length) return `Deleted ${noun} ${d.removed[0].name || ""}`.trim();
  if (!d.added.length && !d.removed.length && d.changed.length) {
    const keys = new Set(d.changed.flatMap(([a, b]) => changedKeys(a, b)));
    if ([...keys].every((k) => k === "sortOrder" || k === "order" || k === "groupId")) return `Reordered ${noun === "group" ? "groups" : "categories"}`;
    if (d.changed.length === 1) {
      const [a, b] = d.changed[0];
      if (a.name !== b.name) return `Renamed ${a.name || noun} to ${b.name}`;
      if (!a.archived && b.archived) return `Archived ${b.name}`;
      if (a.archived && !b.archived) return `Restored ${b.name}`;
      if (!same(a.goal, b.goal) || !same(a.goalHistory, b.goalHistory) || !same(a.target, b.target)) return `Changed the goal for ${b.name}`;
      return `Edited ${b.name || noun}`;
    }
    return `Edited ${d.changed.length} ${noun === "group" ? "groups" : "categories"}`;
  }
  return "";
}

function assignLabel(prev, next) {
  const months = new Set([...Object.keys(prev.monthlyBudgets || {}), ...Object.keys(next.monthlyBudgets || {})]);
  const hits = [];
  for (const m of months) {
    const a = prev.monthlyBudgets?.[m] || {}, b = next.monthlyBudgets?.[m] || {};
    for (const id of new Set([...Object.keys(a), ...Object.keys(b)])) {
      if (Number(a[id] || 0) !== Number(b[id] || 0)) hits.push([id, Number(b[id] || 0)]);
    }
  }
  if (!hits.length) return "";
  if (hits.length > 1) return `Changed ${hits.length} assignments`;
  const cat = (next.categories || []).find((c) => c.id === hits[0][0]);
  return `Assigned ${fmt(hits[0][1])} to ${cat?.name || "a category"}`;
}

/** A short past-tense name for the edit from `prev` to `next` (two versions of one budget). */
export function describeChange(prev, next) {
  if (!prev || !next) return "";
  return txLabel(diffList(prev.transactions, next.transactions))
    || assignLabel(prev, next)
    || namedLabel(diffList(prev.categories, next.categories), "category")
    || namedLabel(diffList(prev.categoryGroups, next.categoryGroups), "group")
    || namedLabel(diffList([...(prev.accounts || []), ...(prev.creditCards || [])], [...(next.accounts || []), ...(next.creditCards || [])]), "account")
    || (!same(prev.payees, next.payees) ? "Edited payees" : "")
    || (prev.name !== next.name ? `Renamed the budget to ${next.name}` : "")
    || "";
}

/** Name the change between two whole app states (the active budget, or a budget added/removed). */
export function describeStateChange(prevState, nextState) {
  const prevB = prevState?.budgets || [], nextB = nextState?.budgets || [];
  if (nextB.length > prevB.length) return `Added budget ${nextB.find((b) => !prevB.some((p) => p.id === b.id))?.name || ""}`.trim();
  if (nextB.length < prevB.length) return `Deleted budget ${prevB.find((b) => !nextB.some((n) => n.id === b.id))?.name || ""}`.trim();
  for (const b of nextB) {
    const p = prevB.find((x) => x.id === b.id);
    if (p && p !== b && !same(p, b)) return describeChange(p, b);
  }
  return "";
}
