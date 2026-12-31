// Held-change wording. Pure.
import { accountBalances, available, globalFree } from "./calc.js";
import { fmt, monthKey, monthLabel } from "./util.js";
import { displayName } from "./payees.js";
import { applyOther } from "./conflicts.js";

const WORD = { category: "category", categoryGroup: "group", account: "account", creditCard: "card", transaction: "purchase", assignmentCell: "assigned amount" };
const catName = (b, id) => b.categories.find((c) => c.id === id)?.name || "no category";

export function conflictTitle(budget, c) {
  if (c.kind === "assignmentCell") return `${catName(budget, c.mine.categoryId)}, ${monthLabel(c.mine.month)}`;
  if (c.kind === "transaction") {
    const t = budget.transactions.find((x) => x.id === c.target) || c.mine;
    return t ? `${displayName(budget, t.originalPayee || t.payee) || "Purchase"}, ${fmt(Math.abs(t.amount))}` : "A deleted purchase";
  }
  const list = [...budget.categories, ...budget.categoryGroups, ...budget.accounts, ...budget.creditCards];
  return `${list.find((x) => x.id === c.target)?.name || c.name} ${WORD[c.kind]}`;
}

function value(budget, c, k, v) {
  if (k === "amount") return fmt(v || 0);
  if (k === "categoryId") return catName(budget, v);
  if (k === "accountId") return [...budget.accounts, ...budget.creditCards].find((a) => a.id === v)?.name || "another account";
  if (k === "archived") return v ? "Archived" : "Not archived";
  if (k === "goal" || k === "goalHistory") return v?.target || v?.amount ? `Goal of ${fmt(v.target || v.amount)}` : "Its goal setting";
  if (k === "splits") return "A split";
  return String(v ?? "none");
}

/** The two choices' headings: [what shows now, the waiting one]. */
export function conflictChoices(budget, c) {
  if (c.type === "delete" || c.type === "archive") {
    const account = c.kind === "account" || c.kind === "creditCard";
    return ["Keep it, and what was added to it", c.type === "archive" || account ? "Archive it" : "Delete it"];
  }
  if (c.kind === "transaction" && !c.mine) return ["Keep the edited purchase", "Delete the purchase"];
  if (c.gone) return ["Leave it deleted", "Bring it back, with the edit"];
  const now = c.kind === "assignmentCell" ? { amount: budget.monthlyBudgets?.[c.mine.month]?.[c.mine.categoryId] || 0 }
    : [...budget.transactions, ...budget.categories, ...budget.categoryGroups, ...budget.accounts, ...budget.creditCards].find((x) => x.id === c.target) || {};
  const fields = c.fields || [];
  const say = (from) => fields.map((k) => value(budget, c, k, from[k])).filter((x, i, all) => all.indexOf(x) === i).join(", ");
  return [say(now), say(c.mine)];
}

/** Lines saying what changes if the waiting change is picked over what shows now. */
export function consequences(budget, c, today = monthKey()) {
  const next = applyOther(budget, c);
  const out = [];
  const free = [globalFree(budget, today, today), globalFree(next, today, today)];
  for (const cat of budget.categories) {
    const after = next.categories.find((x) => x.id === cat.id);
    const was = available(budget, cat.id, today), is = after && !after.archived ? available(next, cat.id, today) : 0;
    if (!after && Math.abs(was) > 0.005) out.push(`${cat.name} goes away. Its ${fmt(was)} is no longer set aside.`);
    else if (Math.abs(was - is) > 0.005) out.push(`${cat.name} available: ${fmt(was)} becomes ${fmt(is)}.`);
  }
  const lost = next.transactions.filter((t) => { const b = budget.transactions.find((x) => x.id === t.id); return b && b.categoryId && !t.categoryId; });
  if (lost.length) out.push(`${lost.length === 1 ? "1 purchase stays and needs" : `${lost.length} purchases stay and need`} a new category (${fmt(lost.reduce((n, t) => n + Math.abs(t.amount), 0))}).`);
  const a = accountBalances(budget), b = accountBalances(next);
  for (const acc of [...budget.accounts, ...budget.creditCards]) {
    if (Math.abs((a[acc.id] || 0) - (b[acc.id] || 0)) > 0.005) out.push(`${acc.name} balance: ${fmt(a[acc.id] || 0)} becomes ${fmt(b[acc.id] || 0)}.`);
  }
  if (Math.abs(free[0] - free[1]) > 0.005) out.push(`Ready to Assign: ${fmt(free[0])} becomes ${fmt(free[1])}.`);
  return out.length ? out : ["No money moves."];
}
