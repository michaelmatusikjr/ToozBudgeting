// Words for a money-move log line.
import { monthLabelShort, round2 } from "./util.js";

const LABELS = {
  move: "Moved money", cover: "Covered overspending", "cover-future": "Assigned with money from future months",
  assign: "Assigned", close: "Closed an account", undo: "Undid a move",
};
export const moveLabel = (type) => LABELS[type] || "Moved money";

/** Each row of a log line as names: [{ from, to, amount }]. A month shows only where it isn't the line's own month. */
export function moveRows(budget, entry) {
  const name = (id) => (!id || id === "rta" || id === "__rta__") ? "Ready to Assign"
    : (budget?.categories || []).find((c) => c.id === id)?.name || "a deleted category";
  const when = (mk) => (mk && mk !== entry?.month ? ` (${monthLabelShort(mk)})` : "");
  return (entry?.entries || []).map((r) => ({
    from: name(r.from) + when(r.fromMonth),
    to: name(r.to) + when(r.toMonth),
    amount: Number(r.amount) || 0,
  }));
}

/** The log line an Activity event carries in `after`, when it is a money move with rows. */
export function moveEntryOf(after) {
  let a = after;
  if (typeof a === "string") { try { a = JSON.parse(a); } catch { return null; } }
  return a && Array.isArray(a.entries) && a.entries.length && a.entries.every((r) => r && "amount" in r) ? a : null;
}

let mover = null;
export function setMover(acct) {
  const u = acct?.me?.user;
  mover = u ? { id: u.id, name: u.displayName || u.name || u.email } : null;
}
export const moverField = () => (mover ? { by: mover } : {});

export function catMoves(budget, catId, month) {
  const out = [];
  for (const entry of budget.moneyMoveLog || []) {
    let inn = 0, gone = 0;
    for (const r of entry.entries || []) {
      if (r.to === catId && (r.toMonth || entry.month) === month) inn += Number(r.amount) || 0;
      if (r.from === catId && (r.fromMonth || entry.month) === month) gone += Number(r.amount) || 0;
    }
    if (inn > 0.004) out.push({ entry, amount: round2(inn) });
    if (gone > 0.004) out.push({ entry, amount: round2(-gone) });
  }
  return out;
}

const dayOf = (ts) => (ts ? new Date(ts).toLocaleDateString("en-CA") : "");

// Balances count back from what is available now, so the top one always matches it.
export function catActivity(txRows, moves, available) {
  const lines = [
    ...txRows.map((r) => ({ ...r, date: String(r.tx.date), at: "~" })),
    ...moves.map((m) => ({ ...m, date: dayOf(m.entry.ts), at: String(m.entry.ts || "") })),
  ].sort((a, b) => b.date.localeCompare(a.date) || (b.at > a.at) - (b.at < a.at));
  let left = round2(available);
  for (const l of lines) {
    l.balance = left;
    left = round2(left - l.amount);
  }
  return { lines, start: left };
}
