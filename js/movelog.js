// Plain words for one money-move log line (Budget › History and the Activity log share them).
import { monthLabelShort } from "./util.js";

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
