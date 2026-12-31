// Bank sync rows to show.
import { parse } from "./activitydiff.js";

export function bankRowsOf(ev) {
  if (ev.source !== "bank") return null;
  const a = parse(ev.after);
  return Array.isArray(a?.bankRows) && a.bankRows.length ? a : null;
}

/** A payee record the sync only touched (remembered category, usage) has no amount or date to show. */
export function bankShown(ev) {
  const all = bankRowsOf(ev)?.bankRows || [];
  const txNames = new Set(all.filter((r) => r.t === "transaction").map((r) => r.p));
  return all.filter((r) => !(r.t === "payee" && r.k === "added" && txNames.has(r.p)) && !(r.t !== "transaction" && r.k === "updated" && !r.c?.length))
    .filter((r) => r.t === "transaction" || r.t === "payee");
}

/** Banks that sync close together share one notice, but each device may have recorded them apart. */
export const SYNC_GROUP_MS = 15 * 60000;

/** The newest bank sync in a newest-first list, with the rows of any sync shortly before it. */
export function latestBankSync(events) {
  const bank = (events || []).filter((e) => bankRowsOf(e));
  if (!bank.length) return null;
  const group = bank.filter((e) => bank[0].at - e.at <= SYNC_GROUP_MS);
  if (group.length === 1) return bank[0];
  const parts = group.map(bankRowsOf);
  return { ...bank[0], after: JSON.stringify({ ...parts[0], bankRows: parts.flatMap((p) => p.bankRows), bankMore: parts.reduce((n, p) => n + (p.bankMore || 0), 0) }) };
}
