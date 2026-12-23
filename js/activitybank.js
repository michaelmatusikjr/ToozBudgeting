// Pure: the rows of a bank sync's activity entry that have something to show.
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
