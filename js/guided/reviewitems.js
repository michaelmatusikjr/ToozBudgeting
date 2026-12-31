// Which cards the Guide's review holds, in order. Pure.
import { fmt, monthKey, round2 } from "../util.js";
import { ccMismatches } from "../calc.js";
import { collectReminders, needsApproval } from "../notify.js";
import { OVER, asksForMe, isOverKey } from "../asks.js";
import { expiredDateGoals } from "../mutate.js";
import { covered, overspent } from "./coverplan.js";
import { orderItems, urgentFirst } from "./data.js";

/** Covering overspending fills the card payment it left short, so only what stays short after that gets a card of its own. */
function besidesOverspending(budget, alerts, over) {
  if (!alerts.some((n) => n.kind === "cc")) return alerts;
  const now = ccMismatches(budget, monthKey()), after = ccMismatches(covered(budget, over), monthKey());
  return alerts.flatMap((n) => {
    if (n.kind !== "cc") return [n];
    const of = (list) => list.find((m) => `cc:${m.card.id}` === n.id);
    const left = of(after), comes = round2(of(now).need - (left?.need || 0));
    if (comes < 0.005) return [n];
    if (left) return [{ ...n, need: left.need, title: left.owed ? `${left.card.name} payment is ${fmt(left.short)} short` : `${left.card.name} was paid ${fmt(left.short)} more than was set aside`, body: `${n.body} ${fmt(comes)} more is set aside once you cover your overspending.` }];
    // One handed to someone stays, so both sides still see it.
    return (budget.asks || []).some((a) => a.status === "open" && a.key === n.id) ? [n] : [];
  });
}

/** `mayEdit`, for a Spender: only what is asked of them, and their own transactions. */
export function reviewItems(budget, focus, me, mayEdit) {
  const txs = (budget.transactions || []).filter((t) => needsApproval(t) && (!mayEdit || mayEdit(t)))
    .sort((a, b) => String(b.date).localeCompare(String(a.date)))
    .map((tx) => ({ key: `tx:${tx.id}`, tx }));
  const short = overspent(budget, monthKey());
  const over = short.length ? [{ key: OVER, over: short }] : [];
  const kinds = collectReminders(budget, monthKey()).filter((n) => n.kind !== "unconfirmed" && n.kind !== "overspend");
  const alerts = (short.length ? besidesOverspending(budget, kinds, short) : kinds).map((n) => ({ key: n.id, alert: n }));
  // What I asked of someone else stays until it's done.
  const mine = asksForMe(budget, me).map((a) => (isOverKey(a.key) ? OVER : a.key));
  const expired = expiredDateGoals(budget).map((c) => ({ key: `goaldate:${c.id}`, expired: c }));
  const rest = [...over, ...expired, ...alerts].filter((i) => !mayEdit || mine.includes(i.key));
  const items = orderItems(urgentFirst([...txs, ...rest], mine), focus && isOverKey(focus) ? "" : focus);
  // A tapped notice about a short card or a category that keeps running over waits for the transactions, too.
  return /^(cc|overrun):/.test(focus) ? orderItems(items, "tx:") : items;
}
