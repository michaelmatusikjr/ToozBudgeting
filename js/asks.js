// Hand-offs. Pure.
import { collectReminders, needsApproval, canWait } from "./notify.js";
import { available, overspentMonths } from "./calc.js";
import { displayName } from "./payees.js";
import { fmt, monthKey, monthLabel, uid } from "./util.js";

export const txKey = (id) => `tx:${id}`;
const overKey = (month, catId) => `over:${month}:${catId}`;

function txTitle(budget, tx) {
  return `${displayName(budget, tx.originalPayee || tx.payee) || "No payee"}, ${fmt(Math.abs(Number(tx.amount) || 0))}`;
}

export function liveTargets(budget) {
  const out = new Map();
  if (!budget) return out;
  for (const tx of budget.transactions || []) if (needsApproval(tx)) out.set(txKey(tx.id), { key: txKey(tx.id), type: "tx", tx, title: txTitle(budget, tx) });
  for (const { month, cats } of overspentMonths(budget, monthKey())) {
    for (const cat of cats) {
      const short = -available(budget, cat.id, month);
      if (short > 0.005) out.set(overKey(month, cat.id), { key: overKey(month, cat.id), type: "over", cat, month, title: `${cat.name} is ${fmt(short)} over in ${monthLabel(month)}` });
    }
  }
  for (const n of collectReminders(budget, monthKey())) {
    if (n.kind === "unconfirmed" || n.kind === "overspend" || canWait(n)) continue;
    out.set(n.id, { key: n.id, type: "alert", alert: n, title: n.title });
  }
  return out;
}

const open = (budget) => (budget?.asks || []).filter((a) => a.status === "open");
export const askToMe = (budget, key, me) => open(budget).find((a) => a.key === key && a.to === me) || null;
export const askByMe = (budget, key, me) => open(budget).find((a) => a.key === key && a.from === me) || null;

export function asksForMe(budget, me) {
  if (!me) return [];
  const mine = open(budget).filter((a) => a.to === me);
  if (!mine.length) return [];
  const live = liveTargets(budget);
  return mine.filter((a) => live.has(a.key)).map((a) => ({ ...a, target: live.get(a.key) }));
}

export function sentBack(budget, key, me) {
  const last = (budget?.asks || []).filter((a) => a.key === key && a.from === me).sort((a, b) => b.at - a.at)[0];
  return last?.status === "back" ? last : null;
}

export function addAsk(budget, { key, from, fromName, to, toName, note = "", title }) {
  const asks = (budget.asks || []).map((a) => (a.status === "open" && a.key === key ? { ...a, status: "canceled" } : a));
  return { ...budget, asks: [...asks, { id: uid(), key, from, fromName, to, toName, note: note.trim().slice(0, 200), title: title.slice(0, 160), status: "open", at: Date.now() }] };
}

export function closeAsk(budget, id, status, by) {
  return { ...budget, asks: (budget.asks || []).map((a) => (a.id === id ? { ...a, status, closedBy: by, closedAt: Date.now() } : a)) };
}

/** Whoever's edit took an asked item off the to-do list has answered it. */
export function autoClose(prev, next, me) {
  if (!me || !prev || !next || prev === next || !open(next).length) return next;
  const before = liveTargets(prev), after = liveTargets(next);
  return open(next).filter((a) => before.has(a.key) && !after.has(a.key)).reduce((b, a) => closeAsk(b, a.id, "done", me), next);
}

export function onlyCategoryChanged(a, b) {
  const rest = (t) => JSON.stringify(Object.keys(t).filter((k) => k !== "categoryId" && k !== "categoryConfirmed" && t[k] !== undefined).sort().map((k) => [k, t[k]]));
  return !!a && !!b && rest(a) === rest(b);
}

/** The alert list with hand-offs in it: what was asked of me first; what I asked of someone else stops counting. */
export function alertsFor(budget, month, me) {
  const notes = collectReminders(budget, month);
  if (!me || !budget?.asks?.length) return notes;
  const mine = asksForMe(budget, me);
  const theirs = new Set(mine.map((a) => a.key));
  const waiting = open(budget).filter((a) => a.from === me);
  const out = [];
  for (const n of notes) {
    if (theirs.has(n.id)) continue;
    const ask = waiting.find((a) => (n.kind === "overspend" ? a.key.startsWith(`over:${n.targetMonth}:`) : a.key === n.id));
    out.push(ask ? { ...n, asked: ask, title: `${n.title} (asked ${ask.toName})` } : n);
  }
  return [...mine.map((a) => ({
    id: `ask:${a.id}`, kind: "ask", icon: "❓", tag: `From ${a.fromName}`, askKey: a.key,
    title: `${a.fromName} asks: ${a.target.title}`, body: a.note ? `“${a.note}”` : "",
    action: { label: "Answer", color: "primary" },
  })), ...out];
}
