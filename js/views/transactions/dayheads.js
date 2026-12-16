// Transaction list helpers: a header per day (date and that day's net), and the two halves of a transfer placed together.
import { h } from "../../ui.js";
import { fmt } from "../../util.js";
import { friendlyDate } from "../../friendly.js";
import { netOfRows } from "./filters.js";

/** Returns a function that gives the header to put before a row (or null when the row's day already has one). */
export function dayHeaders(budget, rows) {
  const byDay = new Map();
  for (const tx of rows) (byDay.get(tx.date) || byDay.set(tx.date, []).get(tx.date)).push(tx);
  let last = null;
  return (tx) => {
    if (tx.date === last) return null;
    last = tx.date;
    const net = netOfRows(budget, byDay.get(tx.date));
    return h("div", { class: "tx-day" },
      h("span", { text: friendlyDate(tx.date) }),
      h("span", { class: "tx-day-net", text: `${net >= 0 ? "+" : "−"}${fmt(Math.abs(net))}` }));
  };
}

/** Puts each transfer's partner row right after it (same list only); returns [{ tx, link: "top" | "bot" | null }]. */
export function pairTransfers(rows) {
  const byLink = new Map();
  for (const tx of rows) if (tx.transferLinkId) (byLink.get(tx.transferLinkId) || byLink.set(tx.transferLinkId, []).get(tx.transferLinkId)).push(tx);
  const out = [], placed = new Set();
  for (const tx of rows) {
    if (placed.has(tx.id)) continue;
    placed.add(tx.id);
    const partner = tx.transferLinkId ? byLink.get(tx.transferLinkId).find((t) => t.id !== tx.id && t.date === tx.date && !placed.has(t.id)) : null;
    if (!partner) { out.push({ tx, link: null }); continue; }
    placed.add(partner.id);
    out.push({ tx, link: "top" }, { tx: partner, link: "bot" });
  }
  return out;
}
